#!/usr/bin/env python3
"""The load test around players.mjs. Run as root by the systemd services; see server/README.md.

  loadtest.py setup     add the fake teams and write the config for players.mjs
  loadtest.py guard     watch the server; shut Brightside down if it is overloaded; write the summary at the end
  loadtest.py cleanup   check the trades, then remove every fake player and trade

Settings (environment variables): TEAMS, STEPS, and for practice runs DB, API, WEB, NAME, UNIT.
STEPS: "<time>=<players>/<seconds between one player's trades>", times in Central, or +<seconds> from now. The last is "<time>=end".
"""
import base64
import csv
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

CENTRAL = ZoneInfo("America/Chicago")
DB = os.environ.get("DB", "brightside")
API = os.environ.get("API", "http://127.0.0.1:8000")
WEB = os.environ.get("WEB", "http://127.0.0.1:3000")
UNIT = os.environ.get("UNIT", "brightside-loadtest.service")
TEAMS = int(os.environ.get("TEAMS", "2500"))
STEPS = os.environ.get("STEPS", "")
RESULTS = Path("/srv/brightside/load-tests") / os.environ.get("NAME", datetime.now(CENTRAL).date().isoformat())
CONFIG = Path("/run/brightside-loadtest/config.json")
SHUTDOWN = RESULTS / "SHUTDOWN.txt"
COMPETITION = "10ad7e57-0000-4000-8000-000000000001"   # only ever holds fake teams
FAKE = "loadtest-%@example.invalid"

# ── Limits. Anything past them shuts Brightside down. ──
CPU_LIMIT, CPU_SECONDS = map(int, os.environ.get("CPU_LIMIT", "90/120").split("/"))          # percent of both CPUs, for this long
MEMORY_LIMIT, MEMORY_SECONDS = 800, 10    # MB still available
DISK_LIMIT = 5_000                        # MB free
FAIL_LIMIT = 5                            # percent of requests in the last minute
NEIGHBOUR_LIMIT, NEIGHBOUR_SECONDS = 3.0, 30   # seconds to answer
EVERY = 5
NEIGHBOURS = {"afterglow": "http://127.0.0.1:8420/", "afterglow-one": "http://127.0.0.1:8410/"}
PROGRAMS = {"players": UNIT, "database": "postgresql@17-main.service", "data API": "brightside-rest.service", "logins": "brightside-auth.service",
            "website": "brightside-web.service", "updater": "brightside-updater.service", "web server": "caddy.service"}
PROGRAMS |= json.loads(os.environ.get("PROGRAMS", "{}"))   # a practice run uses its own copies


def sql(text):
    return subprocess.run(["runuser", "-u", "postgres", "--", "psql", "-v", "ON_ERROR_STOP=1", "-qAt", "-d", DB], input=text, text=True, check=True, capture_output=True, cwd="/").stdout.strip()


def parse_steps(text, now):
    steps = []
    for part in text.split():
        when, what = part.split("=")
        if when.startswith("+"):
            at = now.timestamp() + int(when[1:])
        else:
            hour, minute = map(int, when.split(":"))
            at = now.replace(hour=hour, minute=minute, second=0, microsecond=0).timestamp()
        players, every = (0, 60) if what == "end" else map(int, what.split("/"))
        steps.append({"at": int(at * 1000), "players": players, "trade_every": every})
    if not steps or steps[-1]["players"] or steps != sorted(steps, key=lambda s: s["at"]) or max(s["players"] for s in steps) > TEAMS * 2:
        raise SystemExit(f"Bad STEPS: {text!r}")
    return steps


# ── Setup and cleanup ──
def secret(name):
    return re.search(rf"^{name}=(.*)$", Path("/etc/brightside/secrets.env").read_text(), re.M).group(1)


def token(uid, key, expires):
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
    body = b64(b'{"alg":"HS256","typ":"JWT"}') + "." + b64(json.dumps({"sub": uid, "role": "authenticated", "aud": "authenticated", "exp": expires}).encode())
    return body + "." + b64(hmac.new(key.encode(), body.encode(), hashlib.sha256).digest())


REMOVE = f"""
DELETE FROM public.competitions WHERE id = '{COMPETITION}';
DELETE FROM auth.users WHERE email LIKE '{FAKE}';
"""


def setup():
    steps = parse_steps(STEPS, datetime.now(CENTRAL))
    if SHUTDOWN.exists():
        raise SystemExit(f"{SHUTDOWN} is still there from an earlier run. Read it, then move the folder away.")
    RESULTS.mkdir(parents=True, exist_ok=True)
    password = secrets.token_hex(16)
    sql(f"""BEGIN; {REMOVE}
INSERT INTO public.competitions (id, name, admin_user_id, starting_cash, start_date, end_date, status, visibility)
  SELECT '{COMPETITION}', 'Load test', (SELECT user_id FROM public.admin_users ORDER BY 1 LIMIT 1), 100000, d - 1, d + 3, 'active', 'private' FROM (SELECT public._today() AS d) x;
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  SELECT '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'loadtest-' || n || '@example.invalid', h, now(), '', '', '', '',
    '{{"provider":"email","providers":["email"]}}', '{{}}', now(), now()
  FROM generate_series(1, {TEAMS * 2}) n, (SELECT extensions.crypt('{password}', extensions.gen_salt('bf', 10)) AS h) p;
INSERT INTO public.competition_teams (competition_id, name, cash, total_value, starting_cash) SELECT '{COMPETITION}', 'Load test ' || n, 100000, 100000, 100000 FROM generate_series(1, {TEAMS}) n;
INSERT INTO public.team_members (team_id, slot, competition_id, full_name, email, uid, joined_at)
  SELECT t.id, 1 + (n - 1) % 2, '{COMPETITION}', 'Load Test', u.email, u.id, now() FROM generate_series(1, {TEAMS * 2}) n
  JOIN auth.users u ON u.email = 'loadtest-' || n || '@example.invalid' JOIN public.competition_teams t ON t.competition_id = '{COMPETITION}' AND t.name = 'Load test ' || (n + 1) / 2;
COMMIT; ANALYZE auth.users, public.competition_teams, public.team_members;""")
    players = [r.split("|") for r in sql(f"SELECT id, email FROM auth.users WHERE email LIKE '{FAKE}' ORDER BY random()").splitlines()]
    stocks = [[s, float(p)] for s, p in (r.split("|") for r in sql("SELECT symbol, price FROM public.stocks WHERE is_active AND is_tradable AND price >= 3 AND price < 2000 AND market_cap >= 50000000").splitlines())]
    key, expires = secret("JWT_SECRET"), steps[-1]["at"] // 1000 + 600
    # Only the players' own program can read this: it holds their logins.
    owner = CONFIG.parent.stat()
    CONFIG.touch(mode=0o600)
    CONFIG.write_text(json.dumps({"api": API, "web": WEB, "anon_key": secret("ANON_KEY"), "password": password, "competition": COMPETITION, "results": str(RESULTS), "ramp_ms": 60_000 if ":" in STEPS else 40_000,
                                  "steps": steps, "stocks": stocks, "players": [{"id": i, "email": e, "token": token(i, key, expires)} for i, e in players]}))
    os.chown(CONFIG, owner.st_uid, owner.st_gid)
    shutil.chown(RESULTS, owner.st_uid, owner.st_gid)
    print(f"{len(players)} fake players in {TEAMS} teams, {len(stocks)} stocks, results in {RESULTS}")


def cleanup():
    if SHUTDOWN.exists():
        return print("Shut down, so the fake players are removed by server/on.sh when Brightside starts again.")
    teams = f"SELECT id FROM public.competition_teams WHERE competition_id = '{COMPETITION}'"
    if sql(f"SELECT count(*) FROM ({teams}) t") != "0":
        check = sql(f"""SELECT 'Trades saved in the database: ' || count(*) FROM public.portfolio_log WHERE team_id IN ({teams}) AND type IN ('BUY','SELL','SHORT','COVER');
SELECT 'Teams with negative cash: ' || count(*) FROM public.competition_teams WHERE competition_id = '{COMPETITION}' AND cash < 0;
SELECT 'Database size: ' || pg_size_pretty(pg_database_size(current_database()))""")
        print(check)
        if RESULTS.is_dir():
            (RESULTS / "database.txt").write_text(check + "\n")
    sql(f"BEGIN; {REMOVE} COMMIT;")
    left = sql(f"SELECT count(*) FROM auth.users WHERE email LIKE '{FAKE}'")
    print(f"Fake players left: {left}")
    CONFIG.unlink(missing_ok=True)
    sql("VACUUM ANALYZE")


# ── Guard ──
def cpu_times():
    v = list(map(int, Path("/proc/stat").read_text().split("\n", 1)[0].split()[1:9]))
    return sum(v), v[3] + v[4], v[7]        # all, idle, taken by Azure


def memory():
    m = {k: int(v.split()[0]) // 1024 for k, v in (l.split(":") for l in Path("/proc/meminfo").read_text().splitlines())}
    return m["MemAvailable"], m["SwapTotal"] - m["SwapFree"]


def unit_cpu():
    out = {}
    for name, unit in PROGRAMS.items():
        for path in Path("/sys/fs/cgroup/system.slice").glob(f"**/{unit}/cpu.stat"):
            try:
                out[name] = int(path.read_text().split()[1]) / 1e6
            except OSError:
                pass
    return out


def answer_time(url):
    started = time.monotonic()
    try:
        urllib.request.urlopen(url, timeout=NEIGHBOUR_LIMIT + 1).close()
    except urllib.error.HTTPError as e:
        if e.code >= 500:
            return 99.0
    except OSError:
        return 99.0
    return time.monotonic() - started


def active(unit):
    return subprocess.run(["systemctl", "show", "-p", "ActiveState", "--value", unit], capture_output=True, text=True).stdout.strip()


def shut_down(reason):
    now = datetime.now(CENTRAL).strftime("%Y-%m-%d %H:%M:%S Central")
    SHUTDOWN.write_text(f"{now}: Brightside was shut down.\nReason: {reason}\nTo start it again: sudo /srv/brightside/current/server/on.sh\n")
    print(f"SHUTTING DOWN: {reason}", flush=True)
    subprocess.run(["systemctl", "kill", "-s", "KILL", UNIT])
    subprocess.run([str(Path(__file__).parents[1] / "off.sh")])


class Limits:
    """Remembers how long each limit has been passed, so one short spike does not shut anything down."""
    def __init__(self):
        self.since = {}

    def over(self, name, passed, seconds, now):
        if not passed:
            self.since.pop(name, None)
            return False
        return now - self.since.setdefault(name, now) >= seconds


def guard():
    RESULTS.mkdir(parents=True, exist_ok=True)
    limits, seen, started = Limits(), False, time.monotonic()
    names = list(PROGRAMS)
    with open(RESULTS / "resources.csv", "w", newline="") as f:
        out = csv.writer(f)
        out.writerow(["time", "online", "cpu", "taken_by_azure", "memory_available_mb", "swap_used_mb", "disk_free_mb", *(f"{n}_s" for n in NEIGHBOURS), *(f"cpu_{n}" for n in names)])
        before, units, last = cpu_times(), unit_cpu(), time.monotonic()
        while True:
            time.sleep(EVERY)
            state = active(UNIT)
            seen = seen or state in ("activating", "active")
            if (seen and state in ("inactive", "failed")) or (not seen and time.monotonic() - started > 120):
                break
            now, after, units_now = time.monotonic(), cpu_times(), unit_cpu()
            total = max(1, after[0] - before[0])
            cpu, taken = 100 * (1 - (after[1] - before[1]) / total), 100 * (after[2] - before[2]) / total
            share = [round(100 * max(0, units_now.get(n, 0) - units.get(n, 0)) / (now - last) / os.cpu_count(), 1) for n in names]
            before, units, last = after, units_now, now
            available, swap = memory()
            disk = shutil.disk_usage("/").free // 2**20
            slow = {n: answer_time(u) for n, u in NEIGHBOURS.items()}
            try:
                game = json.loads((RESULTS / "state.json").read_text())
            except (OSError, ValueError):
                game = {"online": 0, "requests": 0, "failed": 0, "full_minute": False}
            out.writerow([datetime.now(ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%SZ"), game["online"], round(cpu, 1), round(taken, 1), available, swap, disk, *(round(v, 3) for v in slow.values()), *share])
            f.flush()
            failed = 100 * game["failed"] / max(1, game["requests"])
            for name, passed, seconds, text in [
                ("cpu", cpu > CPU_LIMIT, CPU_SECONDS, f"CPU was above {CPU_LIMIT}% for {CPU_SECONDS} seconds (now {cpu:.0f}%)"),
                ("memory", available < MEMORY_LIMIT, MEMORY_SECONDS, f"only {available} MB of memory was left"),
                ("disk", disk < DISK_LIMIT, 0, f"only {disk} MB of disk space was left"),
                ("failed", game["full_minute"] and game["requests"] > 100 and failed > FAIL_LIMIT, 0, f"{failed:.1f}% of requests failed in the last minute"),
                *((n, v > NEIGHBOUR_LIMIT, NEIGHBOUR_SECONDS, f"{n} stopped answering or took more than {NEIGHBOUR_LIMIT:.0f} seconds") for n, v in slow.items()),
            ]:
                if limits.over(name, passed, seconds, time.monotonic()):
                    shut_down(f"{text}, with {game['online']} players online")
                    time.sleep(EVERY)
                    with open(SHUTDOWN, "a") as s:
                        s.write("Right after: " + ", ".join(f"{n} answered in {answer_time(u):.2f} s" for n, u in NEIGHBOURS.items()) + f", {memory()[0]} MB of memory available\n")
                    return summary()
    summary()


def summary():
    """One table row per number of players online, so it is clear where it starts to struggle."""
    rows = lambda name: list(csv.DictReader(open(RESULTS / name))) if (RESULTS / name).exists() else []
    level = lambda n: round(int(n), -2)
    use, req = defaultdict(list), defaultdict(lambda: defaultdict(list))
    for r in rows("resources.csv"):
        use[level(r["online"])].append(r)
    for r in rows("requests.csv"):
        req[level(r["online"])][r["kind"]].append(r)
    lines = [f"# Load test {RESULTS.name}", ""]
    lines += [SHUTDOWN.read_text() if SHUTDOWN.exists() else "Finished without a shutdown.", ""]
    lines += ["| Players online | Minutes | CPU average | CPU highest | Lowest free memory (MB) | Requests/s | Failed | Trades/s | Trade, typical (ms) | Trade, slowest 5% (ms) | Afterglow, slowest (s) |", "|---" * 11 + "|"]
    num = lambda rs, k: [float(r[k]) for r in rs if r[k] != ""]
    mean = lambda v: sum(v) / len(v) if v else 0
    for n in sorted(use):
        u, kinds = use[n], req[n]
        secs = len(u) * EVERY
        if n == 0 or secs < 30:
            continue
        every = [r for k in kinds.values() for r in k]
        times = max(1, len({r["time"] for r in every})) * 5
        count, failed, trades = sum(num(every, "count")), sum(num(every, "failed")), kinds.get("trade", [])
        lines.append(f"| {n:,} | {secs / 60:.1f} | {mean(num(u, 'cpu')):.0f}% | {max(num(u, 'cpu')):.0f}% | {min(num(u, 'memory_available_mb')):.0f} | {count / times:.0f} | {100 * failed / max(1, count):.2f}% | "
                     f"{sum(num(trades, 'count')) / times:.1f} | {mean(num(trades, 'median_ms')):.0f} | {mean(num(trades, 'p95_ms')):.0f} | {max(max(num(u, k + '_s')) for k in NEIGHBOURS):.2f} |")
    busiest = max(use) if use else 0
    if busiest:
        lines += ["", f"CPU by program with {busiest:,} players: " + ", ".join(f"{n} {mean(num(use[busiest], 'cpu_' + n)):.0f}%" for n in PROGRAMS) + ".",
                  "\"players\" is the test itself, which real visitors would not use."]
    try:
        game = json.loads((RESULTS / "state.json").read_text())
        lines += ["", f"Trades filled: {game['filled']:,}. Left waiting: {game['waiting']:,}.", "", "Failures and refusals:"] + [f"- {n:,} x {why}" for why, n in sorted(game["reasons"].items(), key=lambda x: -x[1])[:15]]
    except (OSError, ValueError):
        pass
    (RESULTS / "summary.md").write_text("\n".join(lines) + "\n")
    print(f"Wrote {RESULTS / 'summary.md'}")


if __name__ == "__main__":
    {"setup": setup, "guard": guard, "cleanup": cleanup, "summary": summary}[sys.argv[1]]()
