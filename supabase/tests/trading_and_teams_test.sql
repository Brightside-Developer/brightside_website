-- Tests for the 20261224 trading and teams migrations.
-- Run ONLY on a throwaway local database named trading_test: it creates its own auth schema and tables.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = warning;
DO $$ BEGIN
  IF current_database() <> 'trading_test' THEN RAISE EXCEPTION 'Refusing to run: database must be named trading_test'; END IF;
END $$;

-- Minimal stand-in for Supabase, including its default grants.
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT, email_confirmed_at TIMESTAMPTZ);
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::UUID $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE TABLE stocks (symbol TEXT PRIMARY KEY, name TEXT, price NUMERIC, open_price NUMERIC, close_price NUMERIC, avg_daily_chg NUMERIC, "updatedAt" TIMESTAMPTZ DEFAULT now());
CREATE TABLE stock_history (symbol TEXT PRIMARY KEY, prices JSONB NOT NULL DEFAULT '[]', "updatedAt" TIMESTAMPTZ DEFAULT now());
CREATE TABLE profiles (id UUID PRIMARY KEY, full_name TEXT, photo_url TEXT);
CREATE TABLE admin_users (user_id UUID PRIMARY KEY);
CREATE TABLE banned_users (user_id UUID PRIMARY KEY);
CREATE TABLE game_state (uid UUID PRIMARY KEY REFERENCES auth.users(id), cash NUMERIC NOT NULL DEFAULT 100000,
  holdings JSONB NOT NULL DEFAULT '{}', total_value NUMERIC NOT NULL DEFAULT 100000, updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE competitions (id UUID PRIMARY KEY, name TEXT, description TEXT, start_date DATE NOT NULL, end_date DATE NOT NULL,
  starting_cash NUMERIC NOT NULL DEFAULT 100000, status TEXT NOT NULL DEFAULT 'upcoming', visibility TEXT DEFAULT 'public', join_code TEXT,
  admin_user_id UUID, prize_info TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE competition_portfolios (uid UUID NOT NULL REFERENCES auth.users(id), competition_id UUID NOT NULL REFERENCES competitions(id),
  cash NUMERIC NOT NULL DEFAULT 100000, holdings JSONB NOT NULL DEFAULT '{}', total_value NUMERIC NOT NULL DEFAULT 100000, PRIMARY KEY (uid, competition_id));
ALTER TABLE game_state ENABLE ROW LEVEL SECURITY; ALTER TABLE competition_portfolios ENABLE ROW LEVEL SECURITY; ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON admin_users FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users manage own game state" ON game_state FOR ALL USING (auth.uid() = uid);
CREATE POLICY "Anyone reads competition portfolios" ON competition_portfolios FOR SELECT USING (true);
CREATE FUNCTION get_main_leaderboard() RETURNS INT LANGUAGE sql AS 'SELECT 1';
CREATE FUNCTION get_competition_leaderboard(UUID) RETURNS INT LANGUAGE sql AS 'SELECT 1';

\ir ../migrations/20261224_01_price_updater.sql
\ir ../migrations/20261224_02_trading_and_teams.sql
\ir ../migrations/20261224_02_trading_and_teams.sql

-- 1 Ana and 2 Ben share a team, 3 is banned, 4 is an admin, 5 Cy is alone, 6 has not confirmed their email, 7 has no team.
INSERT INTO auth.users SELECT ('00000000-0000-0000-0000-00000000000' || n)::UUID, 'u' || n || '@x.org', CASE WHEN n <> 6 THEN now() END FROM generate_series(1, 7) n;
INSERT INTO profiles SELECT id, 'Real Name' FROM auth.users;
INSERT INTO banned_users VALUES ('00000000-0000-0000-0000-000000000003');
INSERT INTO admin_users VALUES ('00000000-0000-0000-0000-000000000004');
INSERT INTO stocks (symbol, name, price, open_price, last_traded_at, is_active, market_cap) VALUES
  ('AAPL', 'Apple', 100, 98, now(), true, 3e12), ('KO', 'Coke', 50, 50, now(), true, 3e11), ('DEAD', 'Dead', 0, 0, NULL, true, NULL),
  ('SPY', 'Old ETF', 700, 700, now() - INTERVAL '200 days', false, NULL), ('THIN', 'Quiet', 10, 9, now() - INTERVAL '3 days', true, 3e7), ('SPLT', 'Splits', 2, 2, now(), true, 5e7);
INSERT INTO competitions (id, name, start_date, end_date, starting_cash, status, join_code)
  SELECT ('10000000-0000-0000-0000-00000000000' || n)::UUID, 'c' || n, t + a, t + b, 100000, s, 'SECRET'
  FROM (SELECT (now() AT TIME ZONE 'America/New_York')::DATE AS t) d, (VALUES (1, -1, 9, 'open'), (2, 5, 9, 'open'), (3, -9, -5, 'open'), (4, -9, 9, 'ended')) v(n, a, b, s);

CREATE FUNCTION t_ok(label TEXT, ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; END $$;
CREATE FUNCTION t_err(label TEXT, stmt TEXT, want TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE m TEXT;
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  IF m IS NULL OR m NOT LIKE want THEN RAISE EXCEPTION 'FAIL: % (got: %)', label, coalesce(m, 'no error'); END IF;
END $$;
CREATE FUNCTION tr(t TEXT, s TEXT, n INTEGER, c INTEGER DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS
  $$ SELECT public.place_trade(t, s, n, gen_random_uuid(), ('10000000-0000-0000-0000-00000000000' || c)::UUID) $$;
-- as(n): act as user n. market(x): pretend it is a given time of the trading day.
CREATE FUNCTION as_user(n INTEGER) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('test.uid', coalesce('00000000-0000-0000-0000-00000000000' || n, ''), false) $$;
CREATE FUNCTION market(x TEXT) RETURNS VOID LANGUAGE sql SECURITY DEFINER AS $$
  INSERT INTO price_feed_status (id, session_open, session_close, prev_open, last_success_at)
  SELECT 1, now() + o, now() + c, now() + o - INTERVAL '1 day', now() + s FROM (VALUES
    ('open', INTERVAL '-1 hour', INTERVAL '5 hours', INTERVAL '-1 minute'), ('stale', '-1 hour', '5 hours', '-20 minutes'),
    ('opening', '-1 minute', '6 hours', '-17 hours'), ('night', '10 hours', '16 hours', '-1 hour'), ('evening', '-7 hours', '-5 minutes', '-5 minutes')) v(n, o, c, s) WHERE n = x
  ON CONFLICT (id) DO UPDATE SET session_open = excluded.session_open, session_close = excluded.session_close, prev_open = excluded.prev_open, last_success_at = excluded.last_success_at $$;
CREATE FUNCTION fill() RETURNS INTEGER LANGUAGE sql SECURITY DEFINER AS $$ SELECT fill_pending_orders(session_open, session_close) FROM price_feed_status $$;

-- ── Market hours ──
SELECT market('open');    SELECT t_ok('open', state = 'open') FROM market_status();
SELECT market('stale');   SELECT t_ok('stale', state = 'stale') FROM market_status();
SELECT market('opening'); SELECT t_ok('opening', state = 'opening') FROM market_status();
SELECT market('night');   SELECT t_ok('night', state = 'closed' AND trade_day IS NOT NULL) FROM market_status();
SELECT market('evening'); SELECT t_ok('evening', state = 'closed' AND trade_day IS NULL) FROM market_status();

SET ROLE authenticated;
-- ── Trade math and buying power (main game) ──
SELECT market('open'), as_user(1);
SELECT t_ok('buy', r->>'status' = 'filled' AND r->>'cash' = '99000' AND r->'holdings'->'AAPL' = '{"shares":10,"avgCost":100}' AND (r->>'total_value')::NUMERIC = 100000) FROM tr('BUY', 'AAPL', 10) r;
SELECT t_err('buy too much', $$SELECT tr('BUY','AAPL',991)$$, 'Not enough buying power. This order needs $99,100.00 and you can use $99,000.00.');
SELECT t_ok('buy exactly the limit', (r->>'cash')::NUMERIC = 0) FROM tr('BUY', 'AAPL', 990) r;
SELECT t_err('fully invested: no short', $$SELECT tr('SHORT','KO',1)$$, 'Not enough buying power%');
SELECT t_err('sell too many', $$SELECT tr('SELL','AAPL',1001)$$, 'Insufficient shares%');
SELECT t_ok('sell', (r->>'cash')::NUMERIC = 40000) FROM tr('SELL', 'AAPL', 400) r;
SELECT t_err('short past the limit', $$SELECT tr('SHORT','KO',801)$$, 'Not enough buying power%');
SELECT t_ok('own 60k and short 40k', (r->>'cash')::NUMERIC = 80000 AND (r->>'total_value')::NUMERIC = 100000) FROM tr('SHORT', 'KO', 800) r;
SELECT t_err('short-sale money cannot be spent', $$SELECT tr('BUY','KO',1)$$, 'Not enough buying power%');
SELECT t_err('cover too many', $$SELECT tr('COVER','KO',801)$$, 'No short position%');
SELECT t_ok('cover part', r->'holdings'->'SHORT:KO' = '{"shares":300,"avgShortPrice":50}') FROM tr('COVER', 'KO', 500) r;
SELECT t_ok('cover and sell the rest', (r->>'cash')::NUMERIC = 40000) FROM tr('COVER', 'KO', 300) r;
SELECT t_ok('all sold', r->'holdings' = '{}' AND (r->>'cash')::NUMERIC = 100000) FROM tr('SELL', 'AAPL', 600) r;
SELECT t_err('zero shares', $$SELECT tr('BUY','AAPL',0)$$, 'Enter a valid%');
SELECT t_err('null shares', $$SELECT tr('BUY','AAPL',NULL)$$, 'Enter a valid%');
SELECT t_err('null type', $$SELECT tr(NULL,'AAPL',1)$$, 'Unknown trade%');
SELECT t_err('no price', $$SELECT tr('BUY','DEAD',1)$$, 'Market data%');
SELECT t_err('unknown symbol', $$SELECT tr('BUY','NOPE',1)$$, 'Market data%');
SELECT t_err('inactive: no buy', $$SELECT tr('BUY','SPY',1)$$, 'SPY is not available%');
SELECT t_err('inactive: no short', $$SELECT tr('SHORT','SPY',1)$$, 'SPY is not available%');
SELECT place_trade('BUY', 'KO', 1, '20000000-0000-0000-0000-000000000001');
SELECT t_ok('repeat does not trade twice', (r->'holdings'->'KO'->>'shares')::INT = 1) FROM place_trade('BUY', 'KO', 1, '20000000-0000-0000-0000-000000000001') r;
SELECT t_err('request id reused', $$SELECT place_trade('BUY','KO',2,'20000000-0000-0000-0000-000000000001')$$, '%already used%');
SELECT market('stale'); SELECT t_err('paused while stale', $$SELECT tr('BUY','KO',1)$$, 'Prices are delayed%');
SELECT reset_portfolio(), reset_portfolio(); SELECT t_ok('main game resets freely', cash = 100000 AND holdings = '{}') FROM game_state;

-- ── Teams ──
SELECT t_err('not admin', $$SELECT * FROM admin_import_teams('10000000-0000-0000-0000-000000000001', '[]')$$, 'Admins only%');
SELECT as_user(4);
SELECT t_ok('import', array_agg(ok ORDER BY n) = '{t,t,f,f,f,f,f,t}' AND array_agg(message ORDER BY n) = ARRAY['Added','Added','That team name is taken.','Someone on this team is already on a team.',
    'A team needs 1 or 2 people.','Check the team name (1-40 characters) and the emails.','A name or email is missing.','Added'])
  FROM admin_import_teams('10000000-0000-0000-0000-000000000001', '[
    {"team":"Bulls","members":[{"name":"Ana","email":" U1@x.org "},{"name":"Ben","email":"u2@x.org"}]}, {"team":"Solo","members":[{"name":"Cy","email":"u5@x.org"}]},
    {"team":" bulls ","members":[{"name":"Z","email":"z@x.org"}]}, {"team":"Dup","members":[{"name":"Ana","email":"u1@x.org"}]},
    {"team":"Trio","members":[{"name":"a","email":"a@x"},{"name":"b","email":"b@x"},{"name":"c","email":"c@x"}]},
    {"team":"","members":[{"name":"a","email":"a@x.org"}]}, {"team":"NoName","members":[{"email":"q@x.org"}]}, {"team":"Later","members":[{"name":"F","email":"u6@x.org"},{"name":"G","email":"new@x.org"}]}]') WITH ORDINALITY AS i(team, ok, message, n);
SELECT admin_import_teams(('10000000-0000-0000-0000-00000000000' || n)::UUID, '[{"team":"T","members":[{"name":"Ana","email":"u1@x.org"}]}]') FROM generate_series(2, 4) n;
SELECT t_ok('roster', count(*) = 3 AND sum(jsonb_array_length(members)) = 5) FROM admin_list_teams('10000000-0000-0000-0000-000000000001');
SELECT as_user(6); SELECT t_ok('unconfirmed email is not linked', my_team('10000000-0000-0000-0000-000000000001') IS NULL);
RESET ROLE; UPDATE auth.users SET email_confirmed_at = now() WHERE email = 'u6@x.org'; SET ROLE authenticated;
SELECT t_ok('linked once confirmed', r->>'name' = 'Later' AND r->'members' = '[{"me":true,"name":"F","joined":true},{"me":false,"name":"G","joined":false}]') FROM my_team('10000000-0000-0000-0000-000000000001') r;
SELECT as_user(7); SELECT t_ok('no team', my_team('10000000-0000-0000-0000-000000000001') IS NULL);
SELECT market('open'); SELECT t_err('no team, no trade', $$SELECT tr('BUY','KO',1,1)$$, 'You are not on a team%');
SELECT as_user(1); SELECT tr('BUY', 'AAPL', 100, 1);
SELECT as_user(2); SELECT t_ok('teammates share one portfolio', (r->'holdings'->'AAPL'->>'shares')::INT = 150 AND (r->>'cash')::NUMERIC = 85000) FROM tr('BUY', 'AAPL', 50, 1) r;
SELECT t_ok('teammate sees both trades and who made them', count(*) = 2 AND count(DISTINCT actor_uid) = 2) FROM portfolio_log WHERE team_id IS NOT NULL;
SELECT as_user(1); SELECT t_err('before start', $$SELECT tr('BUY','KO',1,2)$$, 'Trading opens%');
SELECT t_err('after end', $$SELECT tr('BUY','KO',1,3)$$, '%has ended%'); SELECT t_err('ended by admin', $$SELECT tr('BUY','KO',1,4)$$, '%has ended%');
SELECT as_user(5); SELECT t_ok('other team sees none of it', count(*) = 0) FROM portfolio_log WHERE team_id IS NOT NULL;
SELECT t_err('teams table is private', 'SELECT * FROM competition_teams', 'permission denied%'); SELECT t_err('emails are private', 'SELECT * FROM team_members', 'permission denied%');
SELECT tr('SHORT', 'KO', 1000, 1);

-- ── No resets, and the minimums, in competitions ──
SELECT as_user(2); SELECT t_err('a team cannot be reset', $$SELECT reset_portfolio('10000000-0000-0000-0000-000000000001')$$, '%does not exist');
SELECT ensure_game_state(); SELECT reset_portfolio(); SELECT t_ok('resetting the main game leaves the team alone', (r->'holdings'->'AAPL'->>'shares')::INT = 150) FROM my_team('10000000-0000-0000-0000-000000000001') r;
RESET ROLE; UPDATE stocks SET price = 1.99 WHERE symbol = 'SPLT'; UPDATE stocks SET market_cap = 29999999 WHERE symbol = 'THIN'; UPDATE stocks SET market_cap = NULL WHERE symbol = 'KO'; SET ROLE authenticated;
SELECT t_err('under $2', $$SELECT tr('BUY','SPLT',1,1)$$, 'SPLT is under $2.00%'); SELECT t_err('or short', $$SELECT tr('SHORT','SPLT',1,1)$$, 'SPLT is under $2.00%');
SELECT t_err('under $30 million', $$SELECT tr('BUY','THIN',1,1)$$, 'THIN is too small%at least $30 million%'); SELECT t_err('unknown size', $$SELECT tr('BUY','KO',1,1)$$, 'KO is too small%');
SELECT market('night'); SELECT t_err('also for waiting orders', $$SELECT tr('BUY','SPLT',1,1)$$, 'SPLT is under%'); SELECT market('open');
SELECT t_ok('main game has no minimums', tr('BUY','SPLT',1)->>'status' = 'filled' AND tr('BUY','THIN',1)->>'status' = 'filled'); SELECT reset_portfolio();
RESET ROLE; UPDATE stocks SET price = 1 WHERE symbol = 'AAPL'; SET ROLE authenticated;
SELECT t_ok('closing is always allowed', tr('SELL','AAPL',1,1)->>'status' = 'filled');
RESET ROLE; UPDATE stocks SET price = 100, market_cap = 3e12 WHERE symbol = 'AAPL'; UPDATE stocks SET price = 2, market_cap = 3e7 WHERE symbol IN ('SPLT', 'THIN'); UPDATE stocks SET price = 10 WHERE symbol = 'THIN'; UPDATE stocks SET market_cap = 3e11 WHERE symbol = 'KO';
-- Bulls start the next part with 100 AAPL bought at $100.
DELETE FROM portfolio_log WHERE team_id = (SELECT id FROM competition_teams WHERE name = 'Bulls'); UPDATE competition_teams SET cash = 100000, holdings = '{}', total_value = 100000, closed_trades = 0, winning_trades = 0 WHERE name = 'Bulls'; SET ROLE authenticated;
SELECT tr('BUY', 'AAPL', 100, 1); SELECT as_user(1);

-- ── Orders while closed ──
SELECT market('night');
SELECT t_ok('waits, portfolio unchanged', r->>'status' = 'pending' AND (r->>'cash')::NUMERIC = 90000) FROM tr('BUY', 'AAPL', 10, 1) r;
SELECT place_trade('BUY', 'KO', 5, '20000000-0000-0000-0000-000000000002'); SELECT place_trade('BUY', 'KO', 5, '20000000-0000-0000-0000-000000000002');
SELECT t_ok('repeat makes one order', count(*) = 1) FROM pending_orders WHERE symbol = 'KO';
SELECT tr('BUY', 'AAPL', 100000, 1), tr('BUY', 'THIN', 5, 1), tr('SELL', 'AAPL', 5, 1), tr('BUY', 'KO', 7, 1);
SELECT as_user(5); SELECT t_ok('other team cannot see orders', count(*) = 0) FROM pending_orders; SELECT t_err('or cancel them', 'SELECT cancel_order(1)', 'Order not found%');
SELECT as_user(2); SELECT cancel_order(id) FROM pending_orders WHERE symbol = 'KO' AND shares = 7; SELECT t_ok('teammate can cancel', status = 'cancelled') FROM pending_orders WHERE symbol = 'KO' AND shares = 7;
RESET ROLE;
-- Next morning: the orders are now from before the open.
UPDATE pending_orders SET created_at = now() - INTERVAL '10 hours'; SELECT market('open'); UPDATE stocks SET price = 120, open_price = 110, last_traded_at = now() WHERE symbol = 'AAPL';
SET ROLE authenticated; SELECT as_user(1);
SELECT t_err('too late to cancel', $$SELECT cancel_order(id) FROM pending_orders WHERE symbol = 'THIN'$$, 'The market has opened%');
SELECT t_ok('fills all but the untraded one', fill() = 4), t_ok('then nothing left', fill() = 0);
SELECT t_ok('filled at the opening price', price = 110 AND total = 1100) FROM portfolio_log WHERE type = 'BUY' AND symbol = 'AAPL' AND shares = 10 AND team_id IS NOT NULL;
SELECT t_ok('unaffordable is rejected with a reason', status = 'rejected' AND reason LIKE 'Not enough buying power%') FROM pending_orders WHERE shares = 100000;
RESET ROLE; UPDATE stocks SET last_traded_at = now(), open_price = 9.5 WHERE symbol = 'THIN'; SET ROLE authenticated;
SELECT t_ok('late first trade fills', fill() = 1), t_ok('at that first price', price = 9.5) FROM portfolio_log WHERE symbol = 'THIN';
SELECT market('opening');
SELECT tr('BUY', 'KO', 3, 1); RESET ROLE; UPDATE stocks SET price = 60, open_price = 40, last_traded_at = now() WHERE symbol = 'KO'; SET ROLE authenticated;
SELECT fill(); SELECT t_ok('ordered after the open: current price, not the earlier opening one', price = 60) FROM portfolio_log WHERE symbol = 'KO' AND shares = 3;
SELECT market('night'), tr('BUY', 'KO', 2, 1);
RESET ROLE; UPDATE pending_orders SET created_at = now() - INTERVAL '1 day' WHERE status = 'pending'; SELECT cancel_unfilled_orders(now() - INTERVAL '1 hour');
SELECT t_ok('no trade all day: cancelled', status = 'cancelled' AND reason LIKE '%did not trade%') FROM pending_orders WHERE symbol = 'KO' AND shares = 2;

-- ── Splits ──
SET ROLE authenticated; SELECT market('open'), as_user(5), admin.x FROM (SELECT 1) admin(x); SELECT tr('BUY', 'SPLT', 155, 1), tr('BUY', 'SPLT', 7);
RESET ROLE;
-- Reverse split: paused on the 24th at the old price, recalculated once the trade day is the 28th.
INSERT INTO pending_orders (team_id, placed_by, type, symbol, shares, request_id) SELECT id, '00000000-0000-0000-0000-000000000005', 'BUY', 'SPLT', 1, gen_random_uuid() FROM competition_teams WHERE name = 'Solo';
INSERT INTO competition_teams (competition_id, name, cash, holdings, total_value, starting_cash) VALUES ('10000000-0000-0000-0000-000000000003', 'Finished', 0, '{"SPLT":{"shares":100,"avgCost":2}}', 200, 200);
SELECT t_ok('date reached but price has not moved', apply_split('SPLT', '2026-12-24', 1, 10, 2.1, 2, '2026-12-24') = 'waiting');
CREATE TEMP TABLE before AS SELECT cash, holdings, total_value FROM competition_teams WHERE name = 'Solo';
SELECT t_ok('paused when the price moves', apply_split('SPLT', '2026-12-24', 1, 10, 21, 20, '2026-12-24') = 'halted'), t_ok('still paused that day', apply_split('SPLT', '2026-12-24', 1, 10, 22, 20, '2026-12-24') = 'halted');
SELECT t_ok('corrected date is the same split', apply_split('SPLT', '2026-12-25', 1, 10, 22, 20, '2026-12-28') = 'halted'), t_ok('one paused split', count(*) = 1) FROM pending_splits();
SELECT refresh_portfolios(); SELECT t_ok('old price, shares and value kept', (SELECT price FROM stocks WHERE symbol = 'SPLT') = 2 AND (t.cash, t.holdings, t.total_value) = (b.cash, b.holdings, b.total_value)) FROM competition_teams t, before b WHERE t.name = 'Solo';
SELECT t_ok('waiting order cancelled', status = 'cancelled' AND reason LIKE '%split%') FROM pending_orders WHERE symbol = 'SPLT';
SET ROLE authenticated; SELECT t_err('no buying while paused', $$SELECT tr('BUY','SPLT',1,1)$$, '%reverse split%paused%'); SELECT t_err('or selling', $$SELECT tr('SELL','SPLT',1,1)$$, '%reverse split%paused%');
SELECT market('night'); SELECT t_err('or ordering overnight', $$SELECT tr('SELL','SPLT',1,1)$$, '%reverse split%paused%'); SELECT market('open'); RESET ROLE;
SELECT t_ok('recalculated after that day', apply_split('SPLT', '2026-12-24', 1, 10, 21, 20, '2026-12-28') = 'applied'), t_ok('only once', apply_split('SPLT', '2026-12-24', 1, 10, 21, 20, '2026-12-28') = 'already'), t_ok('corrected date does not split again', apply_split('SPLT', '2026-12-25', 1, 10, 21, 20, '2026-12-28') = 'waiting');
SELECT t_ok('nothing paused any more', count(*) = 0) FROM pending_splits();
SELECT t_ok('finished competition unchanged', total_value = 200 AND holdings->'SPLT'->>'shares' = '100') FROM competition_teams WHERE name = 'Finished'; DELETE FROM competition_teams WHERE name = 'Finished';
SELECT t_ok('team: 15 shares and cash for the half', holdings->'SPLT' = '{"shares":15,"avgCost":20}' AND total_value = cash + 15 * 21 - (SELECT shorts FROM _positions(holdings))) FROM competition_teams WHERE name = 'Solo';
SELECT t_ok('main game: under one share becomes cash', NOT holdings ? 'SPLT' AND cash = 100000 - 14 + 14.70) FROM game_state WHERE uid = '00000000-0000-0000-0000-000000000005';
SELECT t_ok('logged', note LIKE '1-for-10 split: 155 shares became 15, 10.50%') FROM portfolio_log WHERE type = 'SPLIT' AND team_id IS NOT NULL;
SET ROLE authenticated; SELECT t_ok('trading works again', tr('BUY','SPLT',1,1)->>'status' = 'filled'), tr('SELL','SPLT',1,1); RESET ROLE;
UPDATE stocks SET price = 100 WHERE symbol = 'SPLT'; UPDATE game_state SET holdings = '{"SHORT:SPLT":{"shares":10,"avgShortPrice":100}}', cash = 101000 WHERE uid = '00000000-0000-0000-0000-000000000005';
SELECT apply_split('SPLT', '2027-01-05', 2, 1, 50, 50, '2027-01-05'); SELECT t_ok('short in a 2-for-1', holdings = '{"SHORT:SPLT":{"shares":20,"avgShortPrice":50}}' AND total_value = 100000) FROM game_state WHERE uid = '00000000-0000-0000-0000-000000000005';
UPDATE stocks SET price = 100 WHERE symbol = 'SPLT';
SELECT t_ok('small split on an ordinary day waits', apply_split('SPLT', '2027-02-01', 21, 20, 95, 100, '2027-02-01') = 'waiting'), t_ok('and applies on the adjusted close', apply_split('SPLT', '2027-02-01', 21, 20, 97, 95.24, '2027-02-01') = 'applied');

-- ── Automatic closing (Solo is short 1000 KO from $50) ──
UPDATE stocks SET price = 99 WHERE symbol = 'KO'; SELECT refresh_portfolios();
SELECT t_ok('all shorts closed, longs kept', NOT holdings ? 'SHORT:KO' AND holdings ? 'SPLT' AND cash > 0 AND total_value = round(cash + 31 * 97, 2)) FROM competition_teams WHERE name = 'Solo';
SELECT t_ok('logged as automatic', actor_uid IS NULL AND note LIKE 'Closed automatically%') FROM portfolio_log WHERE type = 'COVER' AND symbol = 'KO' AND team_id IS NOT NULL;
UPDATE game_state SET cash = 200000, holdings = '{"SHORT:KO":{"shares":1000,"avgShortPrice":99},"AAPL":{"shares":10,"avgCost":100}}' WHERE uid = '00000000-0000-0000-0000-000000000001';
SELECT refresh_portfolios(); SELECT t_ok('within the limit: untouched', holdings ? 'SHORT:KO' AND total_value = 102200) FROM game_state WHERE uid = '00000000-0000-0000-0000-000000000001';
UPDATE stocks SET price = 900 WHERE symbol = 'KO'; SELECT refresh_portfolios();
SELECT t_ok('never below zero', cash = 0 AND holdings = '{}' AND total_value = 0) FROM game_state WHERE uid = '00000000-0000-0000-0000-000000000001';

-- ── Ranking: value, then win rate, then wins ──
INSERT INTO competition_teams (competition_id, name, cash, total_value, starting_cash, closed_trades, winning_trades)
  SELECT '10000000-0000-0000-0000-000000000003', n, v * 10000, v * 10000, 100000, c, w FROM (VALUES ('rich', 200, 9, 0), ('9 of 10', 100, 10, 9), ('8 of 10', 100, 10, 8), ('4 of 5', 100, 5, 4), ('also 4 of 5', 100, 5, 4), ('no trades', 100, 0, 0)) x(n, v, c, w);
SELECT t_ok('tie-breaks', string_agg(rank || ' ' || display_name, ', ' ORDER BY rank, display_name) = '1 rich, 2 9 of 10, 3 8 of 10, 4 4 of 5, 4 also 4 of 5, 6 no trades') FROM get_team_leaderboard('10000000-0000-0000-0000-000000000003') WHERE display_name <> 'T';
DELETE FROM competition_teams WHERE name IN ('rich', '9 of 10', '8 of 10', '4 of 5', 'also 4 of 5', 'no trades');
SELECT t_ok('wins counted: the forced cover lost', closed_trades = (SELECT count(*) FROM portfolio_log l WHERE l.team_id = t.id AND type IN ('SELL', 'COVER')) AND winning_trades = (SELECT count(*) FROM portfolio_log l WHERE l.team_id = t.id AND realized > 0)) FROM competition_teams t WHERE name IN ('Solo', 'Bulls');

-- ── Leaderboards and admin ──
SET ROLE anon; SELECT as_user(NULL);
SELECT t_ok('public sees name, value, rank only', array_agg(DISTINCT k ORDER BY k) = '{display_name,is_mine,rank,return_pct,total_value}') FROM get_team_leaderboard('10000000-0000-0000-0000-000000000001') l, jsonb_object_keys(to_jsonb(l)) k;
SELECT t_ok('practice board hides names', bool_and(display_name LIKE 'Player ______')) FROM get_practice_leaderboard();
SELECT t_err('anon cannot trade', $$SELECT tr('BUY','KO',1)$$, 'permission denied%');
SET ROLE authenticated; SELECT as_user(2); SELECT t_ok('own team is marked', count(*) FILTER (WHERE is_mine) = 1 AND count(*) = 3) FROM get_team_leaderboard('10000000-0000-0000-0000-000000000001');
SELECT t_err('player cannot see stale list', 'SELECT * FROM admin_stale_stocks()', 'Admins only%'); SELECT t_err('or players', 'SELECT * FROM admin_list_players()', 'Admins only%');
SELECT t_err('or delete one', 'SELECT admin_delete_team(gen_random_uuid())', 'Admins only%');
SELECT t_err('or fill orders', 'SELECT fill_pending_orders(now(), now())', 'permission denied%'); SELECT t_err('or split stocks', $$SELECT apply_split('KO','2027-01-01',9,1,1,1,'2027-01-01')$$, 'permission denied%');
SELECT t_err('or trade directly', $$SELECT _apply_trade(auth.uid(),NULL,'BUY','KO',1,0.01,NULL,NULL)$$, 'permission denied%');
SELECT as_user(3); SELECT t_err('banned', $$SELECT tr('BUY','KO',1)$$, 'Your account%'); SELECT as_user(NULL); SELECT t_err('signed out', $$SELECT tr('BUY','KO',1)$$, 'Please log in%');
RESET ROLE; UPDATE stocks SET last_traded_at = now() - INTERVAL '3 days' WHERE symbol IN ('AAPL', 'THIN'); SET ROLE authenticated; SELECT as_user(4);
SELECT t_ok('stale list, owned first, inactive left out', array_agg(symbol ORDER BY n) = '{AAPL,THIN,DEAD}') FROM admin_stale_stocks() WITH ORDINALITY s(symbol, name, price, t, has, owners, orders, n);
SELECT t_err('traded team is kept', $$SELECT admin_delete_team(id) FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name = 'Bulls'$$, 'This team has already traded%');
SELECT admin_delete_team(id) FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name = 'Later';
SELECT admin_reset_portfolio('00000000-0000-0000-0000-000000000001'); SELECT t_ok('admin player list has names', bool_and(display_name = 'Real Name')) FROM admin_list_players();

-- ── Lock ──
SELECT as_user(1); UPDATE game_state SET cash = 5000000 WHERE uid = auth.uid(); SELECT t_ok('before the lock a browser can still cheat', cash = 5000000) FROM game_state WHERE uid = auth.uid();
RESET ROLE; INSERT INTO competition_portfolios (uid, competition_id) SELECT id, '10000000-0000-0000-0000-000000000003' FROM auth.users;
CREATE PUBLICATION supabase_realtime FOR TABLE stocks, game_state;
\ir ../migrations/20261224_03_lock_browser_access.sql
SELECT t_ok('nothing broadcast', count(*) = 0) FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
SET ROLE authenticated;
SELECT t_err('locked: update', 'UPDATE game_state SET cash = 9', 'permission denied%'); SELECT t_err('locked: delete', 'DELETE FROM game_state', 'permission denied%');
SELECT t_err('locked: old competitions', 'UPDATE competition_portfolios SET cash = 9', 'permission denied%'); SELECT t_err('locked: log', 'DELETE FROM portfolio_log', 'permission denied%');
SELECT t_err('locked: orders', $$UPDATE pending_orders SET status = 'pending'$$, 'permission denied%'); SELECT t_err('join codes hidden', 'SELECT join_code FROM competitions', 'permission denied%');
SELECT t_ok('own rows only', (SELECT count(*) FROM game_state) = 1 AND (SELECT count(*) FROM competition_portfolios) = 1), t_ok('competitions readable', count(*) = 4) FROM (SELECT id, name FROM competitions) c;
RESET ROLE; UPDATE stocks SET last_traded_at = now(); SET ROLE authenticated; SELECT t_ok('trading works after the lock', r->>'status' = 'filled') FROM tr('BUY', 'AAPL', 2, 1) r;
SET ROLE anon; SELECT t_err('anon reads no portfolios', 'SELECT * FROM competition_portfolios', 'permission denied%');
RESET ROLE;
\echo ALL TRADING AND TEAM TESTS PASSED
