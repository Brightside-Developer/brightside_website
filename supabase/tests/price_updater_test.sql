-- Tests for 20261224_01_price_updater.sql. Run ONLY on a throwaway database named updater_test.
\set ON_ERROR_STOP on
\set QUIET on
DO $$ BEGIN
  IF current_database() <> 'updater_test' THEN RAISE EXCEPTION 'Refusing to run: database must be named updater_test'; END IF;
END $$;
DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE TABLE stocks (symbol TEXT PRIMARY KEY, name TEXT, price NUMERIC, avg_daily_chg NUMERIC, "updatedAt" TIMESTAMPTZ DEFAULT now());
CREATE TABLE stock_history (symbol TEXT PRIMARY KEY, prices JSONB NOT NULL DEFAULT '[]', "updatedAt" TIMESTAMPTZ DEFAULT now());
INSERT INTO stocks (symbol, name, price) VALUES ('AAPL', 'Apple Inc.', 100), ('SPY', 'ETF', 700);
INSERT INTO stock_history VALUES
  ('AAPL', '[{"date":"2026-12-21","price":100},{"date":"2026-12-22","price":110}]'),
  ('SPLT', '[{"date":"2026-12-21","price":100},{"date":"2026-12-22","price":100}]'),
  ('WKND', '[{"date":"2026-12-19","price":1},{"date":"2026-12-21","price":1},{"date":"2026-12-22","price":1}]'),
  ('HOLE', '[{"date":"2026-12-18","price":1},{"date":"2026-12-22","price":1}]');

\ir ../migrations/20261224_01_price_updater.sql
\ir ../migrations/20261224_01_price_updater.sql

SET ROLE service_role;
DO $$
DECLARE r RECORD; got TEXT[];
BEGIN
  BEGIN PERFORM public.set_stock_list('[{"symbol":"AAPL"}]'); RAISE EXCEPTION 'short list accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Stock list has only%' THEN RAISE; END IF; END;

  SELECT * INTO r FROM set_stock_list('[{"symbol":"AAPL","name":"X","exchange":"NASDAQ","in_sp500":true},{"symbol":"NEW","name":"New Co","exchange":"NASDAQ","in_sp500":false}]', 1);
  ASSERT (r.added, r.active, r.deactivated) = (1, 2, 1), r::TEXT;
  ASSERT (SELECT (name, in_sp500, is_tradable) = ('Apple Inc.', true, true) FROM stocks WHERE symbol = 'AAPL');
  ASSERT (SELECT NOT is_active AND price = 700 FROM stocks WHERE symbol = 'SPY'), 'SPY kept but inactive';
  ASSERT (SELECT is_active AND NOT is_tradable FROM stocks WHERE symbol = 'NEW'), 'new stock waits for a price';

  SELECT array_agg(symbol ORDER BY symbol) INTO got FROM history_gaps(ARRAY['AAPL','WKND','HOLE','NONE'], ARRAY['2026-12-18','2026-12-21','2026-12-22']::DATE[]);
  ASSERT got = ARRAY['HOLE','NONE','WKND'], got::TEXT;

  SELECT array_agg(symbol) INTO got FROM save_closes('2026-12-23', '{"AAPL":[121,110],"SPLT":[50,50],"NONE":[5,5]}');
  ASSERT got = ARRAY['SPLT'], got::TEXT;
  PERFORM save_closes('2026-12-23', '{"AAPL":[121,110]}');
  ASSERT (SELECT prices = '[{"date":"2026-12-21","price":100},{"date":"2026-12-22","price":110},{"date":"2026-12-23","price":121}]' FROM stock_history WHERE symbol = 'AAPL'), 'append once';
  ASSERT (SELECT avg_daily_chg = 10 FROM stocks WHERE symbol = 'AAPL');
  ASSERT NOT EXISTS (SELECT 1 FROM stock_history WHERE symbol = 'NONE'), 'a missing history is left for the full download';

  PERFORM replace_history('{"SPLT":[{"date":"2026-12-22","price":50}],"NEW":[{"date":"2026-12-22","price":3}],"EMPTY":[]}');
  ASSERT (SELECT jsonb_array_length(prices) = 1 FROM stock_history WHERE symbol = 'SPLT');
  ASSERT EXISTS (SELECT 1 FROM stock_history WHERE symbol = 'NEW') AND NOT EXISTS (SELECT 1 FROM stock_history WHERE symbol = 'EMPTY');
END $$;
SET ROLE anon;
DO $$
DECLARE q TEXT;
BEGIN
  PERFORM * FROM price_feed_status;
  FOREACH q IN ARRAY ARRAY['SELECT set_stock_list(''[]'', 0)', 'SELECT save_closes(''2026-12-23'', ''{}'')', 'SELECT replace_history(''{}'')',
                           'SELECT history_gaps(''{}'', ''{}'')', 'INSERT INTO price_feed_status (id) VALUES (1)'] LOOP
    BEGIN EXECUTE q; RAISE EXCEPTION 'browser role allowed: %', q; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END $$;
RESET ROLE;
\echo ALL UPDATER SQL TESTS PASSED
