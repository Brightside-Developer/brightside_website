-- Support for scripts/price_updater.py. Adds columns, one table and functions; deletes nothing.
-- Safe to run more than once. Everything the updater writes needs the secret (service_role) key.
BEGIN;

-- is_active:      on the current Nasdaq + S&P 500 list, so it gets new prices.
-- is_tradable:    Yahoo currently returns a price for it.
-- is_extra:       added by an admin (for example after a merger), so it stays active without being on the list.
-- last_traded_at: when the stock last traded, not when we last asked.
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS is_active      BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS is_tradable    BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS is_extra       BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS in_sp500       BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS exchange       TEXT;
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS last_traded_at TIMESTAMPTZ;

-- One row: tells the site whether prices are fresh without rewriting every stock on every pass.
CREATE TABLE IF NOT EXISTS public.price_feed_status (
  id               INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_pass_at     TIMESTAMPTZ,
  last_success_at  TIMESTAMPTZ,  -- last pass that reached at least 98% of active stocks
  symbols_expected INTEGER,
  symbols_checked  INTEGER,
  session_open     TIMESTAMPTZ,  -- today's trading hours, or the next ones once today is finished
  session_close    TIMESTAMPTZ,
  prev_open        TIMESTAMPTZ,  -- the trading day before that
  prices_checked_day DATE        -- last trading day whose trades have all been through the nightly price check
);
ALTER TABLE public.price_feed_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read price_feed_status" ON public.price_feed_status;
CREATE POLICY "Public read price_feed_status" ON public.price_feed_status FOR SELECT USING (true);
REVOKE ALL ON public.price_feed_status FROM anon, authenticated;
GRANT SELECT ON public.price_feed_status TO anon, authenticated;
GRANT ALL ON public.price_feed_status TO service_role;

-- Average absolute daily move, in percent, over the last 21 changes.
CREATE OR REPLACE FUNCTION public._avg_daily_chg(p_prices JSONB)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT round(avg(abs(c.price / nullif(c.prev, 0) - 1)) * 100, 4)
  FROM (
    SELECT (e.v->>'price')::NUMERIC AS price, lag((e.v->>'price')::NUMERIC) OVER (ORDER BY e.n) AS prev
    FROM jsonb_array_elements(jsonb_path_query_array(p_prices, '$[last - 21 to last]')) WITH ORDINALITY AS e(v, n)
  ) c;
$$;

-- p_list: [{"symbol", "name", "exchange", "in_sp500"}]. Rows not listed become inactive; none are deleted.
CREATE OR REPLACE FUNCTION public.set_stock_list(p_list JSONB, p_min INTEGER DEFAULT 3000)
RETURNS TABLE (added INTEGER, active INTEGER, deactivated INTEGER)
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF jsonb_array_length(p_list) < p_min THEN
    RAISE EXCEPTION 'Stock list has only % rows; refusing to deactivate the rest', jsonb_array_length(p_list);
  END IF;

  INSERT INTO public.stocks (symbol, name, exchange, in_sp500, is_tradable, "updatedAt")
  SELECT l.symbol, l.name, l.exchange, l.in_sp500, false, NULL
  FROM jsonb_to_recordset(p_list) AS l(symbol TEXT, name TEXT, exchange TEXT, in_sp500 BOOLEAN)
  ON CONFLICT (symbol) DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;

  UPDATE public.stocks s SET is_active = true, exchange = l.exchange, in_sp500 = l.in_sp500
  FROM jsonb_to_recordset(p_list) AS l(symbol TEXT, exchange TEXT, in_sp500 BOOLEAN)
  WHERE s.symbol = l.symbol
    AND (s.is_active, s.exchange, s.in_sp500) IS DISTINCT FROM (true, l.exchange, l.in_sp500);

  UPDATE public.stocks s SET is_active = false, in_sp500 = false
  WHERE s.is_active AND NOT s.is_extra
    AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_list) AS l(symbol TEXT) WHERE l.symbol = s.symbol);
  GET DIAGNOSTICS deactivated = ROW_COUNT;

  SELECT count(*) INTO active FROM public.stocks s WHERE s.is_active;
  RETURN NEXT;
END $$;

-- p_closes: {"AAPL": [close, previous close]}. Adds one day to existing histories.
-- Returns the symbols whose stored previous close disagrees with Yahoo (usually a stock split),
-- so the updater can download those histories again.
CREATE OR REPLACE FUNCTION public.save_closes(p_date DATE, p_closes JSONB)
RETURNS TABLE (symbol TEXT) LANGUAGE plpgsql SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT h.symbol FROM public.stock_history h
  JOIN jsonb_each(p_closes) c ON c.key = h.symbol
  CROSS JOIN LATERAL (
    SELECT (e->>'price')::NUMERIC AS price FROM jsonb_array_elements(h.prices) e
    WHERE e->>'date' < p_date::TEXT ORDER BY e->>'date' DESC LIMIT 1
  ) last
  WHERE (c.value->>1)::NUMERIC > 0 AND abs(last.price / (c.value->>1)::NUMERIC - 1) > 0.02;

  UPDATE public.stock_history h SET "updatedAt" = now(), prices = (
    SELECT jsonb_agg(d.v ORDER BY d.v->>'date') FROM (
      SELECT e AS v FROM jsonb_array_elements(h.prices) e
      WHERE e->>'date' <> p_date::TEXT AND e->>'date' >= (p_date - INTERVAL '5 years')::DATE::TEXT
      UNION ALL SELECT jsonb_build_object('date', p_date::TEXT, 'price', c.value->0)
    ) d)
  FROM jsonb_each(p_closes) c WHERE c.key = h.symbol;

  UPDATE public.stocks s SET avg_daily_chg = public._avg_daily_chg(h.prices)
  FROM public.stock_history h
  WHERE h.symbol = s.symbol AND p_closes ? s.symbol
    AND s.avg_daily_chg IS DISTINCT FROM public._avg_daily_chg(h.prices);
END $$;

-- p_history: {"AAPL": [{"date", "price"}]}. Replaces whole histories.
CREATE OR REPLACE FUNCTION public.replace_history(p_history JSONB)
RETURNS VOID LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.stock_history AS h (symbol, prices, "updatedAt")
  SELECT key, value, now() FROM jsonb_each(p_history) WHERE jsonb_array_length(value) > 0
  ON CONFLICT (symbol) DO UPDATE SET prices = EXCLUDED.prices, "updatedAt" = now();

  UPDATE public.stocks s SET avg_daily_chg = public._avg_daily_chg(j.value)
  FROM jsonb_each(p_history) j WHERE j.key = s.symbol AND jsonb_array_length(j.value) > 0;
$$;

-- Symbols with no history, a missing trading day since their first date, or a date that was not a trading day.
CREATE OR REPLACE FUNCTION public.history_gaps(p_symbols TEXT[], p_sessions DATE[])
RETURNS TABLE (symbol TEXT) LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT w.symbol FROM unnest(p_symbols) AS w(symbol)
  LEFT JOIN public.stock_history h ON h.symbol = w.symbol
  CROSS JOIN LATERAL (
    SELECT min(x.day) AS first, count(DISTINCT x.day) AS days, bool_or(t.day IS NULL) AS extra
    FROM (SELECT (e->>'date')::DATE AS day FROM jsonb_array_elements(coalesce(h.prices, '[]'::JSONB)) e) x
    LEFT JOIN unnest(p_sessions) AS t(day) ON t.day = x.day
    WHERE x.day BETWEEN p_sessions[1] AND p_sessions[array_upper(p_sessions, 1)]
  ) d
  WHERE d.first IS NULL OR d.extra
     OR d.days <> (SELECT count(*) FROM unnest(p_sessions) AS t(day) WHERE t.day >= d.first);
$$;

REVOKE EXECUTE ON FUNCTION public._avg_daily_chg(JSONB), public.set_stock_list(JSONB, INTEGER),
  public.save_closes(DATE, JSONB), public.replace_history(JSONB), public.history_gaps(TEXT[], DATE[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._avg_daily_chg(JSONB), public.set_stock_list(JSONB, INTEGER),
  public.save_closes(DATE, JSONB), public.replace_history(JSONB), public.history_gaps(TEXT[], DATE[])
  TO service_role;

COMMIT;
