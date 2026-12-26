// Simulated players for the load test. Started by brightside-loadtest.service; see server/README.md.
//   node players.mjs <config.json>     (loadtest.py setup writes the config)
// Each player does what an open simulator page does: 5 requests a minute, plus trades in the test competition.
import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import http from 'node:http';

const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const agent = new http.Agent({ keepAlive: true, maxSockets: 500 });
const TIMEOUT = 10_000;
const TICK = 5_000;
const pick = list => list[Math.floor(Math.random() * list.length)];
const around = ms => ms * (0.5 + Math.random());

// ── Requests and their statistics ──
let window = {};            // kind -> { ms: [], failed, refused }
const totals = {};
const reasons = {};         // why requests failed or trades were refused
const recent = [];          // the last minute, for the guard

function note(kind, ms, result, reason) {
  for (const box of [window, totals]) {
    const s = (box[kind] ??= { ms: [], count: 0, failed: 0, refused: 0 });
    s.count++;
    if (box === window) s.ms.push(ms);
    if (result !== 'ok') s[result]++;
  }
  if (reason) reasons[`${kind}: ${reason}`] = (reasons[`${kind}: ${reason}`] ?? 0) + 1;
}

function call(kind, base, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise(resolve => {
    const started = performance.now();
    const url = new URL(base + path);
    let settled = false;
    const done = (result, reason, data) => {
      if (settled) return;
      settled = true;
      note(kind, performance.now() - started, result, reason);
      resolve(result === 'ok' ? data ?? true : null);
    };
    const payload = body && JSON.stringify(body);
    const req = http.request({ agent, host: url.hostname, port: url.port, path: url.pathname + url.search, method, timeout: TIMEOUT,
      headers: { ...headers, ...(payload && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }) } }, res => {
      const parts = [];
      res.on('data', d => parts.push(d));
      res.on('error', e => done('failed', e.code ?? e.message));
      res.on('end', () => {
        const text = Buffer.concat(parts).toString();
        if (res.statusCode < 300) {
          let data = null;
          if (kind !== 'page' && kind !== 'prices') try { data = JSON.parse(text); } catch { /* an empty answer is fine */ }
          return done('ok', null, data);
        }
        let error = {};
        try { error = JSON.parse(text); } catch { /* not JSON */ }
        // P0001 is the game saying no, such as "not enough cash". That is a correct answer, not a failure.
        done(error.code === 'P0001' ? 'refused' : 'failed', `${res.statusCode} ${error.code ?? ''} ${String(error.message ?? '').slice(0, 80)}`);
      });
    });
    req.on('timeout', () => { done('failed', 'no answer in 10 seconds'); req.destroy(); });
    req.on('error', e => done('failed', e.code ?? e.message));
    req.end(payload);
  });
}

// ── One player ──
class Player {
  constructor({ id, email, token }) {
    Object.assign(this, { id, email, on: false, holdings: {}, cash: 0 });
    this.headers = { apikey: cfg.anon_key, Authorization: `Bearer ${token}` };
  }
  api(kind, path, body) { return call(kind, cfg.api, `/rest/v1/${path}`, { headers: this.headers, ...(body && { method: 'POST', body }) }); }
  start() {
    this.on = true;
    this.later('poll', Math.random() * 1000);
    this.later('trade', Math.random() * tradeEvery * 1000);
  }
  stop() { this.on = false; clearTimeout(this.pollTimer); clearTimeout(this.tradeTimer); }
  later(what, ms) {
    this[`${what}Timer`] = setTimeout(async () => {
      const began = Date.now();
      await this[what]();
      // A page polls once a minute, however long the answers take.
      if (this.on) this.later(what, what === 'poll' ? Math.max(1000, 60_000 - (Date.now() - began)) : around(tradeEvery * 1000));
    }, ms);
  }
  async poll() {
    const [team] = await Promise.all([
      this.api('my_team', 'rpc/my_team', { p_competition_id: cfg.competition }),
      this.api('poll', 'rpc/market_status', {}),
      this.api('poll', 'pending_orders?select=id,team_id,type,symbol,shares,status,reason,created_at&order=id.desc&limit=100'),
      this.api('poll', 'price_feed_status?select=prices_checked_day'),
      this.api('poll', `game_state?select=cash,holdings,updated_at&uid=eq.${this.id}`),
    ]);
    if (team?.holdings) this.take(team);
    if (Math.random() < 0.02) await this.api('leaderboard', 'rpc/get_team_leaderboard', { p_competition_id: cfg.competition });
  }
  take({ cash, holdings }) { this.cash = Number(cash); this.holdings = holdings; }
  async trade() {
    const held = Object.keys(this.holdings);
    const wantsOut = held.length >= 12 || (held.length > 2 && Math.random() < 0.45);
    let type, symbol, shares;
    if (wantsOut) {
      const key = pick(held);
      const short = key.startsWith('SHORT:');
      const h = this.holdings[key];
      type = short ? 'COVER' : 'SELL';
      symbol = short ? key.slice(6) : key;
      shares = Math.max(1, Math.floor(Number(h?.shares ?? h) * (Math.random() < 0.6 ? 1 : 0.5)));
    } else {
      const stock = pick(cfg.stocks);
      type = Math.random() < 0.85 ? 'BUY' : 'SHORT';
      symbol = stock[0];
      shares = Math.max(1, Math.floor((500 + Math.random() * 4500) / stock[1]));
    }
    const answer = await this.api('trade', 'rpc/place_trade', { p_type: type, p_symbol: symbol, p_shares: shares, p_request_id: randomUUID(), p_competition_id: cfg.competition });
    if (answer?.holdings) { this.take(answer); if (answer.status === 'filled') filled++; else waiting++; }
  }
}

// ── The schedule ──
const players = cfg.players.map(p => new Player(p));
let online = 0, target = 0, tradeEvery = 60, filled = 0, waiting = 0;
const steps = cfg.steps;    // [{ at: ms, players, trade_every }], the last one has players 0
const RAMP = Math.min(60_000, cfg.ramp_ms);

function follow() {
  const now = Date.now();
  const i = steps.findLastIndex(s => s.at <= now);
  if (i < 0) return;
  const step = steps[i], before = steps[i - 1]?.players ?? 0;
  tradeEvery = step.trade_every;
  target = Math.round(before + (step.players - before) * Math.min(1, (now - step.at) / RAMP));
  while (online < target) players[online++].start();
  while (online > target) players[--online].stop();
  if (i === steps.length - 1 && online === 0) finish();
}

// Things that do not grow with the number of players, because Cloudflare answers most of them in front of the real site.
const extras = [
  setInterval(() => online && call('prices', cfg.web, '/api/prices'), 5_000),
  setInterval(() => online && call('prices', cfg.web, '/api/stocks'), 30_000),
  setInterval(() => online && call('page', cfg.web, '/simulator'), 500),
  setInterval(() => online && call('login', cfg.api, '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: cfg.anon_key }, body: { email: pick(players).email, password: cfg.password } }), 1_000),
];

const at = (list, q) => (list.length ? Math.round(list[Math.min(list.length - 1, Math.floor(list.length * q))]) : '');
writeFileSync(`${cfg.results}/requests.csv`, 'time,online,kind,count,failed,refused,median_ms,p95_ms,max_ms\n');
function report() {
  const time = new Date().toISOString().slice(0, 19) + 'Z';
  let count = 0, failed = 0, lines = '';
  for (const [kind, s] of Object.entries(window)) {
    s.ms.sort((a, b) => a - b);
    lines += `${time},${online},${kind},${s.count},${s.failed},${s.refused},${at(s.ms, 0.5)},${at(s.ms, 0.95)},${at(s.ms, 1)}\n`;
    count += s.count; failed += s.failed;
  }
  window = {};
  if (lines) appendFileSync(`${cfg.results}/requests.csv`, lines);
  recent.push([count, failed]);
  if (recent.length > 60_000 / TICK) recent.shift();
  const sum = i => recent.reduce((n, r) => n + r[i], 0);
  const state = { time: Date.now(), online, full_minute: recent.length >= 60_000 / TICK, requests: sum(0), failed: sum(1), filled, waiting, totals, reasons };
  writeFileSync(`${cfg.results}/state.json.new`, JSON.stringify(state, (k, v) => (k === 'ms' ? undefined : v), 1));
  renameSync(`${cfg.results}/state.json.new`, `${cfg.results}/state.json`);
}

function finish() {
  extras.forEach(clearInterval);
  clearInterval(clock); clearInterval(reporter);
  setTimeout(() => { report(); process.exit(0); }, Math.min(TIMEOUT, 3000));
}
const clock = setInterval(follow, 250);
const reporter = setInterval(report, TICK);
process.on('SIGTERM', () => { report(); process.exit(0); });
