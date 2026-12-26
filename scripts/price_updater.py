#!/usr/bin/env python3
"""Keeps every Nasdaq company stock and S&P 500 stock priced in our database. Replaces update_prices.py.

Also fills waiting orders, applies splits, dividends and mergers, and recalculates portfolio values after each pass.
At 10 PM Central it reprices the day's competition trades at the market price of the minute they were placed.
Needs supabase/migrations/20261224_01, 20261224_02 and 20261225_01. Settings (environment variables):
  API_URL              required; on the server http://127.0.0.1:8000
  API_SECRET_KEY       required; the service_role key, never the public one
  UPDATER_DATA_DIR     optional; cached stock list (default: ./updater_data)
  ALERT_WEBHOOK_URL    optional; Slack or Discord webhook for alerts

  python price_updater.py          run forever
  python price_updater.py --once   stock list, one price pass, history repair, then exit
"""
import bisect
import csv
import fcntl
import io
import json
import logging
import math
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import exchange_calendars as xcals
import requests
from yfinance.data import YfData
from yfinance.exceptions import YFRateLimitError

from api_store import Store

NASDAQ_LIST_URL = "https://www.nasdaqtrader.com/dynamic/symdir/nasdaqlisted.txt"
SP500_FILE = Path(__file__).with_name("sp500.txt")
QUOTE_URL = "https://query1.finance.yahoo.com/v7/finance/quote"
SPARK_URL = "https://query1.finance.yahoo.com/v8/finance/spark"
NEW_YORK = ZoneInfo("America/New_York")
CENTRAL = ZoneInfo("America/Chicago")

QUOTE_BATCH = 200           # stocks per quote request
SPARK_BATCH = 20            # Yahoo's limit per history request
REQUEST_GAP = 1.0           # seconds between Yahoo requests
PASS_INTERVAL = 60          # seconds between price passes in market hours
SETTLE = timedelta(minutes=20)       # official closing prices arrive a little after the close
LIST_LEAD = timedelta(minutes=90)    # refresh the stock list this long before the open
STALE_AFTER = timedelta(minutes=10)  # alert when no good pass has finished for this long
GOOD_COVERAGE = 0.98
MIN_STOCKS = 3000
MISSES_BEFORE_UNTRADABLE = 15        # price passes in a row, so about 15 minutes
CHECK_HOUR = 22                      # nightly price check, Central time
CHECK_RETRY = timedelta(minutes=30)
CHECK_TRIES = 3                      # per night; what is left is tried again the next night
EVENT_TYPES = ("DIVIDEND", "DELISTING", "TICKER_CHANGE")
SPLIT_WINDOW = timedelta(days=10)    # keep checking this long after a split's date for the price to change

log = logging.getLogger("prices")


def utcnow():
    return datetime.now(timezone.utc)


# ── Stock list ────────────────────────────────────────────────────────────────

NOT_COMMON = re.compile(r"\b(warrants?|rights?|units?|notes?|debentures?|preferred|preference)\b", re.I)
PARTNERSHIP = re.compile(r"\b(common|depositary) units\b|\bunits of beneficial interest\b", re.I)


def is_company_stock(symbol, security_name):
    """True for common shares, ADRs and partnership units; false for warrants, rights, SPAC units, notes, preferreds."""
    if len(symbol) == 5 and symbol[-1] in "WRUP":  # Nasdaq's suffixes for warrants, rights, units and preferreds
        return False
    kind = security_name.split(" - ", 1)[-1]       # so a company called "Preferred Bank" is kept
    return bool(PARTNERSHIP.search(kind)) or not NOT_COMMON.search(kind)


def parse_nasdaq(text):
    if "File Creation Time" not in text:
        raise ValueError("Nasdaq list is cut off")
    out = {}
    for r in csv.DictReader(io.StringIO(text), delimiter="|"):
        if r["Test Issue"] == "N" and r["ETF"] != "Y" and is_company_stock(r["Symbol"], r["Security Name"]):
            out[r["Symbol"].replace(".", "-")] = r["Security Name"].split(" - ", 1)[0].strip()
    return out


def build_list(nasdaq, sp500):
    return [{"symbol": s, "name": nasdaq.get(s, s), "exchange": "NASDAQ" if s in nasdaq else "OTHER", "in_sp500": s in sp500}
            for s in sorted(set(nasdaq) | sp500)]


def load_stock_list(data_dir, alert):
    """Today's list, or the last good one if the download fails or looks wrong."""
    cache = data_dir / "stock_list.json"
    old = json.loads(cache.read_text()) if cache.exists() else []
    try:
        r = requests.get(NASDAQ_LIST_URL, timeout=30)
        r.raise_for_status()
        new = build_list(parse_nasdaq(r.text), set(SP500_FILE.read_text().split()))
        if len(new) < max(MIN_STOCKS, 0.9 * len(old)):
            raise ValueError(f"only {len(new)} stocks, last time {len(old)}")
    except Exception as e:
        if not old:
            raise
        alert("list", f"Stock list refresh failed, using the last good one: {e}")
        return old
    write_atomic(cache, new)
    return new


def write_atomic(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, separators=(",", ":")))
    tmp.replace(path)


# ── Yahoo ─────────────────────────────────────────────────────────────────────

class RateLimited(Exception):
    pass


class Yahoo:
    def __init__(self):
        self.last = 0.0

    def get(self, url, **params):
        time.sleep(max(0, self.last + REQUEST_GAP - time.monotonic()))
        try:
            r = YfData().get(url, params=params, timeout=20)
        except YFRateLimitError as e:
            raise RateLimited(str(e)) from e
        finally:
            self.last = time.monotonic()
        if r.status_code in (429, 999):
            raise RateLimited(f"HTTP {r.status_code}")
        if r.status_code != 200:
            raise RuntimeError(f"HTTP {r.status_code}: {r.text[:150]}")
        return r.json()

    def quotes(self, symbols):
        data = self.get(QUOTE_URL, symbols=",".join(symbols), formatted="false")
        return {q["symbol"]: q for q in data["quoteResponse"]["result"]}

    def closes(self, symbols):
        """{symbol: {New York date: close}} for 5 years, adjusted for splits."""
        data = self.get(SPARK_URL, symbols=",".join(symbols), range="5y", interval="1d")
        return {s: {datetime.fromtimestamp(t, NEW_YORK).date().isoformat(): c
                    for t, c in zip(d.get("timestamp") or [], d.get("close") or []) if number(c)}
                for s, d in data.items()}

    def minutes(self, symbols, days):
        """{symbol: [(minute, last price in it)]}, oldest first, for the latest day or the last 5 trading days."""
        data = self.get(SPARK_URL, symbols=",".join(symbols), range="1d" if days == 1 else "5d", interval="1m")
        return {s: sorted((t, c) for t, c in zip(d.get("timestamp") or [], d.get("close") or []) if number(c)) for s, d in data.items()}


def number(v):
    """A positive, finite price rounded for storage, or None."""
    if not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0:
        return None
    return round(v, 2 if v >= 1 else 4) or None


def quote_to_row(q, fallback_name):
    """A `stocks` row, or None if Yahoo has no usable price."""
    price, traded = number(q.get("regularMarketPrice")), q.get("regularMarketTime")
    if not price or not traded:
        return None
    prev = number(q.get("regularMarketPreviousClose"))
    return {
        "symbol": q["symbol"],
        "name": q.get("shortName") or q.get("longName") or fallback_name,
        "price": price,
        "change": round(price - prev, 4) if prev else 0,
        "changePercent": round((price / prev - 1) * 100, 4) if prev else 0,
        "volume": int(q.get("regularMarketVolume") or 0),
        "dayHigh": number(q.get("regularMarketDayHigh")) or price,
        "dayLow": number(q.get("regularMarketDayLow")) or price,
        "open_price": number(q.get("regularMarketOpen")),
        "close_price": prev,
        "high52w": number(q.get("fiftyTwoWeekHigh")),
        "low52w": number(q.get("fiftyTwoWeekLow")),
        "bid": number(q.get("bid")),
        "ask": number(q.get("ask")),
        "market_cap": q.get("marketCap"),
        "pe_ratio": number(q.get("trailingPE")),
        "last_traded_at": datetime.fromtimestamp(traded, timezone.utc).isoformat(),
        "is_tradable": True,
    }


def split_events(q, today):
    """Splits Yahoo lists for this stock that are due: [(date, new shares, old shares)]."""
    out = []
    for a in q.get("corporateActions") or []:
        m = re.fullmatch(r"([\d.]+):([\d.]+)", str((a.get("meta") or {}).get("splitRatio") or ""))
        if m and a["meta"].get("dateEpochMs") and float(m[1]) > 0 and float(m[2]) > 0:
            day = datetime.fromtimestamp(a["meta"]["dateEpochMs"] / 1000, NEW_YORK).date()
            if day <= today <= day + SPLIT_WINDOW:
                out.append((day.isoformat(), float(m[1]), float(m[2])))
    return out


def company_events(q, today):
    """Dividends, delistings and ticker changes Yahoo lists for this stock. Two dividends on one day are added up."""
    out = {}
    for a in q.get("corporateActions") or []:
        meta = a.get("meta") or {}
        kind = meta.get("eventType")
        if kind not in EVENT_TYPES or not meta.get("dateEpochMs"):
            continue
        day = datetime.fromtimestamp(meta["dateEpochMs"] / 1000, NEW_YORK).date()
        if day < today - timedelta(days=5):
            continue
        try:
            amount = float(meta["amount"]) if kind == "DIVIDEND" else None
        except (KeyError, TypeError, ValueError):
            continue
        event = out.setdefault((kind, day), {"symbol": q["symbol"], "type": kind, "event_date": day.isoformat(), "amount": None, "message": a.get("message")})
        if amount is not None:
            event["amount"] = round((event["amount"] or 0) + amount, 6)
    return list(out.values())


def price_at(bars, when):
    """The market price for the minute of `when`, or the last one before it that day. None if there was none."""
    i = bisect.bisect_right(bars, (when.timestamp() // 60 * 60, math.inf)) - 1
    if i < 0 or datetime.fromtimestamp(bars[i][0], NEW_YORK).date() != when.astimezone(NEW_YORK).date():
        return None
    return number(bars[i][1])


def fill_history(closes, sessions):
    """One point per trading day from the first known close; days without a trade repeat the last close."""
    out, last = [], None
    for day in sessions:
        last = number(closes.get(day)) or last
        if last:
            out.append({"date": day, "price": last})
    return out


# ── Updater ───────────────────────────────────────────────────────────────────

class Updater:
    def __init__(self, store, yahoo, data_dir, webhook=None, calendar=None):
        self.store, self.yahoo, self.dir, self.webhook = store, yahoo, data_dir, webhook
        self.cal = calendar or xcals.get_calendar("XNYS")
        self.names, self.rows, self.written, self.misses = {}, {}, {}, {}
        self.repairs, self.alerted, self.splits_done, self.events_sent = [], {}, set(), set()
        self.checked_day, self.check_tries, self.next_check = None, 0, None
        self.last_success = utcnow()
        self.list_day = self.closes_day = None
        self.blocked_until, self.backoff = 0.0, 300

    def alert(self, kind, text):
        """Log every problem; send each kind to the webhook at most once an hour."""
        log.error(text)
        if self.webhook and time.monotonic() - self.alerted.get(kind, -1e9) > 3600:
            self.alerted[kind] = time.monotonic()
            try:
                requests.post(self.webhook, json={"text": text, "content": text}, timeout=10)
            except requests.RequestException as e:
                log.error("Alert not sent: %s", type(e).__name__)

    # Calendar
    def session_times(self, day):
        if not self.cal.is_session(day):
            return None
        return self.cal.session_open(day).to_pydatetime(), self.cal.session_close(day).to_pydatetime()

    def sessions(self, now):
        """Trading days of the last 5 years whose closing prices are final, as ISO dates."""
        end = (now - SETTLE).astimezone(NEW_YORK).date()
        days = [d.date().isoformat() for d in self.cal.sessions_in_range(end - timedelta(days=5 * 365), end)]
        if days and days[-1] == end.isoformat() and now < self.session_times(days[-1])[1] + SETTLE:
            days.pop()
        return days

    def hours(self, now):
        """The trading hours the database should use: today's until prices settle after the close, then the next day's."""
        day = self.cal.date_to_session(now.astimezone(NEW_YORK).date().isoformat(), direction="next")
        if now >= self.cal.session_close(day) + SETTLE:
            day = self.cal.next_session(day)
        return {"session_open": self.cal.session_open(day).isoformat(), "session_close": self.cal.session_close(day).isoformat(),
                "prev_open": self.cal.session_open(self.cal.previous_session(day)).isoformat()}

    # Work
    def settle(self, now):
        """After fresh prices: fill waiting orders, then recalculate portfolios and close shorts past the limit."""
        times = self.session_times(now.astimezone(NEW_YORK).date().isoformat())
        if times and now >= times[0]:
            opens, closes = (t.isoformat() for t in times)
            filled = 0
            while n := self.store.rpc("fill_pending_orders", p_open=opens, p_close=closes):
                filled += n
            if now >= times[1] + SETTLE:
                self.store.rpc("cancel_unfilled_orders", p_close=closes)
            if filled:
                log.info("Settled %d waiting orders", filled)
        closed = sum(self.store.rpc("refresh_portfolios", p_part=i) for i in range(10))
        if closed:
            log.warning("Closed the shorts of %d portfolios that passed the limit", closed)

    def company_actions(self, now, sessions=1):
        """Pay dividends and apply mergers that are due. Must run before trading opens, or right after a pass once it has:
        what someone held at the open is worked out from the trades since. `sessions`: days to look back."""
        today = now.astimezone(NEW_YORK).date()
        days = [d.date().isoformat() for d in self.cal.sessions_in_range(today - timedelta(days=10), today)][-sessions:]
        for day in days:
            paid = self.store.rpc("pay_dividends", p_date=day, p_open=self.session_times(day)[0].isoformat())
            if paid:
                log.info("Dividends of %s: %d portfolios", day, paid)
        if self.cal.is_session(today.isoformat()):
            for r in self.store.rpc("apply_due_mergers", p_trade_day=today.isoformat()):
                log.warning("Applied the merger of %s", r["symbol"])

    def refresh_list(self, today):
        stocks = load_stock_list(self.dir, self.alert)
        log.info("List: %d stocks, database: %s", len(stocks), self.store.rpc("set_stock_list", p_list=stocks))
        self.names = {s["symbol"]: s["name"] for s in stocks}
        self.rows = {s: r for s, r in self.rows.items() if s in self.names}
        self.written, self.misses = {}, {}  # each stock is fully rewritten once a day
        self.events_sent = set()
        self.company_actions(utcnow(), sessions=5)
        self.list_day = today

    def price_pass(self):
        """Ask Yahoo about every stock, save the changes. Returns the share of stocks reached."""
        started = time.monotonic()
        for r in self.store.rpc("extra_symbols"):  # merged companies, and stocks off the list that players still hold
            self.names.setdefault(r["symbol"], r["name"])
        symbols, events, day = list(self.names), [], utcnow().astimezone(NEW_YORK).date()
        todo = [symbols[i:i + QUOTE_BATCH] for i in range(0, len(symbols), QUOTE_BATCH)]
        checked, missing, blocked = 0, [], None
        paused = {}
        for r in self.store.rpc("pending_splits"):
            paused.setdefault(r["symbol"], []).append((r["split_date"], float(r["new_shares"]), float(r["old_shares"])))
        for attempt in range(2):
            failed = []
            for i, batch in enumerate(todo):
                try:
                    quotes = self.yahoo.quotes(batch)
                except RateLimited as e:
                    blocked = e
                    break
                except Exception as e:
                    log.warning("Batch failed (try %d): %s", attempt + 1, e)
                    failed.append(batch)
                    continue
                checked += len(batch)
                changed = []
                for s in batch:
                    row = quote_to_row(quotes[s], self.names[s]) if s in quotes else None
                    if not row:
                        missing.append(s)
                        continue
                    self.misses.pop(s, None)
                    events += company_events(quotes[s], day)
                    old = self.rows.get(s)
                    if old and row["last_traded_at"] < old["last_traded_at"]:
                        continue  # Yahoo sometimes answers with an older price
                    if self.apply_splits(quotes[s], row, paused.get(s, [])):
                        continue  # paused for a reverse split: keep the old price until shares are recalculated
                    self.rows[s] = row
                    if self.written.get(s) != self.display(row):
                        changed.append(row)
                self.save_rows(changed)
            todo = failed
            if blocked or not todo:
                break
        self.mark_missing(missing)
        coverage = checked / len(symbols)
        now = utcnow()
        fresh = [e for e in events if (e["symbol"], e["type"], e["event_date"], e["amount"]) not in self.events_sent]
        if fresh:
            self.store.rpc("save_company_events", p_events=fresh)
            self.events_sent |= {(e["symbol"], e["type"], e["event_date"], e["amount"]) for e in fresh}
        self.company_actions(now)  # before the status below opens trading for the day
        status = {"id": 1, "last_pass_at": now.isoformat(), "symbols_expected": len(symbols), "symbols_checked": checked, **self.hours(now)}
        if coverage >= GOOD_COVERAGE:
            self.last_success, self.backoff = now, 300
            status["last_success_at"] = now.isoformat()
        self.store.upsert("price_feed_status", [status], key="id")
        if coverage >= GOOD_COVERAGE:
            self.settle(now)
        log.info("Pass: checked %d/%d, no price %d, %.1fs", checked, len(symbols), len(missing), time.monotonic() - started)
        if blocked:
            self.pause(blocked)
        return coverage

    @staticmethod
    def display(row):
        # Volume alone does not count as a change: it moves constantly and every write is broadcast to browsers.
        # The day of the last trade does count: waiting orders fill once a stock has traded today.
        return tuple(row[k] for k in ("price", "dayHigh", "dayLow", "close_price", "open_price")) + (row["last_traded_at"][:10],)

    def apply_splits(self, quote, row, paused):
        """Adjust players' share counts. The database decides whether the price has changed yet.
        Returns True while the stock is paused: a reverse split waits until that trading day is over."""
        now, symbol = utcnow(), row["symbol"]
        listed = split_events(quote, now.astimezone(NEW_YORK).date())
        for day, new, old in paused + [e for e in listed if e[0] not in {p[0] for p in paused}]:
            if (symbol, day) in self.splits_done:
                continue
            trade_day = datetime.fromisoformat(self.hours(now)["session_open"]).astimezone(NEW_YORK).date().isoformat()
            result = self.store.rpc("apply_split", p_symbol=symbol, p_date=day, p_new_shares=new, p_old_shares=old,
                                    p_price=row["price"], p_prev_close=row["close_price"], p_trade_day=trade_day)
            if result == "halted":
                if not paused:
                    log.warning("Paused %s for a %g-for-%g reverse split", symbol, new, old)
                return True
            if result != "waiting":
                self.splits_done.add((symbol, day))
            if result == "applied":
                log.warning("Applied %g-for-%g split of %s", new, old, symbol)
        return False

    def save_rows(self, rows):
        if rows:
            now = utcnow().isoformat()
            self.store.upsert("stocks", [{**r, "updatedAt": now} for r in rows])
            self.written.update({r["symbol"]: self.display(r) for r in rows})

    def mark_missing(self, missing):
        for s in missing:
            self.misses[s] = self.misses.get(s, 0) + 1
        gone = [s for s in missing if self.misses[s] == MISSES_BEFORE_UNTRADABLE]
        if gone:
            log.warning("No Yahoo price, marked not tradable: %s", ", ".join(gone[:20]))
            self.store.upsert("stocks", [{"symbol": s, "is_tradable": False} for s in gone])
            for s in gone:
                self.written.pop(s, None)  # so it is written, and tradable again, when a price returns

    def save_closes(self, day):
        symbols, wrong = list(self.rows), []
        for i in range(0, len(symbols), QUOTE_BATCH):
            closes = {s: [self.rows[s]["price"], self.rows[s]["close_price"]] for s in symbols[i:i + QUOTE_BATCH]}
            wrong += [r["symbol"] for r in self.store.rpc("save_closes", p_date=day, p_closes=closes)]
        self.closes_day = day
        log.info("Saved closing prices for %s: %d stocks, %d to re-download", day, len(symbols), len(wrong))
        return wrong

    def find_repairs(self, now, extra=()):
        symbols, sessions, found = list(self.names), self.sessions(now), set(extra)
        for i in range(0, len(symbols), QUOTE_BATCH):
            found |= {r["symbol"] for r in self.store.rpc("history_gaps", p_symbols=symbols[i:i + QUOTE_BATCH], p_sessions=sessions)}
        self.repairs = sorted(found)
        log.info("History: %d stocks need repair", len(found))

    def repair_some(self, now):
        """Re-download one small group, so price passes are never held up."""
        batch, self.repairs = self.repairs[:SPARK_BATCH], self.repairs[SPARK_BATCH:]
        try:
            closes = self.yahoo.closes(batch)
        except RateLimited as e:
            self.repairs = batch + self.repairs
            return self.pause(e)
        except Exception as e:
            return log.warning("History failed for %s...: %s", batch[0], e)  # tried again after the next close
        sessions = self.sessions(now)
        history = {s: h for s in batch if (h := fill_history(closes.get(s, {}), sessions))}
        if history:
            self.store.rpc("replace_history", p_history=history)
        if len(history) < len(batch):
            log.info("No history at Yahoo: %s", ", ".join(s for s in batch if s not in history))
        if not self.repairs:
            log.info("History repair finished")

    # Nightly price check
    def check_day(self, now):
        """The latest trading day whose 10 PM Central has passed."""
        local = now.astimezone(CENTRAL)
        day = local.date() if local.hour >= CHECK_HOUR else local.date() - timedelta(days=1)
        return self.cal.date_to_session(day.isoformat(), direction="previous").date().isoformat()

    def true_prices(self, trades, today):
        """[{id, price}] for the trades we could look up. price is None when ours was already the last one."""
        when = {t["id"]: datetime.fromisoformat(t["price_time"]) for t in trades}
        date = {i: w.astimezone(NEW_YORK).date().isoformat() for i, w in when.items()}
        symbols = sorted({t["symbol"] for t in trades})
        bars = {}
        for i in range(0, len(symbols), SPARK_BATCH):
            batch = symbols[i:i + SPARK_BATCH]
            for attempt in range(2):
                try:
                    bars.update(self.yahoo.minutes(batch, 1 if set(date.values()) == {today} else 5))
                    break
                except RateLimited:
                    raise
                except Exception as e:
                    log.warning("Minute prices failed for %s... (try %d): %s", batch[0], attempt + 1, e)
        days = {s: {datetime.fromtimestamp(t, NEW_YORK).date().isoformat() for t, _ in b} for s, b in bars.items()}
        known = set().union(*days.values()) if days else set()  # days Yahoo has any minute prices for
        out = []
        for t in trades:
            s, day, row = t["symbol"], date[t["id"]], self.rows.get(t["symbol"])
            traded = datetime.fromisoformat(row["last_traded_at"]).astimezone(NEW_YORK).date().isoformat() if row else None
            if t["at_open"] and traded == day:
                out.append({"id": t["id"], "price": row["open_price"]})
            elif s in bars and day in known and (day in days[s] or traded != day):  # else Yahoo is missing data for a day the stock traded
                out.append({"id": t["id"], "price": None if t["at_open"] else price_at(bars[s], when[t["id"]])})
        return out

    def check_prices(self, day, now):
        """Reprice competition trades at the market price of the minute they were placed. True when none are left."""
        started, before, trades = time.monotonic(), self.session_times(day)[1].isoformat(), []
        while page := self.store.rpc("trades_to_check", p_before=before, p_after=trades[-1]["id"] if trades else 0):
            trades += page
        team = {t["id"]: t["team_id"] for t in trades}
        rows = sorted(self.true_prices(trades, now.astimezone(NEW_YORK).date().isoformat()), key=lambda r: team[r["id"]]) if trades else []
        changed = held = 0
        for i in range(0, len(rows), 500):
            for r in self.store.rpc("apply_checked_prices", p_rows=rows[i:i + 500]):
                changed, held = changed + r["changed"], held + r["held"]
        left = len(trades) - len(rows)
        log.info("Price check for %s: %d trades, %d repriced, %d not found, %.0fs", day, len(trades), changed, left, time.monotonic() - started)
        if held:
            self.alert("review", f"Price check: {held} trades differ by more than 50% and need a look in the admin panel")
        return left == 0

    def nightly(self, now, day):
        self.check_tries, self.next_check = self.check_tries + 1, now + CHECK_RETRY
        done = self.check_prices(day, now)
        if done:
            self.store.upsert("price_feed_status", [{"id": 1, "prices_checked_day": day}], key="id")
        elif self.check_tries >= CHECK_TRIES:
            self.alert("check", f"Some trades of {day} could not be price-checked. They will be tried again tomorrow night.")
        if done or self.check_tries >= CHECK_TRIES:
            self.checked_day, self.check_tries, self.next_check = day, 0, None

    def pause(self, error):
        self.blocked_until = time.monotonic() + self.backoff
        self.alert("blocked", f"Yahoo is limiting us ({error}); pausing {self.backoff // 60} min")
        self.backoff = min(self.backoff * 2, 3600)

    # Loop
    def step(self, now, next_pass):
        """Do the most urgent job. Returns when the next price pass is due."""
        today = now.astimezone(NEW_YORK).date().isoformat()
        times = self.session_times(today)
        if times:
            opens, closes = times
            if self.list_day != today and now >= opens - LIST_LEAD:
                self.refresh_list(today)
                return next_pass
            if opens + STALE_AFTER < now < closes and now - self.last_success > STALE_AFTER:
                self.alert("stale", f"Prices are stale: last good pass {self.last_success:%Y-%m-%d %H:%M} UTC")
        if time.monotonic() < self.blocked_until:
            return next_pass
        if times and opens <= now < closes + SETTLE and now >= next_pass:
            self.price_pass()
            return now + timedelta(seconds=PASS_INTERVAL)
        if times and now >= closes + SETTLE and self.closes_day != today and now >= next_pass:
            if self.price_pass() >= GOOD_COVERAGE:
                self.find_repairs(now, self.save_closes(today))
            return now + timedelta(seconds=PASS_INTERVAL)
        if not times or not opens - LIST_LEAD <= now < closes + SETTLE:  # it can take minutes, so never while prices are needed
            day = self.check_day(now)
            if self.checked_day != day and (self.next_check is None or now >= self.next_check):
                try:
                    self.nightly(now, day)
                except RateLimited as e:
                    self.pause(e)
                return next_pass
        if self.repairs:
            self.repair_some(now)
        return next_pass

    def start(self):
        now = utcnow()
        self.refresh_list(now.astimezone(NEW_YORK).date().isoformat())
        coverage = self.price_pass()
        self.find_repairs(now)
        return coverage


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        url, key = os.environ["API_URL"], os.environ["API_SECRET_KEY"]
    except KeyError as e:
        sys.exit(f"{e.args[0]} is not set")
    data_dir = Path(os.environ.get("UPDATER_DATA_DIR", "updater_data"))
    data_dir.mkdir(parents=True, exist_ok=True)
    lock = open(data_dir / "lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        sys.exit("Another updater is already running")

    up = Updater(Store(url, key), Yahoo(), data_dir, os.environ.get("ALERT_WEBHOOK_URL"))
    coverage = up.start()
    if "--once" in sys.argv:
        while up.repairs and time.monotonic() >= up.blocked_until:
            up.repair_some(utcnow())
        sys.exit(0 if coverage >= GOOD_COVERAGE and not up.repairs else 1)
    next_pass = utcnow() + timedelta(seconds=PASS_INTERVAL)  # start() has just done one
    while True:
        try:
            next_pass = up.step(utcnow(), next_pass)
        except Exception as e:
            log.exception("Step failed")
            up.alert("error", f"Price updater error: {type(e).__name__}: {str(e)[:200]}")
            time.sleep(30)
        due = (next_pass - utcnow()).total_seconds()
        time.sleep(0.1 if up.repairs and time.monotonic() >= up.blocked_until else due if 0 < due < 5 else 5)


if __name__ == "__main__":
    main()
