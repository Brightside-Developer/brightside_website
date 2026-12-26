-- Dividends, mergers, delistings, the nightly price check, and tools for correcting trades.
--
-- Order: after 20261224_02_trading_and_teams.sql. Additive and safe to run more than once.
--
-- Rules
--   * Dividends are paid in cash on the ex-dividend date to whoever held the stock before that day's open. Shorts pay them.
--   * Mergers: shares convert at the deal's ratio. Cash parts and fractions are paid in cash.
--   * Delistings: positions close at the last known price.
--   * Nightly: each team trade is repriced at the market price of the minute it was placed, or the official open if it
--     filled at the open. Share counts stay the same. The trade stands even if the team then passes its limit.
--   * Only teams are repriced. The main game keeps the prices it traded at.
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public._record(public.portfolio_log)') IS NULL THEN
    RAISE EXCEPTION 'Run 20261224_02_trading_and_teams.sql first';
  END IF;
END $$;

-- Announcements from Yahoo. Dividends are handled automatically; the rest are shown to admins.
CREATE TABLE IF NOT EXISTS public.company_events (
  symbol     TEXT        NOT NULL,
  type       TEXT        NOT NULL CHECK (type IN ('DIVIDEND', 'DELISTING', 'TICKER_CHANGE')),
  event_date DATE        NOT NULL,
  amount     NUMERIC,    -- dividends: dollars per share
  message    TEXT,
  status     TEXT        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'held', 'approved', 'paid', 'dismissed')),  -- held: looks wrong, needs an admin
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (symbol, type, event_date)
);

CREATE TABLE IF NOT EXISTS public.mergers (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  symbol         TEXT        NOT NULL,
  to_symbol      TEXT,                          -- NULL: paid entirely in cash
  ratio          NUMERIC     CHECK (ratio > 0), -- new shares for each old share
  cash_each      NUMERIC     NOT NULL DEFAULT 0 CHECK (cash_each >= 0),
  effective_date DATE        NOT NULL,
  created_by     UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  applied_at     TIMESTAMPTZ,
  CHECK ((to_symbol IS NULL) = (ratio IS NULL)),
  CHECK (to_symbol IS NOT NULL OR cash_each > 0),
  CHECK (to_symbol IS DISTINCT FROM symbol)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mergers_waiting ON public.mergers (symbol) WHERE applied_at IS NULL;

CREATE TABLE IF NOT EXISTS public.trade_corrections (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  log_id     BIGINT      NOT NULL REFERENCES public.portfolio_log(id) ON DELETE CASCADE,
  admin_uid  UUID,
  old_price  NUMERIC,
  new_price  NUMERIC,
  old_voided BOOLEAN,
  new_voided BOOLEAN,
  reason     TEXT        NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trade_corrections_log ON public.trade_corrections (log_id);

ALTER TABLE public.company_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mergers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_events, public.mergers, public.trade_corrections FROM anon, authenticated;

-- ── Internal helpers ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._today() RETURNS DATE LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT (now() AT TIME ZONE 'America/New_York')::DATE $$;

CREATE OR REPLACE FUNCTION public._is_over(p_competition UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT lower(c.status) IN ('ended', 'completed', 'closed') OR c.end_date < public._today() FROM public.competitions c WHERE c.id = p_competition
$$;

-- Portfolios still in play that hold a stock. Finished competitions keep their final values.
CREATE OR REPLACE FUNCTION public._holders(p_symbol TEXT)
RETURNS TABLE (uid UUID, team_id UUID) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT g.uid, NULL::UUID FROM public.game_state g WHERE g.holdings ?| ARRAY[p_symbol, 'SHORT:' || p_symbol]
  UNION ALL SELECT NULL, t.id FROM public.competition_teams t WHERE t.holdings ?| ARRAY[p_symbol, 'SHORT:' || p_symbol] AND NOT public._is_over(t.competition_id)
$$;

CREATE OR REPLACE FUNCTION public._shares(p_holdings JSONB, p_key TEXT)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(CASE jsonb_typeof(p_holdings -> p_key) WHEN 'number' THEN (p_holdings ->> p_key)::NUMERIC WHEN 'object' THEN (p_holdings -> p_key ->> 'shares')::NUMERIC END, 0)
$$;

-- Net shares opened since a moment, so the holding at that moment is the current one minus this.
CREATE OR REPLACE FUNCTION public._opened_since(p_uid UUID, p_team UUID, p_symbol TEXT, p_short BOOLEAN, p_since TIMESTAMPTZ, p_before_id BIGINT DEFAULT NULL)
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(sum(CASE WHEN l.type IN ('BUY', 'SHORT') THEN l.shares ELSE -l.shares END), 0) FROM public.portfolio_log l
  WHERE (CASE WHEN p_team IS NULL THEN l.uid = p_uid ELSE l.team_id = p_team END) AND l.symbol = p_symbol AND l.is_short = p_short
    AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER') AND NOT l.voided AND l.created_at >= p_since AND (p_before_id IS NULL OR l.id < p_before_id)
$$;

-- Rebuilds a team's portfolio from its log, after prices in the log were corrected or trades cancelled.
CREATE OR REPLACE FUNCTION public._replay(p_team UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  t        public.competition_teams%ROWTYPE;
  l        public.portfolio_log%ROWTYPE;
  s        RECORD;
  v_cash   NUMERIC;
  v_hold   JSONB   := '{}';
  v_shares NUMERIC;
  v_closed INTEGER := 0;
  v_won    INTEGER := 0;
  v_total  NUMERIC;
  v_end    DATE;
BEGIN
  SELECT * INTO t FROM public.competition_teams WHERE id = p_team FOR UPDATE;
  v_cash := t.starting_cash;
  FOR l IN SELECT * FROM public.portfolio_log WHERE team_id = p_team AND NOT voided ORDER BY id LOOP
    v_shares := l.shares;
    IF l.type = 'DIVIDEND' THEN
      v_shares := greatest(public._shares(v_hold, CASE WHEN l.is_short THEN 'SHORT:' ELSE '' END || l.symbol)
                           - public._opened_since(NULL, p_team, l.symbol, l.is_short, l.price_time, l.id), 0);
    END IF;
    BEGIN
      SELECT * INTO s FROM public._step(v_cash, v_hold, v_shares, l.type, l.symbol, l.is_short, l.price, l.ratio_new, l.ratio_old, l.cash_each, l.to_symbol);
    EXCEPTION WHEN raise_exception THEN
      RAISE EXCEPTION 'A later trade depends on this one: % % % on %. Cancel that one first.', lower(l.type), trim_scale(l.shares), l.symbol,
        to_char(l.created_at AT TIME ZONE 'America/New_York', 'Mon FMDD, HH24:MI');
    END;
    v_cash := s.cash; v_hold := s.holdings;
    IF s.realized IS NOT NULL THEN v_closed := v_closed + 1; v_won := v_won + (s.realized > 0)::INTEGER; END IF;
    IF (s.shares, s.total, s.realized, s.cash) IS DISTINCT FROM (l.shares, l.total, l.realized, l.cash_after) THEN
      UPDATE public.portfolio_log SET shares = s.shares, total = s.total, realized = s.realized, cash_after = s.cash,
        total_value_after = total_value_after + s.cash - l.cash_after WHERE id = l.id;
    END IF;
  END LOOP;

  IF public._is_over(t.competition_id) THEN
    -- Prices have moved since the end, so change the final value only by what the correction changed.
    SELECT c.end_date INTO v_end FROM public.competitions c WHERE c.id = t.competition_id;
    SELECT t.total_value + v_cash - t.cash + coalesce(sum(CASE WHEN left(k.key, 6) = 'SHORT:' THEN -1 ELSE 1 END
        * (public._shares(v_hold, k.key) - public._shares(t.holdings, k.key))
        * coalesce((SELECT (e ->> 'price')::NUMERIC FROM public.stock_history h, jsonb_array_elements(h.prices) e
                    WHERE h.symbol = st.symbol AND e ->> 'date' <= v_end::TEXT ORDER BY e ->> 'date' DESC LIMIT 1), st.price, 0)), 0) INTO v_total
      FROM (SELECT jsonb_object_keys(v_hold || t.holdings) AS key) k
      JOIN public.stocks st ON st.symbol = regexp_replace(k.key, '^SHORT:', '')
      WHERE public._shares(v_hold, k.key) <> public._shares(t.holdings, k.key);
    v_total := round(v_total, 2);
  ELSE
    v_total := public._portfolio_value(v_cash, v_hold);
  END IF;
  UPDATE public.competition_teams SET cash = v_cash, holdings = v_hold, total_value = v_total, closed_trades = v_closed, winning_trades = v_won, updated_at = now() WHERE id = p_team;
END $$;

-- ── Called by the price updater (secret key only) ─────────────
-- p_events: [{"symbol", "type", "event_date", "amount", "message"}].
CREATE OR REPLACE FUNCTION public.save_company_events(p_events JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e RECORD;
BEGIN
  FOR e IN SELECT * FROM jsonb_to_recordset(p_events) AS x(symbol TEXT, type TEXT, event_date DATE, amount NUMERIC, message TEXT) LOOP
    IF e.type = 'DIVIDEND' THEN
      -- Yahoo sometimes corrects an ex-date by a few days. It is still the same dividend.
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.company_events c WHERE c.symbol = e.symbol AND c.type = e.type AND c.status = 'paid'
                            AND c.event_date <> e.event_date AND abs(c.event_date - e.event_date) <= 5 AND c.amount = e.amount);
      DELETE FROM public.company_events c WHERE c.symbol = e.symbol AND c.type = e.type AND c.status = 'new' AND c.event_date <> e.event_date AND abs(c.event_date - e.event_date) <= 5;
    END IF;
    INSERT INTO public.company_events AS c (symbol, type, event_date, amount, message) VALUES (e.symbol, e.type, e.event_date, e.amount, e.message)
      ON CONFLICT (symbol, type, event_date) DO UPDATE SET amount = excluded.amount, message = excluded.message WHERE c.status = 'new';
  END LOOP;
END $$;

-- Pays the dividends of one ex-date. p_open is that day's open. Returns how many portfolios were paid or charged.
CREATE OR REPLACE FUNCTION public.pay_dividends(p_date DATE, p_open TIMESTAMPTZ)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  d       RECORD;
  r       RECORD;
  v_e     public.portfolio_log%ROWTYPE;
  v_p     RECORD;
  v_short BOOLEAN;
  v_held  NUMERIC;
  v_n     INTEGER := 0;
BEGIN
  FOR d IN SELECT c.symbol, c.amount, c.status FROM public.company_events c WHERE c.type = 'DIVIDEND' AND c.status IN ('new', 'approved') AND c.event_date = p_date ORDER BY c.symbol FOR UPDATE LOOP
    -- Wait for trades in this stock that are being placed right now, and hold up new ones.
    PERFORM 1 FROM public.stocks s WHERE s.symbol = d.symbol FOR UPDATE;
    IF coalesce(d.amount, 0) <= 0 OR d.status = 'new' AND d.amount > 0.25 * (SELECT s.price FROM public.stocks s WHERE s.symbol = d.symbol) THEN
      UPDATE public.company_events SET status = 'held' WHERE symbol = d.symbol AND type = 'DIVIDEND' AND event_date = p_date;
      CONTINUE;
    END IF;
    FOR r IN SELECT h.uid, h.team_id FROM public._holders(d.symbol) h
             UNION SELECT l.uid, l.team_id FROM public.portfolio_log l LEFT JOIN public.competition_teams t ON t.id = l.team_id  -- sold since the open
               WHERE l.symbol = d.symbol AND l.created_at >= p_open AND l.type IN ('SELL', 'COVER') AND NOT l.voided AND (t.id IS NULL OR NOT public._is_over(t.competition_id))
    LOOP
      FOREACH v_short IN ARRAY ARRAY[false, true] LOOP
        SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team_id);
        v_held := public._shares(v_p.holdings, CASE WHEN v_short THEN 'SHORT:' ELSE '' END || d.symbol) - public._opened_since(r.uid, r.team_id, d.symbol, v_short, p_open);
        CONTINUE WHEN v_held <= 0;
        v_e := NULL;
        v_e.uid := r.uid; v_e.team_id := r.team_id; v_e.type := 'DIVIDEND'; v_e.symbol := d.symbol; v_e.is_short := v_short; v_e.shares := v_held;
        v_e.price := d.amount; v_e.price_time := p_open;
        v_e.note := CASE WHEN v_short THEN 'Dividend paid on your short position' ELSE 'Dividend' END;
        PERFORM public._record(v_e);
        v_n := v_n + 1;
      END LOOP;
    END LOOP;
    UPDATE public.company_events SET status = 'paid' WHERE symbol = d.symbol AND type = 'DIVIDEND' AND event_date = p_date;
  END LOOP;
  RETURN v_n;
END $$;

-- Closes every position in a stock at one price. Used for delistings and all-cash mergers.
CREATE OR REPLACE FUNCTION public._close_all(p_symbol TEXT, p_price NUMERIC, p_note TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r       RECORD;
  v_p     RECORD;
  v_e     public.portfolio_log%ROWTYPE;
  v_short BOOLEAN;
  v_n     INTEGER := 0;
BEGIN
  FOR r IN SELECT * FROM public._holders(p_symbol) LOOP
    FOREACH v_short IN ARRAY ARRAY[false, true] LOOP
      SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team_id);
      v_e := NULL;
      v_e.shares := public._shares(v_p.holdings, CASE WHEN v_short THEN 'SHORT:' ELSE '' END || p_symbol);
      CONTINUE WHEN v_e.shares <= 0;
      v_e.uid := r.uid; v_e.team_id := r.team_id; v_e.type := CASE WHEN v_short THEN 'COVER' ELSE 'SELL' END;
      v_e.symbol := p_symbol; v_e.price := p_price; v_e.note := p_note;
      PERFORM public._record(v_e);
      v_n := v_n + 1;
    END LOOP;
  END LOOP;
  RETURN v_n;
END $$;

CREATE OR REPLACE FUNCTION public._retire(p_symbol TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.stocks SET is_active = false, is_extra = false, is_tradable = false WHERE symbol = p_symbol;
  UPDATE public.company_events SET status = 'dismissed' WHERE symbol = p_symbol AND type <> 'DIVIDEND';
$$;

-- Applies mergers whose day has come. One that needs the new company's price waits until the updater has it.
-- Returns the symbols applied.
CREATE OR REPLACE FUNCTION public.apply_due_mergers(p_trade_day DATE)
RETURNS TABLE (symbol TEXT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  m       public.mergers%ROWTYPE;
  r       RECORD;
  v_p     RECORD;
  v_e     public.portfolio_log%ROWTYPE;
  v_price NUMERIC;
  v_short BOOLEAN;
  v_have  NUMERIC;
BEGIN
  FOR m IN SELECT * FROM public.mergers x WHERE x.applied_at IS NULL AND x.effective_date <= p_trade_day ORDER BY x.id FOR UPDATE LOOP
    UPDATE public.pending_orders o SET status = 'cancelled', reason = 'The company was acquired. Please order again.', settled_at = now() WHERE o.status = 'pending' AND o.symbol = m.symbol;
    PERFORM 1 FROM public.stocks s WHERE s.symbol = m.symbol FOR UPDATE;
    IF m.to_symbol IS NULL THEN
      PERFORM public._close_all(m.symbol, m.cash_each, 'Merger: paid in cash');
    ELSE
      SELECT s.price INTO v_price FROM public.stocks s WHERE s.symbol = m.to_symbol AND s.is_tradable;
      CONTINUE WHEN coalesce(v_price, 0) <= 0;
      FOR r IN SELECT * FROM public._holders(m.symbol) LOOP
        FOREACH v_short IN ARRAY ARRAY[false, true] LOOP
          SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team_id);
          v_have := public._shares(v_p.holdings, CASE WHEN v_short THEN 'SHORT:' ELSE '' END || m.symbol);
          CONTINUE WHEN v_have <= 0;
          v_e := NULL;
          v_e.uid := r.uid; v_e.team_id := r.team_id; v_e.type := 'MERGER'; v_e.symbol := m.symbol; v_e.to_symbol := m.to_symbol; v_e.is_short := v_short;
          v_e.price := v_price; v_e.ratio_new := m.ratio; v_e.ratio_old := 1; v_e.cash_each := m.cash_each;
          v_e := public._record(v_e);
          UPDATE public.portfolio_log SET note = format('Merger: %s %s shares became %s %s, %s in cash', trim_scale(v_have), m.symbol, v_e.shares, m.to_symbol, v_e.total) WHERE id = v_e.id;
        END LOOP;
      END LOOP;
    END IF;
    UPDATE public.mergers x SET applied_at = now() WHERE x.id = m.id;
    PERFORM public._retire(m.symbol);
    symbol := m.symbol;
    RETURN NEXT;
  END LOOP;
END $$;

-- Stocks that need prices although they aren't on the daily list: added by an admin, or off the list but still held.
CREATE OR REPLACE FUNCTION public.extra_symbols()
RETURNS TABLE (symbol TEXT, name TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH held AS (
    SELECT DISTINCT regexp_replace(k, '^SHORT:', '') AS symbol FROM (
      SELECT jsonb_object_keys(g.holdings) AS k FROM public.game_state g WHERE g.holdings <> '{}'
      UNION SELECT jsonb_object_keys(t.holdings) FROM public.competition_teams t WHERE NOT public._is_over(t.competition_id)) x)
  SELECT s.symbol, coalesce(s.name, s.symbol) FROM public.stocks s
  WHERE s.is_extra OR (NOT s.is_active AND s.symbol IN (SELECT symbol FROM held))
$$;

-- Team trades placed before p_before that still need the nightly check, oldest first. Page with p_after.
CREATE OR REPLACE FUNCTION public.trades_to_check(p_before TIMESTAMPTZ, p_after BIGINT DEFAULT 0, p_limit INTEGER DEFAULT 1000)
RETURNS TABLE (id BIGINT, team_id UUID, symbol TEXT, price_time TIMESTAMPTZ, at_open BOOLEAN) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.id, l.team_id, l.symbol, l.price_time, l.at_open FROM public.portfolio_log l
  WHERE l.team_id IS NOT NULL AND l.price_time IS NOT NULL AND l.checked_at IS NULL AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER')
    AND l.corrected_at IS NULL AND NOT l.voided AND l.price_time < p_before AND l.id > p_after
  ORDER BY l.id LIMIT p_limit
$$;

-- p_rows: [{"id", "price"}]. A NULL price means the price we used was already the right one.
-- A price more than 50% away from ours is more likely a data error, so it is left for an admin.
CREATE OR REPLACE FUNCTION public.apply_checked_prices(p_rows JSONB)
RETURNS TABLE (changed INTEGER, held INTEGER) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_team UUID;
  v_n    INTEGER;
BEGIN
  changed := 0; held := 0;
  FOR v_team IN SELECT DISTINCT l.team_id FROM public.portfolio_log l JOIN jsonb_to_recordset(p_rows) AS x(id BIGINT) ON x.id = l.id WHERE l.team_id IS NOT NULL ORDER BY 1 LOOP
    PERFORM public._lock_portfolio(NULL, v_team);
    WITH u AS (
      UPDATE public.portfolio_log l SET checked_at = now(), review_price = CASE WHEN greatest(x.price / l.price, l.price / x.price) > 1.5 THEN x.price END
      FROM jsonb_to_recordset(p_rows) AS x(id BIGINT, price NUMERIC)
      WHERE x.id = l.id AND l.team_id = v_team AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER') AND l.price_time IS NOT NULL
        AND l.checked_at IS NULL AND l.corrected_at IS NULL AND NOT l.voided AND (x.price IS NULL OR x.price > 0)
      RETURNING l.review_price)
    SELECT held + count(u.review_price) INTO held FROM u;
    UPDATE public.portfolio_log l SET first_price = coalesce(l.first_price, l.price), price = x.price
      FROM jsonb_to_recordset(p_rows) AS x(id BIGINT, price NUMERIC)
      WHERE x.id = l.id AND l.team_id = v_team AND l.checked_at = now() AND l.review_price IS NULL AND x.price <> l.price;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    changed := changed + v_n;
    IF v_n > 0 THEN PERFORM public._replay(v_team); END IF;
  END LOOP;
  RETURN NEXT;
END $$;

-- ── Admin functions ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._correct(p_log public.portfolio_log, p_price NUMERIC, p_void BOOLEAN, p_reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_log.team_id IS NULL OR p_log.type NOT IN ('BUY', 'SELL', 'SHORT', 'COVER') THEN RAISE EXCEPTION 'Only competition trades can be corrected.'; END IF;
  IF p_price IS NULL OR p_price <= 0 THEN RAISE EXCEPTION 'Enter a price above zero.'; END IF;
  IF btrim(coalesce(p_reason, '')) = '' THEN RAISE EXCEPTION 'Enter a reason.'; END IF;
  INSERT INTO public.trade_corrections (log_id, admin_uid, old_price, new_price, old_voided, new_voided, reason)
    VALUES (p_log.id, auth.uid(), p_log.price, p_price, p_log.voided, p_void, btrim(p_reason));
  UPDATE public.portfolio_log SET first_price = coalesce(first_price, price), price = p_price, voided = p_void, corrected_at = now() WHERE id = p_log.id;
END $$;

-- Changes one trade's price, cancels it, or brings it back, then recalculates the team.
CREATE OR REPLACE FUNCTION public.admin_correct_trade(p_log_id BIGINT, p_price NUMERIC, p_void BOOLEAN, p_reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_log  public.portfolio_log%ROWTYPE;
  v_team UUID;
BEGIN
  PERFORM public._require_admin();
  SELECT l.team_id INTO v_team FROM public.portfolio_log l WHERE l.id = p_log_id;
  IF v_team IS NULL THEN RAISE EXCEPTION 'Only competition trades can be corrected.'; END IF;
  PERFORM public._lock_portfolio(NULL, v_team);
  SELECT * INTO v_log FROM public.portfolio_log WHERE id = p_log_id;
  PERFORM public._correct(v_log, coalesce(p_price, v_log.price), coalesce(p_void, false), p_reason);
  PERFORM public._replay(v_team);
END $$;

-- Fixes a wrong price for every team that traded a stock in a period. With p_apply false it only counts them.
CREATE OR REPLACE FUNCTION public.admin_correct_prices(p_competition_id UUID, p_symbol TEXT, p_from TIMESTAMPTZ, p_to TIMESTAMPTZ, p_price NUMERIC, p_reason TEXT, p_apply BOOLEAN DEFAULT false)
RETURNS TABLE (trades INTEGER, teams INTEGER) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_team UUID;
  v_log  public.portfolio_log%ROWTYPE;
BEGIN
  PERFORM public._require_admin();
  trades := 0; teams := 0;
  FOR v_team IN SELECT DISTINCT l.team_id FROM public.portfolio_log l JOIN public.competition_teams t ON t.id = l.team_id
    WHERE t.competition_id = p_competition_id AND l.symbol = upper(btrim(p_symbol)) AND l.price_time BETWEEN p_from AND p_to AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER') AND NOT l.voided ORDER BY 1
  LOOP
    teams := teams + 1;
    PERFORM public._lock_portfolio(NULL, v_team);
    FOR v_log IN SELECT * FROM public.portfolio_log l
      WHERE l.team_id = v_team AND l.symbol = upper(btrim(p_symbol)) AND l.price_time BETWEEN p_from AND p_to AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER') AND NOT l.voided
    LOOP
      trades := trades + 1;
      IF p_apply THEN PERFORM public._correct(v_log, p_price, false, p_reason); END IF;
    END LOOP;
    IF p_apply THEN PERFORM public._replay(v_team); END IF;
  END LOOP;
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.admin_team_trades(p_team_id UUID)
RETURNS TABLE (id BIGINT, created_at TIMESTAMPTZ, type TEXT, symbol TEXT, shares NUMERIC, price NUMERIC, first_price NUMERIC, total NUMERIC, realized NUMERIC,
               note TEXT, voided BOOLEAN, checked BOOLEAN, corrected BOOLEAN, reason TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  PERFORM public._require_admin();
  RETURN QUERY SELECT l.id, l.created_at, l.type, l.symbol, l.shares, l.price, l.first_price, l.total, l.realized, l.note, l.voided, l.checked_at IS NOT NULL, l.corrected_at IS NOT NULL,
      (SELECT c.reason FROM public.trade_corrections c WHERE c.log_id = l.id ORDER BY c.id DESC LIMIT 1)
    FROM public.portfolio_log l WHERE l.team_id = p_team_id ORDER BY l.id DESC LIMIT 500;
END $$;

-- Trades the nightly check could not settle by itself.
CREATE OR REPLACE FUNCTION public.admin_trades_to_review(p_competition_id UUID)
RETURNS TABLE (id BIGINT, team TEXT, created_at TIMESTAMPTZ, type TEXT, symbol TEXT, shares NUMERIC, price NUMERIC, review_price NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  PERFORM public._require_admin();
  RETURN QUERY SELECT l.id, t.name, l.created_at, l.type, l.symbol, l.shares, l.price, l.review_price
    FROM public.portfolio_log l JOIN public.competition_teams t ON t.id = l.team_id
    WHERE t.competition_id = p_competition_id AND l.corrected_at IS NULL AND NOT l.voided AND l.type IN ('BUY', 'SELL', 'SHORT', 'COVER')
      AND (l.review_price IS NOT NULL OR (l.price_time IS NOT NULL AND l.checked_at IS NULL AND l.price_time < now() - INTERVAL '1 day'))
    ORDER BY l.id LIMIT 200;
END $$;

-- Everything on the "Mergers and delistings" card.
CREATE OR REPLACE FUNCTION public.admin_company_events()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN jsonb_build_object(
    'notices', (SELECT coalesce(jsonb_agg(jsonb_build_object('symbol', e.symbol, 'type', e.type, 'date', e.event_date, 'amount', e.amount, 'message', e.message, 'status', e.status, 'owners', o.n)
                                          ORDER BY o.n DESC, e.event_date), '[]')
                FROM public.company_events e CROSS JOIN LATERAL (SELECT count(*) AS n FROM public._holders(e.symbol)) o
                WHERE (e.type <> 'DIVIDEND' AND e.status = 'new' AND e.event_date > public._today() - 30) OR e.status = 'held'),
    'off_list', (SELECT coalesce(jsonb_agg(jsonb_build_object('symbol', x.symbol, 'name', x.name, 'price', s.price, 'last_traded_at', s.last_traded_at,
                                           'owners', (SELECT count(*) FROM public._holders(x.symbol))) ORDER BY x.symbol), '[]')
                 FROM public.extra_symbols() x JOIN public.stocks s ON s.symbol = x.symbol WHERE NOT s.is_active),
    'mergers', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.applied_at DESC NULLS FIRST, m.id DESC), '[]')
                FROM public.mergers m WHERE m.applied_at IS NULL OR m.applied_at > now() - INTERVAL '30 days'));
END $$;

CREATE OR REPLACE FUNCTION public.admin_add_merger(p_symbol TEXT, p_to_symbol TEXT, p_ratio NUMERIC, p_cash_each NUMERIC, p_date DATE, p_to_name TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_from TEXT := upper(btrim(p_symbol));
  v_to   TEXT := nullif(upper(btrim(coalesce(p_to_symbol, ''))), '');
BEGIN
  PERFORM public._require_admin();
  IF NOT EXISTS (SELECT 1 FROM public.stocks WHERE symbol = v_from) THEN RAISE EXCEPTION '% is not in the stock list.', v_from; END IF;
  IF p_date IS NULL THEN RAISE EXCEPTION 'Enter the date the merger takes effect.'; END IF;
  IF v_to IS NULL AND coalesce(p_cash_each, 0) <= 0 THEN RAISE EXCEPTION 'Enter the new company, a cash amount per share, or both.'; END IF;
  IF v_to IS NOT NULL AND coalesce(p_ratio, 0) <= 0 THEN RAISE EXCEPTION 'Enter how many new shares each old share becomes.'; END IF;
  IF v_to = v_from THEN RAISE EXCEPTION 'The two companies must be different.'; END IF;
  IF EXISTS (SELECT 1 FROM public.stock_splits WHERE symbol = v_from AND applied_at IS NULL) THEN RAISE EXCEPTION '% has a reverse split in progress. Try again after it finishes.', v_from; END IF;
  IF EXISTS (SELECT 1 FROM public.mergers WHERE symbol = v_from AND applied_at IS NULL) THEN RAISE EXCEPTION 'A merger for % is already waiting.', v_from; END IF;
  IF v_to IS NOT NULL THEN
    -- A new company joins our list; the updater fetches its price on the next pass.
    INSERT INTO public.stocks (symbol, name, is_active, is_tradable, is_extra) VALUES (v_to, coalesce(nullif(btrim(p_to_name), ''), v_to), true, false, true)
      ON CONFLICT (symbol) DO UPDATE SET is_active = true, is_extra = true WHERE NOT stocks.is_active;
  END IF;
  INSERT INTO public.mergers (symbol, to_symbol, ratio, cash_each, effective_date, created_by)
    VALUES (v_from, v_to, CASE WHEN v_to IS NOT NULL THEN p_ratio END, coalesce(p_cash_each, 0), p_date, auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.admin_cancel_merger(p_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  DELETE FROM public.mergers WHERE id = p_id AND applied_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'This merger has already been applied.'; END IF;
END $$;

-- Closes every position in a stock at its last known price. Returns how many positions were closed.
CREATE OR REPLACE FUNCTION public.admin_delist(p_symbol TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_symbol TEXT := upper(btrim(p_symbol));
  v_price  NUMERIC;
  v_n      INTEGER;
BEGIN
  PERFORM public._require_admin();
  -- Orders before the stock and the portfolios: the same lock order as fill_pending_orders.
  UPDATE public.pending_orders SET status = 'cancelled', reason = 'The stock was delisted.', settled_at = now() WHERE status = 'pending' AND symbol = v_symbol;
  SELECT s.price INTO v_price FROM public.stocks s WHERE s.symbol = v_symbol FOR UPDATE;
  IF coalesce(v_price, 0) <= 0 THEN RAISE EXCEPTION 'There is no last price for %.', v_symbol; END IF;
  IF EXISTS (SELECT 1 FROM public.stock_splits WHERE symbol = v_symbol AND applied_at IS NULL) THEN RAISE EXCEPTION '% has a reverse split in progress. Try again after it finishes.', v_symbol; END IF;
  v_n := public._close_all(v_symbol, v_price, 'Delisted: closed at the last known price');
  PERFORM public._retire(v_symbol);
  RETURN v_n;
END $$;

-- Hides a notice or, with p_pay, pays a dividend that was held for looking too large (on the next price pass).
CREATE OR REPLACE FUNCTION public.admin_settle_event(p_symbol TEXT, p_type TEXT, p_date DATE, p_pay BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  UPDATE public.company_events SET status = CASE WHEN p_pay AND type = 'DIVIDEND' THEN 'approved' ELSE 'dismissed' END
    WHERE symbol = p_symbol AND type = p_type AND event_date = p_date AND status IN ('new', 'held');
END $$;

-- ── Who may call what ─────────────────────────────────────────
DO $$
DECLARE f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = ANY (ARRAY[
    '_today', '_is_over', '_holders', '_shares', '_opened_since', '_replay', '_close_all', '_retire', '_correct',
    'save_company_events', 'pay_dividends', 'apply_due_mergers', 'extra_symbols', 'trades_to_check', 'apply_checked_prices',
    'admin_correct_trade', 'admin_correct_prices', 'admin_team_trades', 'admin_trades_to_review', 'admin_company_events', 'admin_add_merger', 'admin_cancel_merger', 'admin_delist', 'admin_settle_event'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.admin_correct_trade(BIGINT, NUMERIC, BOOLEAN, TEXT), public.admin_correct_prices(UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, NUMERIC, TEXT, BOOLEAN),
  public.admin_team_trades(UUID), public.admin_trades_to_review(UUID), public.admin_company_events(), public.admin_add_merger(TEXT, TEXT, NUMERIC, NUMERIC, DATE, TEXT),
  public.admin_cancel_merger(BIGINT), public.admin_delist(TEXT), public.admin_settle_event(TEXT, TEXT, DATE, BOOLEAN) TO authenticated;

COMMIT;
