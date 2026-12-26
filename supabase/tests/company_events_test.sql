-- Tests for 20261225_01_company_events_and_checks.sql. Runs after trading_and_teams_test.sql, on the same throwaway database.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = warning;
DO $$ BEGIN
  IF current_database() <> 'trading_test' THEN RAISE EXCEPTION 'Refusing to run: database must be named trading_test'; END IF;
END $$;
\ir ../migrations/20261225_01_company_events_and_checks.sql
\ir ../migrations/20261225_01_company_events_and_checks.sql

RESET ROLE; SELECT set_config('test.uid', '', false);
DELETE FROM pending_orders; DELETE FROM portfolio_log; DELETE FROM competition_teams; DELETE FROM stocks; DELETE FROM stock_splits; DELETE FROM game_state;
INSERT INTO stocks (symbol, name, price, open_price, last_traded_at, is_active, is_tradable, market_cap) SELECT s, s || ' Inc', p, p, now(), true, true, 1e9
  FROM (VALUES ('AAA', 100), ('BBB', 50), ('CCC', 20), ('DDD', 10), ('NEWCO', 40)) v(s, p);
SELECT as_user(4); SELECT t_ok('teams added', bool_and(ok)) FROM admin_import_teams('10000000-0000-0000-0000-000000000001', '[{"team":"Bulls","members":[{"name":"Ana","email":"u1@x.org"},{"name":"Ben","email":"u2@x.org"}]},{"team":"Solo","members":[{"name":"Cy","email":"u5@x.org"}]}]');
CREATE FUNCTION team(n TEXT) RETURNS competition_teams LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT * FROM competition_teams WHERE name = n $$;
CREATE FUNCTION has(n TEXT, k TEXT) RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT _shares(holdings, k) FROM competition_teams WHERE name = n $$;
-- Rebuilding any team from its log must change nothing.
CREATE FUNCTION same_after_replay(label TEXT) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE t RECORD; n competition_teams%ROWTYPE; h1 TEXT; h2 TEXT;
BEGIN
  FOR t IN SELECT * FROM competition_teams LOOP
    SELECT md5(string_agg(l::TEXT, '' ORDER BY id)) INTO h1 FROM portfolio_log l WHERE team_id = t.id;
    PERFORM _replay(t.id);
    SELECT md5(string_agg(l::TEXT, '' ORDER BY id)) INTO h2 FROM portfolio_log l WHERE team_id = t.id;
    SELECT * INTO n FROM competition_teams WHERE id = t.id;
    IF (n.cash, n.holdings, n.closed_trades, n.winning_trades) IS DISTINCT FROM (t.cash, t.holdings, t.closed_trades, t.winning_trades) OR h1 IS DISTINCT FROM h2 THEN
      RAISE EXCEPTION 'FAIL: replay differs (%) for %: % % / % %', label, t.name, t.cash, t.holdings, n.cash, n.holdings; END IF;
  END LOOP;
END $$;
CREATE FUNCTION check_prices(p JSONB) RETURNS RECORD LANGUAGE sql SECURITY DEFINER AS $$ SELECT r FROM apply_checked_prices(p) r $$;

-- ── Dividends ──
SELECT market('open'); SET ROLE authenticated;
SELECT as_user(1); SELECT tr('BUY', 'AAA', 100, 1), tr('SHORT', 'BBB', 200, 1), tr('BUY', 'AAA', 10); SELECT as_user(5); SELECT tr('BUY', 'AAA', 50, 1);
RESET ROLE; UPDATE portfolio_log SET created_at = now() - INTERVAL '1 day', price_time = now() - INTERVAL '1 day';
SET ROLE authenticated; SELECT as_user(1); SELECT tr('BUY', 'AAA', 30, 1); SELECT as_user(5); SELECT tr('SELL', 'AAA', 50, 1); RESET ROLE;  -- both after today's open
SELECT save_company_events('[{"symbol":"AAA","type":"DIVIDEND","event_date":"2027-02-02","amount":0.5},{"symbol":"BBB","type":"DIVIDEND","event_date":"2027-02-02","amount":0.25},{"symbol":"CCC","type":"DIVIDEND","event_date":"2027-02-02","amount":9}]');
SELECT save_company_events('[{"symbol":"AAA","type":"DIVIDEND","event_date":"2027-02-03","amount":0.5}]'); SELECT t_ok('corrected date replaces the old one', count(*) = 1) FROM company_events WHERE symbol = 'AAA';
SELECT t_ok('nothing before the day', pay_dividends('2027-02-01', now() - INTERVAL '1 hour') = 0);
SELECT t_ok('short pays', pay_dividends('2027-02-02', now() - INTERVAL '1 hour') = 1); SELECT t_ok('200 x 0.25', total = -50 AND is_short) FROM portfolio_log WHERE type = 'DIVIDEND';
SELECT t_ok('looks too large: held for an admin', status = 'held') FROM company_events WHERE symbol = 'CCC';
SELECT t_ok('paid to three', pay_dividends('2027-02-03', now() - INTERVAL '1 hour') = 3), t_ok('only once', pay_dividends('2027-02-03', now() - INTERVAL '1 hour') = 0);
SELECT t_ok('held before the open: 100, not 130; and 50 although sold today', array_agg(shares ORDER BY shares) = '{10,50,100}' AND sum(total) = 80) FROM portfolio_log WHERE type = 'DIVIDEND' AND symbol = 'AAA';
SELECT t_ok('cash and value', (t).cash = 100000 - 13000 + 10000 - 50 + 50 AND (t).total_value = 100000) FROM team('Bulls') t;
SELECT save_company_events('[{"symbol":"AAA","type":"DIVIDEND","event_date":"2027-02-04","amount":0.5}]'); SELECT t_ok('date changed after paying: not paid twice', count(*) = 1) FROM company_events WHERE symbol = 'AAA';
SELECT same_after_replay('dividends');

-- ── Nightly price check ──
SET ROLE authenticated; SELECT as_user(1); SELECT tr('SELL', 'AAA', 30, 1); RESET ROLE;
SELECT t_ok('team trades only, not dividends or the main game', count(*) = 6 AND bool_and(symbol IN ('AAA', 'BBB'))) FROM trades_to_check(now() + INTERVAL '1 minute');
SELECT t_ok('paging', count(*) = 2) FROM trades_to_check(now() + INTERVAL '1 minute', (SELECT id FROM trades_to_check(now() + INTERVAL '1 minute') OFFSET 3 LIMIT 1));
CREATE TEMP TABLE b AS SELECT * FROM competition_teams;
-- Bulls really paid $101 for the first 100, $99 for the next 30, and sold 30 at $102. Solo's sale has no better price.
SELECT t_ok('three changed, none held', check_prices(jsonb_agg(jsonb_build_object('id', id, 'price', CASE WHEN type = 'BUY' AND shares = 100 THEN 101 WHEN type = 'BUY' AND shares = 30 THEN 99 WHEN type = 'SELL' AND shares = 30 THEN 102 END))) = ROW(3, 0))
  FROM portfolio_log WHERE team_id IS NOT NULL AND type <> 'DIVIDEND';
SELECT t_ok('cash moved by the differences only', (t).cash = b.cash - 100 + 30 + 60 AND (t).holdings -> 'AAA' ->> 'shares' = '100' AND (t).total_value = b.total_value - 10) FROM team('Bulls') t JOIN b ON b.name = 'Bulls';
SELECT t_ok('average cost and profit follow', round(((t).holdings -> 'AAA' ->> 'avgCost')::NUMERIC, 4) = round(13070 / 130.0, 4) AND (t).winning_trades = 1 AND (t).closed_trades = 1) FROM team('Bulls') t;
SELECT t_ok('first price kept, all checked', first_price = 100 AND checked_at IS NOT NULL) FROM portfolio_log WHERE type = 'SELL' AND shares = 30;
SELECT t_ok('nothing left to check', count(*) = 0) FROM trades_to_check(now() + INTERVAL '1 minute');
SELECT t_ok('running it again changes nothing', check_prices(jsonb_agg(jsonb_build_object('id', id, 'price', 77))) = ROW(0, 0)) FROM portfolio_log WHERE team_id IS NOT NULL;
SELECT same_after_replay('price check');

-- The trade stands when the better price is unaffordable; then only closing works.
SET ROLE authenticated; SELECT as_user(5); SELECT tr('BUY', 'CCC', (SELECT floor((r->>'cash')::NUMERIC / 20)::INTEGER FROM my_team('10000000-0000-0000-0000-000000000001') r), 1); RESET ROLE;
SELECT check_prices(jsonb_build_array(jsonb_build_object('id', max(id), 'price', 21))) FROM portfolio_log WHERE symbol = 'CCC'; SELECT t_ok('cash below zero, shares kept', (t).cash < 0 AND has('Solo', 'CCC') = 5001) FROM team('Solo') t;
SET ROLE authenticated; SELECT t_err('no new positions', $$SELECT tr('BUY','DDD',1,1)$$, 'Not enough buying power%you can use $0.00.'); SELECT t_ok('closing works', tr('SELL', 'CCC', 1000, 1)->>'status' = 'filled'); SELECT t_ok('then buying works again', tr('BUY', 'DDD', 1, 1)->>'status' = 'filled'); RESET ROLE;
-- More than 50% away: left for an admin.
SELECT t_ok('held', check_prices(jsonb_build_array(jsonb_build_object('id', max(id), 'price', 16))) = ROW(0, 1)) FROM portfolio_log WHERE symbol = 'DDD'; SELECT t_ok('price unchanged', price = 10 AND review_price = 16) FROM portfolio_log WHERE symbol = 'DDD';

-- ── Corrections ──
SET ROLE authenticated; SELECT as_user(1); SELECT t_err('players cannot', $$SELECT admin_correct_trade(1, 1, false, 'x')$$, 'Admins only%'); SELECT t_err('or see teams', $$SELECT * FROM admin_team_trades(gen_random_uuid())$$, 'Admins only%');
SELECT t_err('or run the check', $$SELECT * FROM apply_checked_prices('[]')$$, 'permission denied%'); SELECT t_err('or replay', 'SELECT _replay(gen_random_uuid())', 'permission denied%'); SELECT t_err('or read corrections', 'SELECT * FROM trade_corrections', 'permission denied%');
SELECT as_user(4); SELECT t_ok('listed for review', count(*) = 1 AND max(review_price) = 16) FROM admin_trades_to_review('10000000-0000-0000-0000-000000000001');
SELECT admin_correct_trade((SELECT id FROM admin_trades_to_review('10000000-0000-0000-0000-000000000001')), 16, false, 'Yahoo was right'); SELECT t_ok('settled', count(*) = 0) FROM admin_trades_to_review('10000000-0000-0000-0000-000000000001');
RESET ROLE; CREATE FUNCTION trade_id(n TEXT, t TEXT, s TEXT, q NUMERIC) RETURNS BIGINT LANGUAGE sql SECURITY DEFINER AS $$ SELECT id FROM portfolio_log WHERE team_id = (SELECT id FROM competition_teams WHERE name = n) AND type = t AND symbol = s AND shares = q $$; SET ROLE authenticated;
SELECT t_err('reason needed', $$SELECT admin_correct_trade(trade_id('Bulls','BUY','AAA',30), 5, false, ' ')$$, 'Enter a reason%'); SELECT t_err('zero price', $$SELECT admin_correct_trade(trade_id('Bulls','BUY','AAA',30), 0, false, 'x')$$, 'Enter a price%');
SELECT t_err('dividends cannot', $$SELECT admin_correct_trade(trade_id('Bulls','DIVIDEND','AAA',100), 1, false, 'x')$$, 'Only competition trades%');
SELECT t_err('a sale depends on it', $$SELECT admin_correct_trade(trade_id('Solo','BUY','AAA',50), NULL, true, 'test')$$, 'A later trade depends on this one: sell 50 AAA%');
CREATE TEMP TABLE c AS SELECT * FROM team('Bulls'); GRANT ALL ON c TO PUBLIC;
SELECT admin_correct_trade(trade_id('Bulls','BUY','AAA',100), NULL, true, 'cancelled by mistake');  -- 30 bought, 30 sold: still possible
SELECT t_ok('cancelled: money back, no shares, dividend taken back', (t).cash = c.cash + 10100 - 50 AND has('Bulls', 'AAA') = 0) FROM team('Bulls') t, c;
SELECT admin_correct_trade(trade_id('Bulls','BUY','AAA',100), NULL, false, 'bring it back'); SELECT t_ok('restored exactly', ((t).cash, (t).holdings) = (c.cash, c.holdings)) FROM team('Bulls') t, c;
SELECT t_ok('preview changes nothing', (x.trades, x.teams) = (3, 2)) FROM admin_correct_prices('10000000-0000-0000-0000-000000000001', 'aaa', now() - INTERVAL '10 minutes', now() + INTERVAL '1 minute', 90, 'bad feed') x;
SELECT t_ok('still the same', (t).cash = c.cash) FROM team('Bulls') t, c;
SELECT t_ok('applied', (x.trades, x.teams) = (3, 2)) FROM admin_correct_prices('10000000-0000-0000-0000-000000000001', 'aaa', now() - INTERVAL '10 minutes', now() + INTERVAL '1 minute', 90, 'bad feed', true) x;
SELECT t_ok('buy 99 to 90 and sell 102 to 90, 30 shares', (t).cash = c.cash + 270 - 360) FROM team('Bulls') t, c;
SELECT t_ok('history shows it', price = 90 AND first_price = 100 AND corrected AND reason = 'bad feed') FROM admin_team_trades((team('Bulls')).id) WHERE type = 'BUY' AND shares = 30;
RESET ROLE; SELECT t_ok('every correction is kept', count(*) = 6) FROM trade_corrections; SELECT same_after_replay('corrections');

-- ── Mergers ──
SET ROLE authenticated; SELECT as_user(4); SELECT t_err('same company', $$SELECT admin_add_merger('AAA','AAA',1,0,'2027-02-05')$$, 'The two companies%'); SELECT t_err('nothing given', $$SELECT admin_add_merger('AAA','',NULL,0,'2027-02-05')$$, 'Enter the new company%'); SELECT t_err('no ratio', $$SELECT admin_add_merger('AAA','NEWCO',NULL,1,'2027-02-05')$$, 'Enter how many%');
SELECT as_user(1); SELECT tr('BUY', 'NEWCO', 10, 1), tr('BUY', 'AAA', 1, 1); SELECT as_user(4);
SELECT admin_add_merger('aaa', 'newco', 0.333, 5, '2027-02-05'); SELECT t_err('one at a time', $$SELECT admin_add_merger('AAA','BBB',1,0,'2027-02-05')$$, 'A merger for AAA is already%'); RESET ROLE;
CREATE TEMP TABLE m AS SELECT * FROM competition_teams; SELECT t_ok('not before its day', count(*) = 0) FROM apply_due_mergers('2027-02-04');
SELECT t_ok('applied', array_agg(symbol) = '{AAA}') FROM apply_due_mergers('2027-02-05'); SELECT t_ok('once', count(*) = 0) FROM apply_due_mergers('2027-02-06');
-- 101 shares x 0.333 = 33.633: 33 shares, 0.633 x $40 + 101 x $5 in cash.
SELECT t_ok('shares and cash', has('Bulls', 'NEWCO') = 43 AND has('Bulls', 'AAA') = 0 AND (t).cash = m.cash + 505 + 25.32) FROM team('Bulls') t JOIN m ON m.name = 'Bulls';
SELECT t_ok('main game too', holdings ? 'NEWCO' AND NOT holdings ? 'AAA') FROM game_state WHERE uid = '00000000-0000-0000-0000-000000000001'; SELECT t_ok('old stock retired', NOT is_active) FROM stocks WHERE symbol = 'AAA';
SELECT t_ok('note', note = 'Merger: 101 AAA shares became 33 NEWCO, 530.32 in cash') FROM portfolio_log WHERE type = 'MERGER' AND team_id IS NOT NULL; SELECT same_after_replay('merger');
SET ROLE authenticated; SELECT as_user(4); SELECT admin_add_merger('BBB', 'FRESH', 2, 0, '2027-02-05', 'Fresh Co'); RESET ROLE;
SELECT t_ok('new company joins the list and the updater is told', (SELECT is_active AND is_extra AND NOT is_tradable AND name = 'Fresh Co' FROM stocks WHERE symbol = 'FRESH') AND 'FRESH' IN (SELECT symbol FROM extra_symbols()));
SELECT t_ok('waits for its price', count(*) = 0) FROM apply_due_mergers('2027-02-05'); UPDATE stocks SET price = 25, is_tradable = true WHERE symbol = 'FRESH';
SELECT t_ok('then applies', count(*) = 1) FROM apply_due_mergers('2027-02-05'); SELECT t_ok('short converts', has('Bulls', 'SHORT:FRESH') = 400 AND (t).holdings -> 'SHORT:FRESH' ->> 'avgShortPrice' LIKE '25.0%') FROM team('Bulls') t; SELECT same_after_replay('short merger');
SELECT t_ok('added stock survives the daily list', (SELECT is_active FROM stocks WHERE symbol = 'FRESH')) FROM set_stock_list('[{"symbol":"CCC","name":"CCC","exchange":"NASDAQ","in_sp500":false},{"symbol":"NEWCO","name":"N","exchange":"NASDAQ","in_sp500":false}]', 1);
SELECT t_ok('off the list but held: still priced', array_agg(symbol ORDER BY symbol) = '{DDD,FRESH}') FROM extra_symbols();
SET ROLE authenticated; SELECT admin_add_merger('NEWCO', NULL, NULL, 44, '2027-02-05'); RESET ROLE; SELECT apply_due_mergers('2027-02-05');
SELECT t_ok('all cash: closed at the deal price, counts as a trade', price = 44 AND realized < 0 AND price_time IS NULL) FROM portfolio_log WHERE type = 'SELL' AND symbol = 'NEWCO' AND team_id IS NOT NULL; SELECT same_after_replay('cash merger');

-- ── Delisting ──
SELECT market('night'); SET ROLE authenticated; SELECT as_user(5); SELECT tr('BUY', 'CCC', 1, 1); SELECT t_err('players cannot delist', $$SELECT admin_delist('CCC')$$, 'Admins only%'); SELECT as_user(4); SELECT t_ok('off-list stock shown', r->'off_list'->0->>'symbol' = 'DDD') FROM admin_company_events() r;
SELECT t_ok('closed', admin_delist('ccc') = 1); SELECT t_ok('nobody left', has('Solo', 'CCC') = 0); RESET ROLE;
SELECT t_ok('at the last price', price = 20 AND note LIKE 'Delisted%' AND checked_at IS NULL AND price_time IS NULL) FROM portfolio_log WHERE type = 'SELL' AND symbol = 'CCC' AND shares = 4001; SELECT t_ok('order cancelled', status = 'cancelled') FROM pending_orders WHERE symbol = 'CCC';
SELECT t_ok('events are never price-checked', count(*) = 0) FROM trades_to_check(now() + INTERVAL '1 minute') t JOIN portfolio_log l USING (id) WHERE l.note LIKE 'Delisted%' OR l.note LIKE 'Merger%'; SELECT same_after_replay('delisting');

-- ── Notices ──
SELECT save_company_events('[{"symbol":"DDD","type":"DELISTING","event_date":"2027-02-09","message":"DDD will be delisted"}]'); UPDATE company_events SET event_date = _today() WHERE type = 'DELISTING';
SET ROLE authenticated; SELECT t_ok('held dividend and delisting shown, owned first', r->'notices'->0->>'symbol' = 'DDD' AND r->'notices'->0->>'owners' = '1' AND jsonb_array_length(r->'notices') = 2) FROM admin_company_events() r;
SELECT admin_settle_event('CCC', 'DIVIDEND', '2027-02-02', true), admin_settle_event('DDD', 'DELISTING', (now() AT TIME ZONE 'America/New_York')::DATE); SELECT t_ok('settled', r->'notices' = '[]') FROM admin_company_events() r;
RESET ROLE; SELECT pay_dividends('2027-02-02', now()); SELECT t_ok('approved dividend is paid', status = 'paid') FROM company_events WHERE symbol = 'CCC';

-- ── After the end ──
UPDATE stocks SET price = 10 WHERE symbol = 'DDD'; INSERT INTO stocks (symbol, name, price, is_active, is_tradable, market_cap, last_traded_at) VALUES ('EEE', 'E', 10, true, true, 1e9, now()); SELECT market('open');
SET ROLE authenticated; SELECT as_user(5); SELECT tr('BUY', 'EEE', 100, 1); RESET ROLE; SELECT refresh_portfolios(); CREATE TEMP TABLE f AS SELECT * FROM competition_teams WHERE name = 'Solo'; GRANT ALL ON f TO PUBLIC;
UPDATE competitions SET end_date = _today() - 1 WHERE name = 'c1'; UPDATE stocks SET price = 5 WHERE symbol = 'EEE'; INSERT INTO stock_history (symbol, prices) VALUES ('EEE', jsonb_build_array(jsonb_build_object('date', _today() - 2, 'price', 10), jsonb_build_object('date', _today(), 'price', 5)));
SELECT check_prices(jsonb_build_array(jsonb_build_object('id', max(id), 'price', 11))) FROM portfolio_log WHERE symbol = 'EEE'; SELECT t_ok('late check: only the difference, not today''s prices', (t).total_value = f.total_value - 100) FROM team('Solo') t, f;
SET ROLE authenticated; SELECT as_user(4); SELECT admin_correct_trade(trade_id('Solo','BUY','EEE',100), NULL, true, 'late cancel'); SELECT t_ok('late cancel uses the closing price of the last day', (t).total_value = f.total_value) FROM team('Solo') t, f;
RESET ROLE; UPDATE competitions SET end_date = _today() + 9 WHERE name = 'c1';

-- ── 3,000 random trades, repriced at random: cash must match a separate calculation ──
UPDATE stocks SET is_active = true, is_tradable = true, price = 20, market_cap = 1e9, last_traded_at = now();
DO $$
DECLARE i INT; s TEXT; ty TEXT; ok INT := 0; t competition_teams%ROWTYPE;
BEGIN
  PERFORM setseed(0.42);
  FOR i IN 1..3000 LOOP
    s := (ARRAY['BBB','CCC','DDD','EEE'])[1 + floor(random() * 4)]; ty := (ARRAY['BUY','SELL','SHORT','COVER'])[1 + floor(random() * 4)];
    UPDATE stocks SET price = greatest(round((price * (0.95 + random() * 0.1))::NUMERIC, 2), 3) WHERE symbol = s;
    PERFORM set_config('test.uid', '00000000-0000-0000-0000-00000000000' || (ARRAY[1, 5])[1 + i % 2], false);
    BEGIN PERFORM tr(ty, s, 1 + floor(random() * 200)::INT, 1); ok := ok + 1; EXCEPTION WHEN raise_exception THEN NULL; END;
  END LOOP;
  IF ok < 800 THEN RAISE EXCEPTION 'FAIL: only % random trades went through', ok; END IF;
END $$;
SELECT same_after_replay('random');
SELECT check_prices(jsonb_agg(jsonb_build_object('id', id, 'price', round((price * (0.9 + random() * 0.2))::NUMERIC, 2)))) FROM portfolio_log WHERE team_id IS NOT NULL AND checked_at IS NULL AND price_time IS NOT NULL AND type <> 'DIVIDEND';
SELECT t_ok('cash after repricing', bool_and(t.cash = t.starting_cash + x.net)) FROM competition_teams t JOIN (SELECT team_id, sum(CASE WHEN type IN ('BUY', 'COVER') THEN -shares * price WHEN type IN ('SELL', 'SHORT') THEN shares * price ELSE total END) AS net FROM portfolio_log WHERE NOT voided GROUP BY 1) x ON x.team_id = t.id;
SELECT same_after_replay('random, repriced');
\echo ALL COMPANY EVENT AND PRICE CHECK TESTS PASSED
