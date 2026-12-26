"""Run: python -m unittest scripts/test_price_updater.py  (no network, no database)"""
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
import price_updater as pu

CAL = pu.xcals.get_calendar("XNYS", start="2021-01-04", end="2027-06-30")


def at(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def quote(symbol, price=10.0, traded=1_798_000_000, **extra):
    return {"symbol": symbol, "regularMarketPrice": price, "regularMarketTime": traded,
            "regularMarketPreviousClose": 8.0, "shortName": symbol, **extra}


class FakeStore:
    def __init__(self):
        self.upserts, self.calls, self.gaps, self.split = [], [], [], []
        self.orders, self.split_answer, self.paused = [], "waiting", []
        self.extra, self.trades, self.checked = [], [], []

    def upsert(self, table, rows, key="symbol"):
        self.upserts.append((table, rows))

    def rpc(self, name, **args):
        self.calls.append((name, args))
        if name in ("fill_pending_orders", "refresh_portfolios", "cancel_unfilled_orders"):
            return self.orders.pop(0) if name == "fill_pending_orders" and self.orders else 0
        if name == "pending_splits":
            return self.paused
        if name == "extra_symbols":
            return self.extra
        if name == "pay_dividends":
            return 0
        if name == "trades_to_check":
            return [t for t in self.trades if t["id"] > args["p_after"] and t["id"] not in {c["id"] for c in self.checked}][:2]
        if name == "apply_checked_prices":
            self.checked += args["p_rows"]
            return [{"changed": len(args["p_rows"]), "held": 0}]
        if name == "apply_split":
            return self.split_answer
        return [{"symbol": s} for s in {"history_gaps": self.gaps, "save_closes": self.split}.get(name, [])]

    def written(self):
        return [r["symbol"] for t, rows in self.upserts if t == "stocks" for r in rows if "price" in r]


class FakeYahoo:
    def __init__(self, quotes):
        self.data, self.fail, self.calls, self.bars, self.asked = quotes, [], 0, {}, []

    def quotes(self, symbols):
        self.calls += 1
        if self.fail:
            e = self.fail.pop(0)
            if e:
                raise e
        return {s: self.data[s] for s in symbols if s in self.data}

    def minutes(self, symbols, days):
        self.asked.append((symbols, days))
        return {s: self.bars[s] for s in symbols if s in self.bars}

    def closes(self, symbols):
        return {s: {"2026-12-22": 5.0} for s in symbols if s in self.data}


class Base(unittest.TestCase):
    def make(self, symbols=("A", "B"), quotes=None):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = FakeStore()
        self.yahoo = FakeYahoo({s: quote(s) for s in symbols} if quotes is None else quotes)
        up = pu.Updater(self.store, self.yahoo, Path(tmp.name), calendar=CAL)
        up.names = {s: s for s in symbols}
        up.list_day = "2026-12-24"
        return up

    def setUp(self):
        pu.logging.disable(pu.logging.CRITICAL)


class ListTests(Base):
    def test_filter(self):
        keep = [("PAA", "Plains All American Pipeline, L.P. - Common Units representing Limited Partner Interests"),
                ("IEP", "Icahn Enterprises L.P. - Depositary Units representing Limited Partner Interests"),
                ("MARPS", "Marine Petroleum Trust - Units of Beneficial Interest"),
                ("PFBC", "Preferred Bank - Common Stock"), ("GOOGL", "Alphabet Inc. - Class A Common Stock")]
        drop = [("STRC", "Strategy Inc - Variable Rate Series A Perpetual Stretch Preferred Stock"),
                ("ZKPU", "Lafayette Digital Acquisition Corp. I - Unit"), ("WAFDP", "WaFd, Inc. - Depositary Shares"),
                ("PSNYW", "Polestar Automotive Holding UK Limited - Class C-1 ADS (ADW)"),
                ("JSM", "Navient LLC - 6% Senior Notes due December 15, 2043")]
        for s, n in keep:
            self.assertTrue(pu.is_company_stock(s, n), s)
        for s, n in drop:
            self.assertFalse(pu.is_company_stock(s, n), s)

    def test_cut_off_download_is_rejected(self):
        with self.assertRaises(ValueError):
            pu.parse_nasdaq("Symbol|Security Name|Test Issue|ETF\nA|A - Common Stock|N|N\n")

    def test_bad_list_keeps_last_good_one(self):
        with tempfile.TemporaryDirectory() as d:
            old = [{"symbol": f"S{i}"} for i in range(3700)]
            (Path(d) / "stock_list.json").write_text(json.dumps(old))
            text = "Symbol|Security Name|Test Issue|ETF\nA|A - Common Stock|N|N\nFile Creation Time: x|||\n"
            alerts = []
            with mock.patch.object(pu.requests, "get", return_value=mock.Mock(text=text)):
                self.assertEqual(pu.load_stock_list(Path(d), lambda *a: alerts.append(a)), old)
            self.assertEqual(len(alerts), 1)


class PriceTests(Base):
    def test_numbers(self):
        self.assertEqual(pu.number(0.03421), 0.0342)
        self.assertEqual(pu.number(344.755), 344.75 if round(344.755, 2) == 344.75 else 344.76)
        for bad in (None, 0, -1, float("nan"), float("inf"), 0.00001, "5"):
            self.assertIsNone(pu.number(bad), bad)

    def test_only_changes_are_written(self):
        up = self.make()
        self.assertEqual(up.price_pass(), 1)
        self.assertEqual(self.store.written(), ["A", "B"])
        self.yahoo.data["A"] = quote("A", 11.0)
        self.yahoo.data["B"] = quote("B", regularMarketVolume=999)
        up.price_pass()
        self.assertEqual(self.store.written(), ["A", "B", "A"])

    def test_older_answer_is_ignored(self):
        up = self.make(["A"])
        up.price_pass()
        self.yahoo.data["A"] = quote("A", 5.0, 1_797_000_000)
        up.price_pass()
        self.assertEqual(up.rows["A"]["price"], 10)

    def test_missing_stock_becomes_untradable_then_recovers(self):
        up = self.make(["A", "B"], {"A": quote("A")})
        marked = lambda: [r for t, rows in self.store.upserts if t == "stocks" for r in rows if r.get("is_tradable") is False]
        for _ in range(pu.MISSES_BEFORE_UNTRADABLE - 1):
            up.price_pass()
        self.assertEqual(marked(), [])
        up.price_pass()
        up.price_pass()
        self.assertEqual(marked(), [{"symbol": "B", "is_tradable": False}])
        self.yahoo.data["B"] = quote("B")
        up.price_pass()
        self.assertIn("B", self.store.written())

    def test_first_trade_of_the_day_is_written_even_at_the_same_price(self):
        up = self.make(["A"])
        up.price_pass()
        self.yahoo.data["A"] = quote("A", traded=1_798_000_000 + 86400)
        up.price_pass()
        self.assertEqual(self.store.written(), ["A", "A"])

    def test_splits(self):
        def action(ratio, day):
            return {"meta": {"splitRatio": ratio, "dateEpochMs": at(day + "T05:00:00").timestamp() * 1000}}
        q = quote("A", corporateActions=[action("1:15", "2026-12-24"), action("1:20", "2027-01-20"), action("2:1", "2026-12-01"), {"meta": {"amount": "1"}}, {}])
        self.assertEqual(pu.split_events(q, at("2026-12-28T12:00:00").date()), [("2026-12-24", 1.0, 15.0)])
        up = self.make(["A"], {"A": q})
        count = lambda: [n for n, _ in self.store.calls].count("apply_split")
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T15:00:00")):
            up.price_pass()
            self.store.split_answer = "applied"
            up.price_pass()
            up.price_pass()
        self.assertEqual(count(), 2)  # asks until it is applied, then stops

    def test_reverse_split_keeps_the_old_price_for_a_day(self):
        up = self.make(["A"])
        run = lambda t: mock.patch.object(pu, "utcnow", return_value=at(t))
        with run("2026-12-23T15:00:00"):
            up.price_pass()
        self.yahoo.data["A"] = quote("A", 100.0)  # Yahoo no longer lists the split; the database remembers it
        self.store.paused = [{"symbol": "A", "split_date": "2026-12-24", "new_shares": 1, "old_shares": 10}]
        self.store.split_answer = "halted"
        with run("2026-12-24T15:00:00"):
            up.price_pass()
        self.assertEqual((self.store.written(), up.rows["A"]["price"]), (["A"], 10.0))
        self.store.split_answer = "applied"
        with run("2026-12-24T18:20:00"):  # after that day's early close
            up.price_pass()
        self.assertEqual((self.store.written(), up.rows["A"]["price"]), (["A", "A"], 100.0))
        self.assertEqual([a["p_trade_day"] for n, a in self.store.calls if n == "apply_split"], ["2026-12-24", "2026-12-28"])

    def test_failed_batch_is_retried(self):
        up = self.make()
        self.yahoo.fail = [RuntimeError("HTTP 500")]
        self.assertEqual(up.price_pass(), 1)

    def test_failed_batch_does_not_mark_stocks_missing(self):
        up = self.make()
        self.yahoo.fail = [RuntimeError("x"), RuntimeError("x")]
        self.assertEqual(up.price_pass(), 0)
        self.assertEqual(up.misses, {})
        self.assertNotIn("last_success_at", self.store.upserts[-1][1][0])

    def test_rate_limit_pauses_and_backs_off(self):
        up = self.make()
        self.yahoo.fail = [pu.RateLimited("429")]
        up.price_pass()
        self.assertEqual(self.yahoo.calls, 1)
        now = at("2026-12-23T16:00:00")
        up.step(now, now)
        self.assertEqual(self.yahoo.calls, 1)  # still paused
        self.assertEqual(up.backoff, 600)


class ScheduleTests(Base):
    def test_sessions_and_early_close(self):
        up = self.make()
        self.assertEqual(up.sessions(at("2026-12-24T18:10:00"))[-1], "2026-12-23")  # closed early at 18:00, not settled
        self.assertEqual(up.sessions(at("2026-12-24T18:21:00"))[-1], "2026-12-24")
        self.assertEqual(up.sessions(at("2026-12-27T12:00:00"))[-1], "2026-12-24")  # holiday and weekend
        self.assertEqual(up.sessions(at("2026-12-29T02:00:00"))[-1], "2026-12-28")  # still the 28th in New York

    def day(self, up, start, hours):
        now = due = at(start)
        end = now + timedelta(hours=hours)
        while now < end:
            with mock.patch.object(pu, "utcnow", return_value=now), mock.patch.object(up, "refresh_list", side_effect=lambda d: setattr(up, "list_day", d)):
                due = up.step(now, due)
            now += timedelta(seconds=30)

    def test_normal_day(self):
        up = self.make()
        self.store.split = ["B"]
        self.day(up, "2026-12-28T05:00:00", 24)
        self.assertEqual(self.yahoo.calls, 411)  # one a minute from 14:30 to 21:19, then one closing pass
        saves = [a for n, a in self.store.calls if n == "save_closes"]
        self.assertEqual([(s["p_date"], s["p_closes"]["A"]) for s in saves], [("2026-12-28", [10.0, 8.0])])
        self.assertEqual([list(a["p_history"]) for n, a in self.store.calls if n == "replace_history"], [["B"]])
        self.assertEqual(up.list_day, "2026-12-28")

    def test_holiday_does_nothing(self):
        up = self.make()
        self.day(up, "2026-12-25T05:00:00", 24)
        self.assertEqual((self.yahoo.calls, [n for n, _ in self.store.calls]), (0, ["trades_to_check"]))  # the 24th's nightly check

    def test_orders_settle_after_good_passes_only_and_leftovers_are_cancelled_once(self):
        up = self.make()
        names = lambda: [n for n, _ in self.store.calls if n not in ("pending_splits", "extra_symbols", "pay_dividends", "apply_due_mergers")]
        self.yahoo.fail = [RuntimeError("x")] * 2
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T14:30:00")):
            up.price_pass()
            self.assertEqual(names(), [])
            self.store.orders = [200, 3]
            up.price_pass()
            self.assertEqual(names(), ["fill_pending_orders"] * 3 + ["refresh_portfolios"] * 10)
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T21:19:00")):
            up.price_pass()
        self.assertNotIn("cancel_unfilled_orders", names())
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T21:20:00")):
            up.price_pass()
        self.assertEqual([a["p_close"] for n, a in self.store.calls if n == "cancel_unfilled_orders"], ["2026-12-28T21:00:00+00:00"])

    def test_hours_given_to_the_database(self):
        up = self.make()
        def day(t):
            h = up.hours(at(t))
            return h["prev_open"][:10], h["session_open"][:10], h["session_close"][:16]
        self.assertEqual(day("2026-12-24T18:19:00"), ("2026-12-23", "2026-12-24", "2026-12-24T18:00"))
        self.assertEqual(day("2026-12-24T18:20:00"), ("2026-12-24", "2026-12-28", "2026-12-28T21:00"))
        self.assertEqual(day("2026-12-26T12:00:00"), ("2026-12-24", "2026-12-28", "2026-12-28T21:00"))
        self.assertEqual(day("2026-12-28T09:00:00"), ("2026-12-24", "2026-12-28", "2026-12-28T21:00"))

    def test_closes_wait_for_a_good_pass(self):
        up = self.make()
        self.yahoo.fail = [RuntimeError("x")] * 2
        self.day(up, "2026-12-24T18:20:00", 0.2)
        self.assertEqual([n for n, _ in self.store.calls].count("save_closes"), 1)
        self.assertEqual(self.yahoo.calls, 3)

    def test_stale_alert(self):
        up = self.make()
        up.last_success, up.blocked_until = at("2026-12-23T21:00:00"), 1e12
        with mock.patch.object(up, "alert") as alert:
            up.step(at("2026-12-28T14:35:00"), at("2026-12-28T14:35:00"))
            self.assertEqual([c.args[0] for c in alert.call_args_list if c.args[0] == "stale"], [])
            up.step(at("2026-12-28T14:45:00"), at("2026-12-28T14:45:00"))
            self.assertIn("stale", [c.args[0] for c in alert.call_args_list])


class EventTests(Base):
    def action(self, kind, day, amount=None):
        return {"message": kind, "meta": {"eventType": kind, "dateEpochMs": at(day + "T05:00:00").timestamp() * 1000, **({"amount": amount} if amount else {})}}

    def test_parse(self):
        q = quote("A", corporateActions=[self.action("DIVIDEND", "2027-01-05", "0.2"), self.action("DIVIDEND", "2027-01-05", "1.05"), self.action("DIVIDEND", "2026-12-01", "9"),
                                         self.action("DIVIDEND", "2027-01-06"), self.action("DELISTING", "2027-01-07"), self.action("SPLIT", "2027-01-07"), {}])
        got = [(e["type"], e["event_date"], e["amount"]) for e in pu.company_events(q, at("2026-12-28T12:00:00").date())]
        self.assertEqual(got, [("DIVIDEND", "2027-01-05", 1.25), ("DELISTING", "2027-01-07", None)])

    def test_sent_once_and_paid_before_trading_opens(self):
        up = self.make(["A"], {"A": quote("A", corporateActions=[self.action("DIVIDEND", "2026-12-28", "0.2")])})
        order, upsert = [], self.store.upsert
        self.store.upsert = lambda t, rows, key="symbol": (order.append(t), upsert(t, rows, key))
        rpc = self.store.rpc
        self.store.rpc = lambda n, **a: (order.append(n), rpc(n, **a))[1]
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T14:31:00")):
            up.price_pass()
            up.price_pass()
        self.assertEqual(order.count("save_company_events"), 1)
        self.assertLess(order.index("save_company_events"), order.index("pay_dividends"))
        self.assertLess(order.index("pay_dividends"), order.index("price_feed_status"))
        self.assertLess(order.index("apply_due_mergers"), order.index("price_feed_status"))
        self.assertEqual([(a["p_date"], a["p_open"]) for n, a in self.store.calls if n == "pay_dividends"][0], ("2026-12-28", "2026-12-28T14:30:00+00:00"))

    def test_missed_days_are_caught_up(self):
        up = self.make(["A"])
        up.company_actions(at("2026-12-28T13:00:00"), sessions=5)
        self.assertEqual([a["p_date"] for n, a in self.store.calls if n == "pay_dividends"], ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28"])

    def test_extra_stocks_are_priced(self):
        up = self.make(["A"], {"A": quote("A"), "NEW": quote("NEW")})
        self.store.extra = [{"symbol": "NEW", "name": "New Co"}]
        up.price_pass()
        self.assertEqual(self.store.written(), ["A", "NEW"])


class PriceCheckTests(Base):
    def trade(self, i, symbol, when, at_open=False):
        return {"id": i, "team_id": "t%d" % (i % 2), "symbol": symbol, "price_time": when + "+00:00", "at_open": at_open}

    def bars(self, *rows):
        return [(at(t).timestamp(), p) for t, p in rows]

    def test_price_at(self):
        bars = self.bars(("2026-12-23T20:59:00", 1), ("2026-12-28T14:30:00", 10), ("2026-12-28T14:32:00", 12.345))
        for when, want in (("14:30:59", 10), ("14:31:20", 10), ("14:32:00", pu.number(12.345)), ("20:00:00", pu.number(12.345)), ("14:29:59", None)):
            self.assertEqual(pu.price_at(bars, at("2026-12-28T" + when)), want, when)  # never yesterday's

    def test_which_day(self):
        up = self.make()
        for now, day in (("2026-12-29T03:59:00", "2026-12-24"), ("2026-12-29T04:00:00", "2026-12-28"), ("2026-12-29T20:00:00", "2026-12-28"), ("2026-12-27T12:00:00", "2026-12-24"),
                         ("2027-03-16T02:59:00", "2027-03-12"), ("2027-03-16T03:00:00", "2027-03-15")):  # the last day is after the clocks change
            self.assertEqual(up.check_day(at(now)), day, now)

    def run_check(self, trades, bars, now="2026-12-29T04:00:00"):
        up = self.make(["A", "B", "C"])
        traded = at("2026-12-28T20:59:00").timestamp()
        self.yahoo.data = {s: quote(s, 10.0, traded, regularMarketOpen=9.5) for s in "ABC"}
        with mock.patch.object(pu, "utcnow", return_value=at("2026-12-28T21:30:00")):
            up.price_pass()
        self.store.trades, self.yahoo.bars = trades, bars
        up.nightly(at(now), "2026-12-28")
        return up

    def test_check(self):
        day = "2026-12-28T"
        up = self.run_check([self.trade(1, "A", day + "15:00:10"), self.trade(2, "A", day + "14:30:00", True), self.trade(3, "B", day + "16:00:00"), self.trade(4, "A", day + "15:01:00")],
                            {"A": self.bars((day + "15:00:00", 11), (day + "15:01:00", 12)), "B": self.bars((day + "17:00:00", 5))})
        self.assertEqual({c["id"]: c["price"] for c in self.store.checked}, {1: 11, 2: 9.5, 3: None, 4: 12})  # B had not traded yet at 16:00
        self.assertEqual((self.yahoo.asked, up.checked_day), ([(["A", "B"], 1)], "2026-12-28"))
        self.assertEqual(self.store.upserts[-1], ("price_feed_status", [{"id": 1, "prices_checked_day": "2026-12-28"}]))

    def test_missing_data_is_left_and_retried(self):
        day = "2026-12-28T"
        up = self.run_check([self.trade(1, "A", day + "15:00:10"), self.trade(2, "B", day + "15:00:10"), self.trade(3, "C", day + "15:00:10")],
                            {"A": self.bars((day + "15:00:00", 11)), "B": self.bars(("2026-12-24T15:00:00", 5))})  # B: no bars for a day it traded; C: no answer
        self.assertEqual([c["id"] for c in self.store.checked], [1])
        self.assertEqual((up.checked_day, up.next_check), (None, at("2026-12-29T04:30:00")))
        self.yahoo.bars["B"] = self.yahoo.bars["C"] = self.yahoo.bars["A"]
        up.nightly(at("2026-12-29T04:30:00"), "2026-12-28")
        self.assertEqual((sorted(c["id"] for c in self.store.checked), up.checked_day), ([1, 2, 3], "2026-12-28"))

    def test_no_data_at_all_changes_nothing(self):
        up = self.run_check([self.trade(1, "A", "2026-12-23T15:00:10")], {"A": self.bars(("2026-12-28T15:00:00", 11))})
        self.assertEqual((self.store.checked, up.checked_day, self.yahoo.asked[0][1]), ([], None, 5))

    def test_runs_once_at_night_and_never_in_market_hours(self):
        up = self.make()
        with mock.patch.object(up, "price_pass", return_value=1), mock.patch.object(up, "save_closes", side_effect=lambda d: setattr(up, "closes_day", d) or []), mock.patch.object(up, "find_repairs"), \
             mock.patch.object(up, "refresh_list", side_effect=lambda d: setattr(up, "list_day", d)), mock.patch.object(up, "nightly", side_effect=lambda n, d: (ran.append((n, d)), setattr(up, "checked_day", d))):
            ran, now, due = [], at("2026-12-28T13:30:00"), at("2026-12-28T13:30:00")  # started an hour before the open
            while now < at("2026-12-29T12:00:00"):
                due = up.step(now, due)
                now += timedelta(minutes=1)
        self.assertEqual(ran, [(at("2026-12-28T21:21:00"), "2026-12-24"), (at("2026-12-29T04:00:00"), "2026-12-28")])


class HistoryTests(Base):
    def test_fill(self):
        self.assertEqual(pu.fill_history({"2026-12-22": 5.0, "2026-12-26": 9.0}, ["2026-12-21", "2026-12-22", "2026-12-23"]),
                         [{"date": "2026-12-22", "price": 5.0}, {"date": "2026-12-23", "price": 5.0}])

    def test_repair_keeps_queue_when_blocked(self):
        up = self.make()
        up.repairs = ["A", "B"]
        with mock.patch.object(self.yahoo, "closes", side_effect=pu.RateLimited("429")):
            up.repair_some(at("2026-12-23T23:00:00"))
        self.assertEqual(up.repairs, ["A", "B"])


if __name__ == "__main__":
    unittest.main()
