-- Server-side trading, teams and competition rules.
--
-- Order: 20261224_01_price_updater.sql, this file, start scripts/price_updater.py, deploy the app,
-- then 20261224_03_lock_browser_access.sql. This file is additive: the old site keeps working.
--
-- Rules
--   * Market open: trades fill at the current price. Closed: they wait and fill at the next opening price.
--   * No borrowing: longs + shorts can't exceed the portfolio's value when a trade opens a position.
--   * Shorts are closed automatically once they are worth more than the portfolio.
--   * Reverse splits: trading in the stock pauses for that trading day at its old price. Shares are recalculated after the close.
--   * Teams have 1 or 2 people and one shared portfolio, which can't be reset. The main game can be.
--   * Competitions have a minimum stock price and market cap for opening or adding to a position. Closing is always allowed.
--   * Ranking: portfolio value, then win rate (share of closed trades that made money), then number of winning trades.
-- 20261225_01_company_events_and_checks.sql adds dividends, mergers, delistings and the nightly price check.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.price_feed_status') IS NULL THEN
    RAISE EXCEPTION 'Run 20261224_01_price_updater.sql first';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type = 'uuid'
        AND (table_name, column_name) IN (('game_state', 'uid'), ('competitions', 'id'))) <> 2 THEN
    RAISE EXCEPTION 'Unexpected schema: game_state and competitions must use UUID keys';
  END IF;
END $$;

-- ── Tables ────────────────────────────────────────────────────
ALTER TABLE public.competitions ADD COLUMN IF NOT EXISTS min_price      NUMERIC NOT NULL DEFAULT 2;
ALTER TABLE public.competitions ADD COLUMN IF NOT EXISTS min_market_cap NUMERIC NOT NULL DEFAULT 30000000;
-- Older copies of the schema may lack it.
ALTER TABLE public.stocks ADD COLUMN IF NOT EXISTS market_cap NUMERIC;

-- Browsers never read teams directly: my_team() and get_team_leaderboard() return only what is allowed.
CREATE TABLE IF NOT EXISTS public.competition_teams (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID        NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name           TEXT        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  cash           NUMERIC     NOT NULL,
  holdings       JSONB       NOT NULL DEFAULT '{}',
  total_value    NUMERIC     NOT NULL,
  starting_cash  NUMERIC     NOT NULL,            -- the trade log is replayed from here
  closed_trades  INTEGER     NOT NULL DEFAULT 0,  -- sells and covers
  winning_trades INTEGER     NOT NULL DEFAULT 0,  -- those that made money
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_name  ON public.competition_teams (competition_id, lower(btrim(name)));
CREATE INDEX        IF NOT EXISTS idx_teams_value ON public.competition_teams (competition_id, total_value DESC);

-- Filled from the sign-up form. uid is set when someone logs in with that email, after confirming it.
CREATE TABLE IF NOT EXISTS public.team_members (
  team_id        UUID     NOT NULL REFERENCES public.competition_teams(id) ON DELETE CASCADE,
  slot           SMALLINT NOT NULL CHECK (slot IN (1, 2)),  -- at most two people
  competition_id UUID     NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  full_name      TEXT     NOT NULL,
  email          TEXT     NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  uid            UUID     REFERENCES auth.users(id) ON DELETE SET NULL,
  joined_at      TIMESTAMPTZ,
  PRIMARY KEY (team_id, slot),
  UNIQUE (competition_id, email),
  UNIQUE (competition_id, uid)
);
CREATE INDEX IF NOT EXISTS idx_team_members_uid    ON public.team_members (uid);
CREATE INDEX IF NOT EXISTS idx_team_members_unlinked ON public.team_members (email) WHERE uid IS NULL;

-- A row belongs to a player (main game) or a team (competition), never both.
CREATE TABLE IF NOT EXISTS public.portfolio_log (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uid               UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id           UUID        REFERENCES public.competition_teams(id) ON DELETE CASCADE,
  type              TEXT        NOT NULL CHECK (type IN ('BUY', 'SELL', 'SHORT', 'COVER', 'SPLIT', 'DIVIDEND', 'MERGER', 'WRITEOFF', 'RESET')),
  symbol            TEXT,
  name              TEXT,
  shares            NUMERIC,
  price             NUMERIC,
  total             NUMERIC,
  cash_after        NUMERIC,
  total_value_after NUMERIC,
  request_id        UUID,
  actor_uid         UUID,       -- who did it; NULL when the system did
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_short          BOOLEAN     NOT NULL DEFAULT false,
  realized          NUMERIC,     -- sells and covers: profit or loss
  ratio_new         NUMERIC,     -- splits and mergers: new shares for ratio_old old ones
  ratio_old         NUMERIC,
  cash_each         NUMERIC,     -- mergers: cash per old share
  to_symbol         TEXT,        -- mergers: the new company
  price_time        TIMESTAMPTZ, -- the moment whose market price applies; NULL when the price is not a market price
  at_open           BOOLEAN     NOT NULL DEFAULT false,  -- filled at the opening price
  first_price       NUMERIC,     -- the price before it was checked or corrected
  checked_at        TIMESTAMPTZ, -- when the nightly check looked at it
  review_price      NUMERIC,     -- a checked price too different to use without an admin looking at it
  corrected_at      TIMESTAMPTZ, -- an admin set the price or cancelled it; the nightly check leaves it alone
  voided            BOOLEAN     NOT NULL DEFAULT false,
  CHECK ((uid IS NULL) <> (team_id IS NULL)),
  CHECK (type IN ('RESET', 'SPLIT', 'MERGER', 'WRITEOFF') OR (symbol IS NOT NULL AND (shares > 0 OR type = 'DIVIDEND' AND shares = 0) AND price > 0 AND total IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_portfolio_log_request ON public.portfolio_log (actor_uid, request_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_log_uid  ON public.portfolio_log (uid, id DESC);
CREATE INDEX IF NOT EXISTS idx_portfolio_log_team ON public.portfolio_log (team_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_portfolio_log_unchecked ON public.portfolio_log (id) WHERE team_id IS NOT NULL AND price_time IS NOT NULL AND checked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.pending_orders (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uid        UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id    UUID        REFERENCES public.competition_teams(id) ON DELETE CASCADE,
  placed_by  UUID        NOT NULL,
  type       TEXT        NOT NULL CHECK (type IN ('BUY', 'SELL', 'SHORT', 'COVER')),
  symbol     TEXT        NOT NULL,
  shares     INTEGER     NOT NULL CHECK (shares > 0),
  request_id UUID        NOT NULL,
  status     TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'filled', 'rejected', 'cancelled')),
  reason     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at TIMESTAMPTZ,
  CHECK ((uid IS NULL) <> (team_id IS NULL)),
  UNIQUE (placed_by, request_id)
);
CREATE INDEX IF NOT EXISTS idx_pending_orders_open ON public.pending_orders (id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_pending_orders_uid  ON public.pending_orders (uid, id DESC);
CREATE INDEX IF NOT EXISTS idx_pending_orders_team ON public.pending_orders (team_id, id DESC);

CREATE TABLE IF NOT EXISTS public.stock_splits (
  symbol     TEXT        NOT NULL,
  split_date DATE        NOT NULL,
  new_shares NUMERIC     NOT NULL CHECK (new_shares > 0),
  old_shares NUMERIC     NOT NULL CHECK (old_shares > 0),
  halt_day   DATE,        -- reverse splits: the trading day the stock is paused
  applied_at TIMESTAMPTZ, -- NULL while paused
  PRIMARY KEY (symbol, split_date)
);

ALTER TABLE public.competition_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_log     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_orders    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_splits      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.competition_teams, public.team_members, public.portfolio_log, public.pending_orders, public.stock_splits
  FROM anon, authenticated;
GRANT SELECT ON public.portfolio_log, public.pending_orders TO authenticated;

CREATE OR REPLACE FUNCTION public.is_my_team(p_team UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.team_members WHERE team_id = p_team AND uid = auth.uid());
$$;
DROP POLICY IF EXISTS "Read own or team log" ON public.portfolio_log;
CREATE POLICY "Read own or team log" ON public.portfolio_log FOR SELECT TO authenticated
  USING (uid = auth.uid() OR (team_id IS NOT NULL AND public.is_my_team(team_id)));
DROP POLICY IF EXISTS "Read own or team orders" ON public.pending_orders;
CREATE POLICY "Read own or team orders" ON public.pending_orders FOR SELECT TO authenticated
  USING (uid = auth.uid() OR (team_id IS NOT NULL AND public.is_my_team(team_id)));

-- ── Internal helpers (not callable from the browser) ──────────
CREATE OR REPLACE FUNCTION public._require_player()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please log in to trade.'; END IF;
  IF EXISTS (SELECT 1 FROM public.banned_users WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'Your account cannot use the simulator.';
  END IF;
  RETURN v_uid;
END $$;

CREATE OR REPLACE FUNCTION public._require_admin()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Admins only.'; END IF;
END $$;

-- One position's worth. No price: use its average cost. Old rows may store a bare share count instead of an object.
-- No SET clause here, so Postgres can inline it when valuing thousands of portfolios.
CREATE OR REPLACE FUNCTION public._worth(p_position JSONB, p_price NUMERIC)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE jsonb_typeof(p_position)
    WHEN 'number' THEN (p_position #>> '{}')::NUMERIC * coalesce(p_price, 0)
    WHEN 'object' THEN coalesce((p_position ->> 'shares')::NUMERIC, 0)
                       * coalesce(p_price, (p_position ->> 'avgCost')::NUMERIC, (p_position ->> 'avgShortPrice')::NUMERIC, 0)
    ELSE 0 END
$$;

CREATE OR REPLACE FUNCTION public._positions(p_holdings JSONB, OUT longs NUMERIC, OUT shorts NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(sum(public._worth(e.value, s.price)) FILTER (WHERE left(e.key, 6) <> 'SHORT:'), 0),
         coalesce(sum(public._worth(e.value, s.price)) FILTER (WHERE left(e.key, 6) = 'SHORT:'), 0)
  FROM jsonb_each(coalesce(p_holdings, '{}'::JSONB)) e
  LEFT JOIN public.stocks s ON s.symbol = CASE WHEN left(e.key, 6) = 'SHORT:' THEN substr(e.key, 7) ELSE e.key END
$$;

-- Every portfolio in play with holdings, valued at current prices. part splits them into 10 groups.
CREATE OR REPLACE VIEW public._portfolio_worth AS
  SELECT x.uid, x.team_id, x.part, x.updated_at, x.cash,
    coalesce(sum(public._worth(e.value, s.price)) FILTER (WHERE left(e.key, 6) <> 'SHORT:'), 0) AS longs,
    coalesce(sum(public._worth(e.value, s.price)) FILTER (WHERE left(e.key, 6) = 'SHORT:'), 0) AS shorts
  FROM (
    SELECT g.uid, NULL::UUID AS team_id, abs(hashtext(g.uid::TEXT) % 10) AS part, g.updated_at, g.cash, g.holdings
      FROM public.game_state g WHERE g.holdings <> '{}'
    UNION ALL
    SELECT NULL, t.id, abs(hashtext(t.id::TEXT) % 10), t.updated_at, t.cash, t.holdings
      FROM public.competition_teams t JOIN public.competitions c ON c.id = t.competition_id
      WHERE t.holdings <> '{}' AND lower(c.status) NOT IN ('ended', 'completed', 'closed') AND c.end_date >= (now() AT TIME ZONE 'America/New_York')::DATE
  ) x
  CROSS JOIN LATERAL jsonb_each(x.holdings) e
  LEFT JOIN public.stocks s ON s.symbol = CASE WHEN left(e.key, 6) = 'SHORT:' THEN substr(e.key, 7) ELSE e.key END
  GROUP BY x.uid, x.team_id, x.part, x.updated_at, x.cash;
REVOKE ALL ON public._portfolio_worth FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._portfolio_value(p_cash NUMERIC, p_holdings JSONB)
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT round(p_cash + p.longs - p.shorts, 2) FROM public._positions(p_holdings) p
$$;

-- open:    prices are fresh, trade now.
-- opening: the first prices of the day are still being fetched, so orders wait a moment.
-- closed:  orders wait for the next opening price.
-- stale:   the market is open but the updater has stopped; no trading.
-- trade_day is the day an order placed now would fill (NULL for a few minutes after the close).
CREATE OR REPLACE FUNCTION public.market_status(OUT state TEXT, OUT trade_day DATE, OUT session_open TIMESTAMPTZ, OUT session_close TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_last TIMESTAMPTZ;
BEGIN
  SELECT f.session_open, f.session_close, f.last_success_at INTO session_open, session_close, v_last FROM public.price_feed_status f;
  IF session_open IS NULL OR now() >= session_close THEN
    state := 'closed';
  ELSE
    trade_day := (session_open AT TIME ZONE 'America/New_York')::DATE;
    IF now() < session_open THEN state := 'closed';
    ELSIF v_last IS NULL OR v_last < session_open THEN
      state := CASE WHEN now() < session_open + INTERVAL '15 minutes' THEN 'opening' ELSE 'stale' END;
    ELSE state := CASE WHEN v_last < now() - INTERVAL '15 minutes' THEN 'stale' ELSE 'open' END;
    END IF;
  END IF;
END $$;

-- Locks one portfolio. A second trade on it waits here, then sees the updated balance.
CREATE OR REPLACE FUNCTION public._lock_portfolio(p_uid UUID, p_team UUID, OUT cash NUMERIC, OUT holdings JSONB)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_team IS NULL THEN
    SELECT g.cash, coalesce(g.holdings, '{}') INTO cash, holdings FROM public.game_state g WHERE g.uid = p_uid FOR UPDATE;
  ELSE
    SELECT t.cash, t.holdings INTO cash, holdings FROM public.competition_teams t WHERE t.id = p_team FOR UPDATE;
  END IF;
  IF cash IS NULL THEN RAISE EXCEPTION 'Portfolio not found.'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public._save_portfolio(p_uid UUID, p_team UUID, p_cash NUMERIC, p_holdings JSONB)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_total NUMERIC := public._portfolio_value(p_cash, p_holdings);
BEGIN
  IF p_team IS NULL THEN
    UPDATE public.game_state SET cash = p_cash, holdings = p_holdings, total_value = v_total, updated_at = now() WHERE uid = p_uid;
  ELSE
    UPDATE public.competition_teams SET cash = p_cash, holdings = p_holdings, total_value = v_total, updated_at = now() WHERE id = p_team;
  END IF;
  RETURN v_total;
END $$;

-- What one log entry does to a portfolio. The only place that arithmetic lives, so replaying a team's log
-- after a price is corrected gives exactly what trading at the right price would have given.
CREATE OR REPLACE FUNCTION public._step(INOUT cash NUMERIC, INOUT holdings JSONB, INOUT shares NUMERIC, p_type TEXT, p_symbol TEXT, p_short BOOLEAN, p_price NUMERIC,
                                        p_new NUMERIC, p_old NUMERIC, p_cash_each NUMERIC, p_to TEXT, OUT total NUMERIC, OUT realized NUMERIC)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v_pre  TEXT    := CASE WHEN p_short THEN 'SHORT:' ELSE '' END;
  v_avgk TEXT    := CASE WHEN p_short THEN 'avgShortPrice' ELSE 'avgCost' END;
  v_sign INTEGER := CASE WHEN p_short THEN -1 ELSE 1 END;
  v_pos  JSONB   := holdings -> (v_pre || p_symbol);
  v_have NUMERIC := coalesce(CASE jsonb_typeof(v_pos) WHEN 'number' THEN (v_pos #>> '{}')::NUMERIC WHEN 'object' THEN (v_pos ->> 'shares')::NUMERIC END, 0);
  v_avg  NUMERIC := coalesce(CASE WHEN jsonb_typeof(v_pos) = 'object' THEN (v_pos ->> v_avgk)::NUMERIC END, 0);
  v_key  TEXT    := v_pre || p_symbol;
  v_exact NUMERIC;
  v_had   NUMERIC;
BEGIN
  IF p_type IN ('BUY', 'SHORT') THEN
    total  := p_price * shares;
    cash   := cash - v_sign * total;
    v_avg  := round((v_have * v_avg + total) / (v_have + shares), 6);
    v_have := v_have + shares;
  ELSIF p_type IN ('SELL', 'COVER') THEN
    IF v_have < shares THEN
      RAISE EXCEPTION '%', CASE WHEN p_type = 'SELL' THEN 'Insufficient shares to sell.' ELSE 'No short position that large to cover.' END;
    END IF;
    total    := p_price * shares;
    cash     := cash + v_sign * total;
    realized := round(v_sign * (p_price - v_avg) * shares, 2);
    v_have   := v_have - shares;
  ELSIF p_type = 'DIVIDEND' THEN
    total := v_sign * round(shares * p_price, 2);
    cash  := cash + total;
    RETURN;
  ELSIF p_type = 'WRITEOFF' THEN  -- a portfolio can never owe money
    total := greatest(-cash, 0);
    cash  := cash + total;
    RETURN;
  ELSIF p_type IN ('SPLIT', 'MERGER') THEN
    -- Whole shares are kept and fractions are paid in cash.
    v_exact := v_have * p_new / p_old;
    shares  := trunc(v_exact);
    total   := v_sign * round((v_exact - shares) * coalesce(p_price, 0) + v_have * coalesce(p_cash_each, 0), 2);
    cash    := cash + total;
    v_avg   := round(greatest(v_avg - coalesce(p_cash_each, 0), 0) * p_old / p_new, 6);
    v_have  := shares;
    IF p_type = 'MERGER' THEN
      holdings := holdings - v_key;
      v_key    := v_pre || p_to;
      v_pos    := holdings -> v_key;
      v_had    := coalesce((v_pos ->> 'shares')::NUMERIC, 0);
      IF v_had + v_have > 0 THEN v_avg := round((v_had * coalesce((v_pos ->> v_avgk)::NUMERIC, 0) + v_have * v_avg) / (v_had + v_have), 6); END IF;
      v_have   := v_had + v_have;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown log entry %', p_type;
  END IF;
  IF v_have = 0 THEN holdings := holdings - v_key;
  ELSE holdings := jsonb_set(holdings, ARRAY[v_key], jsonb_build_object('shares', v_have, v_avgk, v_avg));
  END IF;
END $$;

-- Applies one entry to a portfolio and logs it. Every change to a portfolio except a reset goes through here.
CREATE OR REPLACE FUNCTION public._record(p_entry public.portfolio_log)
RETURNS public.portfolio_log LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_p RECORD;
  v_s RECORD;
BEGIN
  SELECT * INTO v_p FROM public._lock_portfolio(p_entry.uid, p_entry.team_id);
  p_entry.is_short := coalesce(p_entry.is_short, false) OR p_entry.type IN ('SHORT', 'COVER');
  SELECT * INTO v_s FROM public._step(v_p.cash, v_p.holdings, p_entry.shares, p_entry.type, p_entry.symbol, p_entry.is_short, p_entry.price,
                                      p_entry.ratio_new, p_entry.ratio_old, p_entry.cash_each, p_entry.to_symbol);
  INSERT INTO public.portfolio_log (uid, team_id, type, symbol, name, shares, price, total, cash_after, total_value_after, request_id, actor_uid, note,
                                    is_short, realized, ratio_new, ratio_old, cash_each, to_symbol, price_time, at_open)
    VALUES (p_entry.uid, p_entry.team_id, p_entry.type, p_entry.symbol, (SELECT s.name FROM public.stocks s WHERE s.symbol = p_entry.symbol),
            v_s.shares, p_entry.price, v_s.total, v_s.cash, public._save_portfolio(p_entry.uid, p_entry.team_id, v_s.cash, v_s.holdings),
            p_entry.request_id, p_entry.actor_uid, p_entry.note, p_entry.is_short, v_s.realized, p_entry.ratio_new, p_entry.ratio_old,
            p_entry.cash_each, p_entry.to_symbol, p_entry.price_time, coalesce(p_entry.at_open, false))
    RETURNING * INTO p_entry;
  IF p_entry.team_id IS NOT NULL AND p_entry.realized IS NOT NULL THEN
    UPDATE public.competition_teams SET closed_trades = closed_trades + 1, winning_trades = winning_trades + (p_entry.realized > 0)::INTEGER WHERE id = p_entry.team_id;
  END IF;
  RETURN p_entry;
END $$;

-- Raises an error if this team's competition doesn't allow opening a position in the stock.
CREATE OR REPLACE FUNCTION public._check_minimums(p_team UUID, p_symbol TEXT, p_price NUMERIC)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r RECORD;
BEGIN
  SELECT c.min_price, c.min_market_cap, s.market_cap INTO r
    FROM public.competition_teams t JOIN public.competitions c ON c.id = t.competition_id, public.stocks s WHERE t.id = p_team AND s.symbol = p_symbol;
  IF p_price < r.min_price THEN
    RAISE EXCEPTION '% is under $%, the lowest stock price allowed in this competition. You can still close a position in it.', p_symbol, to_char(r.min_price, 'FM999,990.00');
  ELSIF r.min_market_cap > 0 AND coalesce(r.market_cap, 0) < r.min_market_cap THEN
    RAISE EXCEPTION '% is too small for this competition: its market cap must be at least $% million. You can still close a position in it.', p_symbol, trim_scale(round(r.min_market_cap / 1000000, 2));
  END IF;
END $$;

-- A trade, with its money checks. p_forced skips them (automatic closing).
-- p_price_time: the moment whose market price applies. The nightly check compares against it.
CREATE OR REPLACE FUNCTION public._apply_trade(p_uid UUID, p_team UUID, p_type TEXT, p_symbol TEXT, p_shares NUMERIC, p_price NUMERIC,
                                               p_actor UUID, p_request UUID, p_note TEXT DEFAULT NULL, p_forced BOOLEAN DEFAULT false,
                                               p_price_time TIMESTAMPTZ DEFAULT now(), p_at_open BOOLEAN DEFAULT false)
RETURNS public.portfolio_log LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_p     RECORD;
  v_e     public.portfolio_log%ROWTYPE;
  v_cost  NUMERIC := p_price * p_shares;
  v_power NUMERIC;
BEGIN
  IF p_price IS NULL OR p_price <= 0 THEN RAISE EXCEPTION 'Market data unavailable.'; END IF;
  SELECT * INTO v_p FROM public._lock_portfolio(p_uid, p_team);
  IF p_type IN ('BUY', 'SHORT') THEN
    IF p_team IS NOT NULL THEN PERFORM public._check_minimums(p_team, p_symbol, p_price); END IF;
    -- longs + shorts <= cash + longs - shorts is the same as shorts * 2 <= cash.
    -- Money from short sales therefore can't be spent, and a new short uses up its own value.
    SELECT v_p.cash - 2 * p.shorts INTO v_power FROM public._positions(v_p.holdings) p;
    IF v_cost > v_power THEN
      RAISE EXCEPTION 'Not enough buying power. This order needs $% and you can use $%.',
        to_char(v_cost, 'FM999,999,999,990.00'), to_char(greatest(floor(v_power * 100) / 100, 0), 'FM999,999,999,990.00');
    END IF;
  ELSIF p_type = 'COVER' AND v_cost > v_p.cash AND NOT p_forced
    AND p_shares <= coalesce((v_p.holdings -> ('SHORT:' || p_symbol) ->> 'shares')::NUMERIC, 0) THEN
    RAISE EXCEPTION 'Insufficient cash to cover. Sell something first.';
  END IF;
  v_e.uid := CASE WHEN p_team IS NULL THEN p_uid END; v_e.team_id := p_team; v_e.type := p_type; v_e.symbol := p_symbol; v_e.shares := p_shares; v_e.price := p_price;
  v_e.actor_uid := p_actor; v_e.request_id := p_request; v_e.note := p_note; v_e.price_time := p_price_time; v_e.at_open := p_at_open;
  RETURN public._record(v_e);
END $$;

-- ── Player functions ──────────────────────────────────────────
-- p_request_id: a UUID made by the browser per order. Sending the same one again returns the first result.
-- Returns {status: 'filled' | 'pending', trade | order, cash, holdings, total_value}.
CREATE OR REPLACE FUNCTION public.place_trade(p_type TEXT, p_symbol TEXT, p_shares INTEGER, p_request_id UUID, p_competition_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid   UUID := public._require_player();
  v_team  UUID;
  v_comp  public.competitions%ROWTYPE;
  v_stock public.stocks%ROWTYPE;
  v_mkt   RECORD;
  v_log   public.portfolio_log%ROWTYPE;
  v_order public.pending_orders%ROWTYPE;
  v_p     RECORD;
  v_day   DATE;
BEGIN
  IF p_type IS NULL OR p_type NOT IN ('BUY', 'SELL', 'SHORT', 'COVER') THEN RAISE EXCEPTION 'Unknown trade type.'; END IF;
  IF p_shares IS NULL OR p_shares <= 0 THEN RAISE EXCEPTION 'Enter a valid number of shares.'; END IF;
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'Missing request id.'; END IF;

  IF p_competition_id IS NULL THEN
    INSERT INTO public.game_state (uid) VALUES (v_uid) ON CONFLICT (uid) DO NOTHING;
  ELSE
    SELECT m.team_id INTO v_team FROM public.team_members m WHERE m.uid = v_uid AND m.competition_id = p_competition_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'You are not on a team in this competition.'; END IF;
  END IF;

  -- Taken before the portfolio lock, so a stock split can't happen halfway through this trade.
  SELECT * INTO v_stock FROM public.stocks s WHERE s.symbol = p_symbol FOR KEY SHARE;
  PERFORM public._lock_portfolio(v_uid, v_team);

  -- Already processed (for example, the browser timed out and tried again).
  SELECT * INTO v_log FROM public.portfolio_log l WHERE l.actor_uid = v_uid AND l.request_id = p_request_id;
  SELECT * INTO v_order FROM public.pending_orders o WHERE o.placed_by = v_uid AND o.request_id = p_request_id;
  IF v_log.id IS NULL AND v_order.id IS NULL THEN
    IF v_stock.price IS NULL OR v_stock.price <= 0 THEN RAISE EXCEPTION 'Market data unavailable.'; END IF;
    IF p_type IN ('BUY', 'SHORT') AND NOT (v_stock.is_active AND v_stock.is_tradable) THEN
      RAISE EXCEPTION '% is not available to buy or short.', p_symbol;
    END IF;

    -- An inactive stock gets no more prices, so its pause would never end.
    IF v_stock.is_active AND EXISTS (SELECT 1 FROM public.stock_splits x WHERE x.symbol = p_symbol AND x.applied_at IS NULL) THEN
      RAISE EXCEPTION '% had a reverse split, so trading in it is paused today. Your shares will be recalculated after the market closes.', p_symbol;
    END IF;

    IF v_team IS NOT NULL AND p_type IN ('BUY', 'SHORT') THEN PERFORM public._check_minimums(v_team, p_symbol, v_stock.price); END IF;

    SELECT * INTO v_mkt FROM public.market_status();
    v_day := coalesce(v_mkt.trade_day, (now() AT TIME ZONE 'America/New_York')::DATE + 1);
    IF p_competition_id IS NOT NULL THEN
      SELECT * INTO v_comp FROM public.competitions WHERE id = p_competition_id;
      IF v_day > v_comp.end_date OR lower(v_comp.status) IN ('ended', 'completed', 'closed') THEN
        RAISE EXCEPTION 'This competition has ended — trading is closed.';
      ELSIF v_day < v_comp.start_date THEN
        RAISE EXCEPTION 'Trading opens %.', to_char(v_comp.start_date, 'FMMonth FMDD, YYYY');
      END IF;
    END IF;

    IF v_mkt.state = 'stale' THEN
      RAISE EXCEPTION 'Prices are delayed right now, so trading is paused. Please try again soon.';
    ELSIF v_mkt.state = 'open' THEN
      v_log := public._apply_trade(v_uid, v_team, p_type, p_symbol, p_shares, v_stock.price, v_uid, p_request_id);
    ELSE
      IF (SELECT count(*) FROM public.pending_orders o WHERE o.status = 'pending'
          AND CASE WHEN v_team IS NULL THEN o.uid = v_uid ELSE o.team_id = v_team END) >= 50 THEN
        RAISE EXCEPTION 'You already have 50 waiting orders. Cancel one first.';
      END IF;
      INSERT INTO public.pending_orders (uid, team_id, placed_by, type, symbol, shares, request_id)
        VALUES (CASE WHEN v_team IS NULL THEN v_uid END, v_team, v_uid, p_type, p_symbol, p_shares, p_request_id)
        RETURNING * INTO v_order;
    END IF;
  ELSIF (coalesce(v_log.type, v_order.type), coalesce(v_log.symbol, v_order.symbol), coalesce(v_log.shares, v_order.shares), coalesce(v_log.team_id, v_order.team_id))
        IS DISTINCT FROM (p_type, p_symbol, p_shares::NUMERIC, v_team) THEN
    RAISE EXCEPTION 'This request id was already used for a different trade.';
  END IF;

  SELECT * INTO v_p FROM public._lock_portfolio(v_uid, v_team);
  RETURN jsonb_build_object('status', CASE WHEN v_log.id IS NULL THEN 'pending' ELSE 'filled' END,
    'trade', CASE WHEN v_log.id IS NOT NULL THEN to_jsonb(v_log) END, 'order', CASE WHEN v_order.id IS NOT NULL THEN to_jsonb(v_order) END,
    'cash', v_p.cash, 'holdings', v_p.holdings, 'total_value', public._portfolio_value(v_p.cash, v_p.holdings));
END $$;

CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid   UUID := public._require_player();
  v_order public.pending_orders%ROWTYPE;
  v_mkt   RECORD;
BEGIN
  SELECT * INTO v_order FROM public.pending_orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL OR NOT (v_order.uid IS NOT DISTINCT FROM v_uid OR public.is_my_team(v_order.team_id)) THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'pending' THEN RAISE EXCEPTION 'This order is already %.', v_order.status; END IF;
  SELECT * INTO v_mkt FROM public.market_status();
  IF now() >= v_mkt.session_open AND now() < v_mkt.session_close THEN
    RAISE EXCEPTION 'The market has opened, so this order can no longer be cancelled.';
  END IF;
  UPDATE public.pending_orders SET status = 'cancelled', reason = 'Cancelled by you or your teammate.', settled_at = now() WHERE id = p_order_id;
END $$;

CREATE OR REPLACE FUNCTION public.ensure_game_state()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.game_state (uid) VALUES (public._require_player()) ON CONFLICT (uid) DO NOTHING;
END $$;

-- Main game only. A competition portfolio can't be reset.
DROP FUNCTION IF EXISTS public._reset(UUID, UUID, NUMERIC);
CREATE OR REPLACE FUNCTION public._reset(p_uid UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Orders before the portfolio: the same lock order as fill_pending_orders.
  UPDATE public.pending_orders SET status = 'cancelled', reason = 'The portfolio was reset.', settled_at = now() WHERE status = 'pending' AND uid = p_uid;
  PERFORM public._lock_portfolio(p_uid, NULL);
  INSERT INTO public.portfolio_log (uid, type, cash_after, total_value_after, actor_uid)
    VALUES (p_uid, 'RESET', 100000, public._save_portfolio(p_uid, NULL, 100000, '{}'), auth.uid());
END $$;

DROP FUNCTION IF EXISTS public.reset_portfolio(UUID);
CREATE OR REPLACE FUNCTION public.reset_portfolio()
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT public._reset(public._require_player()) $$;

-- Links the caller to the team their confirmed email was signed up with, then returns that team.
CREATE OR REPLACE FUNCTION public.my_team(p_competition_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid UUID := public._require_player();
BEGIN
  UPDATE public.team_members m SET uid = v_uid, joined_at = now()
    FROM auth.users u
    WHERE u.id = v_uid AND u.email_confirmed_at IS NOT NULL AND m.email = lower(u.email)
      AND m.uid IS NULL AND m.competition_id = p_competition_id
      AND NOT EXISTS (SELECT 1 FROM public.team_members x WHERE x.competition_id = p_competition_id AND x.uid = v_uid);
  RETURN (
    SELECT jsonb_build_object('id', t.id, 'name', t.name, 'cash', t.cash, 'holdings', t.holdings, 'total_value', t.total_value,
      'closed_trades', t.closed_trades, 'winning_trades', t.winning_trades,
      'members', (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'joined', m.uid IS NOT NULL, 'me', m.uid IS NOT DISTINCT FROM v_uid) ORDER BY m.slot)
                  FROM public.team_members m WHERE m.team_id = t.id))
    FROM public.competition_teams t JOIN public.team_members me ON me.team_id = t.id
    WHERE me.uid = v_uid AND t.competition_id = p_competition_id);
END $$;

-- ── Leaderboards: team name, value and rank only ──────────────
-- The top 100, plus the caller's own row when it is lower. Ties go to win rate, then wins; the rest share a rank.
CREATE OR REPLACE FUNCTION public.get_team_leaderboard(p_competition_id UUID)
RETURNS TABLE (rank BIGINT, display_name TEXT, total_value NUMERIC, return_pct NUMERIC, is_mine BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (SELECT team_id FROM public.team_members WHERE uid = auth.uid() AND competition_id = p_competition_id),
  r AS (SELECT t.*, rank() OVER (ORDER BY t.total_value DESC, coalesce(t.winning_trades::NUMERIC / nullif(t.closed_trades, 0), 0) DESC, t.winning_trades DESC) AS pos
    FROM public.competition_teams t WHERE t.competition_id = p_competition_id)
  SELECT r.pos, r.name, r.total_value, round((r.total_value / c.starting_cash - 1) * 100, 2), coalesce(r.id = (SELECT team_id FROM mine), false)
  FROM r JOIN public.competitions c ON c.id = p_competition_id
  WHERE r.pos <= 100 OR r.id = (SELECT team_id FROM mine)
  ORDER BY r.pos, r.name LIMIT 200;
$$;

-- The main game has no teams, so players appear under a code instead of their name.
CREATE OR REPLACE FUNCTION public.get_practice_leaderboard()
RETURNS TABLE (rank BIGINT, display_name TEXT, total_value NUMERIC, return_pct NUMERIC, is_mine BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH r AS (SELECT g.uid, g.total_value, rank() OVER (ORDER BY g.total_value DESC) AS pos FROM public.game_state g)
  SELECT r.pos, 'Player ' || upper(left(md5(r.uid::TEXT), 6)), r.total_value, round((r.total_value / 100000 - 1) * 100, 2), coalesce(r.uid = auth.uid(), false)
  FROM r WHERE r.pos <= 100 OR r.uid = auth.uid() ORDER BY r.pos, r.uid LIMIT 200;
$$;

-- ── Admin functions ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_list_players()
RETURNS TABLE (uid UUID, display_name TEXT, photo_url TEXT, total_value NUMERIC, return_pct NUMERIC, updated_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  PERFORM public._require_admin();
  RETURN QUERY SELECT g.uid, coalesce(nullif(btrim(p.full_name), ''), 'Anonymous'), p.photo_url, g.total_value, round((g.total_value / 100000 - 1) * 100, 2), g.updated_at
    FROM public.game_state g LEFT JOIN public.profiles p ON p.id = g.uid ORDER BY g.total_value DESC LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.admin_reset_portfolio(p_uid UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  PERFORM public._reset(p_uid);
END $$;

DROP FUNCTION IF EXISTS public.admin_reset_team(UUID);

-- p_teams: [{"team": "Bulls", "members": [{"name": "Ana", "email": "ana@x.org"}]}]. One result per team; a bad team doesn't stop the rest.
CREATE OR REPLACE FUNCTION public.admin_import_teams(p_competition_id UUID, p_teams JSONB)
RETURNS TABLE (team TEXT, ok BOOLEAN, message TEXT) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_cash NUMERIC;
  v_id   UUID;
  t      JSONB;
  v_con  TEXT;
BEGIN
  PERFORM public._require_admin();
  SELECT c.starting_cash INTO v_cash FROM public.competitions c WHERE c.id = p_competition_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Competition not found.'; END IF;
  FOR t IN SELECT * FROM jsonb_array_elements(p_teams) LOOP
    team := btrim(coalesce(t ->> 'team', ''));
    BEGIN
      IF jsonb_array_length(t -> 'members') NOT BETWEEN 1 AND 2 THEN RAISE EXCEPTION 'A team needs 1 or 2 people.'; END IF;
      INSERT INTO public.competition_teams (competition_id, name, cash, total_value, starting_cash) VALUES (p_competition_id, team, v_cash, v_cash, v_cash) RETURNING id INTO v_id;
      INSERT INTO public.team_members (team_id, slot, competition_id, full_name, email, uid, joined_at)
        SELECT v_id, m.n, p_competition_id, btrim(m.v ->> 'name'), e.email, u.id, CASE WHEN u.id IS NOT NULL THEN now() END
        FROM jsonb_array_elements(t -> 'members') WITH ORDINALITY AS m(v, n)
        CROSS JOIN LATERAL (SELECT lower(btrim(coalesce(m.v ->> 'email', ''))) AS email) e
        LEFT JOIN auth.users u ON u.email = e.email AND u.email_confirmed_at IS NOT NULL;
      ok := true; message := 'Added';
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
        ok := false; message := CASE WHEN v_con = 'idx_teams_name' THEN 'That team name is taken.' ELSE 'Someone on this team is already on a team.' END;
      WHEN check_violation THEN ok := false; message := 'Check the team name (1-40 characters) and the emails.';
      WHEN not_null_violation THEN ok := false; message := 'A name or email is missing.';
      WHEN raise_exception THEN ok := false; message := SQLERRM;
    END;
    RETURN NEXT;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.admin_list_teams(p_competition_id UUID)
RETURNS TABLE (id UUID, name TEXT, total_value NUMERIC, closed_trades INTEGER, winning_trades INTEGER, members JSONB)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  PERFORM public._require_admin();
  RETURN QUERY SELECT t.id, t.name, t.total_value, t.closed_trades, t.winning_trades,
      (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'email', m.email, 'joined', m.uid IS NOT NULL) ORDER BY m.slot)
       FROM public.team_members m WHERE m.team_id = t.id)
    FROM public.competition_teams t WHERE t.competition_id = p_competition_id ORDER BY t.name;
END $$;

-- For fixing a mistake in the sign-up data: delete the team, then import it again.
CREATE OR REPLACE FUNCTION public.admin_delete_team(p_team_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  PERFORM public._lock_portfolio(NULL, p_team_id);
  IF EXISTS (SELECT 1 FROM public.portfolio_log WHERE team_id = p_team_id) THEN RAISE EXCEPTION 'This team has already traded, so it cannot be deleted.'; END IF;
  DELETE FROM public.competition_teams WHERE id = p_team_id;
END $$;

-- Active stocks that have not traded in the latest session, the ones players care about first.
CREATE OR REPLACE FUNCTION public.admin_stale_stocks()
RETURNS TABLE (symbol TEXT, name TEXT, price NUMERIC, last_traded_at TIMESTAMPTZ, has_price BOOLEAN, owners BIGINT, orders BIGINT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE v_since TIMESTAMPTZ;
BEGIN
  PERFORM public._require_admin();
  SELECT CASE WHEN now() >= f.session_open THEN f.session_open ELSE f.prev_open END INTO v_since FROM public.price_feed_status f;
  RETURN QUERY
  WITH held AS (
    SELECT regexp_replace(k, '^SHORT:', '') AS symbol, count(*) AS n
    FROM (SELECT jsonb_object_keys(holdings) AS k FROM public.game_state UNION ALL SELECT jsonb_object_keys(holdings) FROM public.competition_teams) x GROUP BY 1
  ), waiting AS (SELECT o.symbol, count(*) AS n FROM public.pending_orders o WHERE o.status = 'pending' GROUP BY 1)
  SELECT s.symbol, s.name, s.price, s.last_traded_at, s.is_tradable, coalesce(held.n, 0), coalesce(waiting.n, 0)
  FROM public.stocks s LEFT JOIN held ON held.symbol = s.symbol LEFT JOIN waiting ON waiting.symbol = s.symbol
  WHERE s.is_active AND (NOT s.is_tradable OR s.last_traded_at IS NULL OR s.last_traded_at < v_since)
  ORDER BY coalesce(held.n, 0) + coalesce(waiting.n, 0) DESC, s.last_traded_at NULLS FIRST, s.symbol;
END $$;

-- ── Called by the price updater (secret key only) ─────────────
-- Fills waiting orders whose stock has traded since the open. Call again until it returns 0.
CREATE OR REPLACE FUNCTION public.fill_pending_orders(p_open TIMESTAMPTZ, p_close TIMESTAMPTZ, p_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r       RECORD;
  v_price NUMERIC;
  v_n     INTEGER := 0;
BEGIN
  FOR r IN
    SELECT o.*, s.price, s.open_price, s.is_active AND s.is_tradable AS available, lower(c.status) IN ('ended', 'completed', 'closed') AS finished
    FROM public.pending_orders o JOIN public.stocks s ON s.symbol = o.symbol
    LEFT JOIN public.competition_teams t ON t.id = o.team_id LEFT JOIN public.competitions c ON c.id = t.competition_id
    WHERE o.status = 'pending' AND o.created_at < p_close
      AND (s.last_traded_at >= p_open OR NOT s.is_active)
    ORDER BY o.id LIMIT p_limit FOR UPDATE OF o
  LOOP
    v_n := v_n + 1;
    -- Orders placed after the open, while the first prices were loading, get the current price instead.
    v_price := CASE WHEN r.created_at < p_open AND r.available THEN coalesce(nullif(r.open_price, 0), r.price) ELSE r.price END;
    BEGIN
      IF r.finished THEN RAISE EXCEPTION 'The competition has ended.'; END IF;
      IF r.type IN ('BUY', 'SHORT') AND NOT r.available THEN RAISE EXCEPTION '% is not available to buy or short.', r.symbol; END IF;
      PERFORM public._apply_trade(r.uid, r.team_id, r.type, r.symbol, r.shares, v_price, r.placed_by, r.request_id,
        p_price_time => greatest(r.created_at, p_open), p_at_open => r.created_at < p_open AND r.available);
      UPDATE public.pending_orders SET status = 'filled', settled_at = now() WHERE id = r.id;
    EXCEPTION WHEN raise_exception THEN
      UPDATE public.pending_orders SET status = 'rejected', reason = SQLERRM, settled_at = now() WHERE id = r.id;
    END;
  END LOOP;
  RETURN v_n;
END $$;

-- After the close: whatever is left did not trade all day.
CREATE OR REPLACE FUNCTION public.cancel_unfilled_orders(p_close TIMESTAMPTZ)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n INTEGER;
BEGIN
  UPDATE public.pending_orders SET status = 'cancelled', reason = 'This stock did not trade that day.', settled_at = now()
    WHERE status = 'pending' AND created_at < p_close;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- Recalculates portfolio values, then closes all shorts of any portfolio they have outgrown.
-- p_part 0-9 does a tenth of them, so trades are only ever held up briefly. NULL does all.
CREATE OR REPLACE FUNCTION public.refresh_portfolios(p_part INTEGER DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r      RECORD;
  k      RECORD;
  v_p    RECORD;
  v_n    INTEGER := 0;
  v_e    public.portfolio_log%ROWTYPE;
  c_note CONSTANT TEXT := 'Closed automatically: losses on shorts passed the limit.';
BEGIN
  -- A trade made meanwhile changes updated_at. Its value is already right, so it is skipped.
  UPDATE public.game_state g SET total_value = round(w.cash + w.longs - w.shorts, 2)
    FROM public._portfolio_worth w
    WHERE w.uid = g.uid AND w.updated_at IS NOT DISTINCT FROM g.updated_at AND (p_part IS NULL OR w.part = p_part)
      AND g.total_value IS DISTINCT FROM round(w.cash + w.longs - w.shorts, 2);
  UPDATE public.competition_teams t SET total_value = round(w.cash + w.longs - w.shorts, 2)
    FROM public._portfolio_worth w
    WHERE w.team_id = t.id AND w.updated_at = t.updated_at AND (p_part IS NULL OR w.part = p_part)
      AND t.total_value IS DISTINCT FROM round(w.cash + w.longs - w.shorts, 2);

  FOR r IN SELECT w.uid, w.team_id AS team FROM public._portfolio_worth w
    WHERE (p_part IS NULL OR w.part = p_part) AND w.shorts > w.cash + w.longs - w.shorts
  LOOP
    SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team);
    CONTINUE WHEN (SELECT p.shorts <= v_p.cash + p.longs - p.shorts FROM public._positions(v_p.holdings) p);
    v_n := v_n + 1;
    -- Shorts first. Longs are sold only if the cash is not enough to pay for that.
    FOR k IN
      SELECT left(e.key, 6) = 'SHORT:' AS is_short, s.symbol, s.price, (e.value ->> 'shares')::NUMERIC AS shares
      FROM jsonb_each(v_p.holdings) e JOIN public.stocks s ON s.symbol = regexp_replace(e.key, '^SHORT:', '')
      WHERE jsonb_typeof(e.value) = 'object' AND s.price > 0 ORDER BY 1 DESC, s.price * (e.value ->> 'shares')::NUMERIC DESC
    LOOP
      SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team);
      EXIT WHEN NOT k.is_short AND v_p.cash >= 0;
      PERFORM public._apply_trade(r.uid, r.team, CASE WHEN k.is_short THEN 'COVER' ELSE 'SELL' END, k.symbol, k.shares, k.price, NULL, NULL, c_note, true);
    END LOOP;
    -- A portfolio can never owe money.
    SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team);
    IF v_p.cash < 0 THEN
      v_e.uid := r.uid; v_e.team_id := r.team; v_e.type := 'WRITEOFF'; v_e.note := 'Losses larger than the portfolio were written off.';
      PERFORM public._record(v_e);
    END IF;
  END LOOP;
  RETURN v_n;
END $$;

-- p_new_shares for p_old_shares: a 1-for-15 reverse split is (1, 15). p_price and p_prev_close are Yahoo's latest.
-- Yahoo's split date can be earlier than the day its price changes, so nothing happens ('waiting') until our
-- last price fits the split better than it fits no split. Whole shares are kept and fractions are paid in cash.
-- p_trade_day is the current trading day, or the next one once the market has closed. A reverse split first returns
-- 'halted': the updater must then keep the old price, so portfolio values stay right, and call again until a later trade day.
CREATE OR REPLACE FUNCTION public.apply_split(p_symbol TEXT, p_date DATE, p_new_shares NUMERIC, p_old_shares NUMERIC, p_price NUMERIC, p_prev_close NUMERIC, p_trade_day DATE)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_ratio NUMERIC := p_new_shares / p_old_shares;
  v_old   NUMERIC;
  v_move  NUMERIC;
  v_p     RECORD;
  r       RECORD;
  v_key   TEXT;
  v_had   NUMERIC;
  v_e     public.portfolio_log%ROWTYPE;
  v_split public.stock_splits%ROWTYPE;
BEGIN
  SELECT s.price INTO v_old FROM public.stocks s WHERE s.symbol = p_symbol FOR UPDATE;
  SELECT * INTO v_split FROM public.stock_splits WHERE symbol = p_symbol AND split_date = p_date;
  IF v_split.applied_at IS NOT NULL THEN RETURN 'already'; END IF;
  IF v_split.symbol IS NOT NULL THEN
    IF p_trade_day <= v_split.halt_day OR p_price IS NULL OR p_price <= 0 THEN RETURN 'halted'; END IF;
    UPDATE public.stock_splits SET applied_at = now() WHERE symbol = p_symbol AND split_date = p_date;
  ELSE
  -- Yahoo may correct a split's date while the stock is paused. It is still the same split.
  IF EXISTS (SELECT 1 FROM public.stock_splits WHERE symbol = p_symbol AND applied_at IS NULL) THEN RETURN 'halted'; END IF;
  IF v_old IS NULL OR v_old <= 0 OR p_price IS NULL OR p_price <= 0 OR v_ratio = 1 THEN RETURN 'waiting'; END IF;
  -- For small splits a normal day's move looks similar, so compare with yesterday's adjusted close instead.
  v_move := ln(v_old / CASE WHEN abs(ln(v_ratio)) < 0.4 THEN coalesce(p_prev_close, p_price) ELSE p_price END);
  IF abs(v_move - ln(v_ratio)) >= abs(v_move) THEN RETURN 'waiting'; END IF;

  INSERT INTO public.stock_splits (symbol, split_date, new_shares, old_shares, halt_day, applied_at)
    VALUES (p_symbol, p_date, p_new_shares, p_old_shares, CASE WHEN v_ratio < 1 THEN p_trade_day END, CASE WHEN v_ratio > 1 THEN now() END);
  UPDATE public.pending_orders SET status = 'cancelled', reason = 'The stock split, so share counts changed. Please order again.', settled_at = now()
    WHERE status = 'pending' AND symbol = p_symbol;
  IF v_ratio < 1 THEN RETURN 'halted'; END IF;
  END IF;

  UPDATE public.stocks SET price = p_price, close_price = p_prev_close WHERE symbol = p_symbol;

  FOR r IN SELECT uid, NULL::UUID AS team FROM public.game_state WHERE holdings ?| ARRAY[p_symbol, 'SHORT:' || p_symbol]
           UNION ALL SELECT NULL, t.id FROM public.competition_teams t JOIN public.competitions c ON c.id = t.competition_id
             WHERE t.holdings ?| ARRAY[p_symbol, 'SHORT:' || p_symbol]  -- finished competitions keep their final values
               AND lower(c.status) NOT IN ('ended', 'completed', 'closed') AND c.end_date >= (now() AT TIME ZONE 'America/New_York')::DATE
  LOOP
    FOREACH v_key IN ARRAY ARRAY[p_symbol, 'SHORT:' || p_symbol] LOOP
      SELECT * INTO v_p FROM public._lock_portfolio(r.uid, r.team);
      CONTINUE WHEN NOT v_p.holdings ? v_key;
      v_had   := CASE jsonb_typeof(v_p.holdings -> v_key) WHEN 'number' THEN (v_p.holdings ->> v_key)::NUMERIC ELSE (v_p.holdings -> v_key ->> 'shares')::NUMERIC END;
      v_e     := NULL;
      v_e.uid := r.uid; v_e.team_id := r.team; v_e.type := 'SPLIT'; v_e.symbol := p_symbol; v_e.is_short := v_key <> p_symbol; v_e.price := p_price;
      v_e.ratio_new := p_new_shares; v_e.ratio_old := p_old_shares;
      v_e     := public._record(v_e);
      UPDATE public.portfolio_log SET note = format('%s-for-%s split: %s shares became %s, %s in cash for the fraction',
        trim_scale(p_new_shares), trim_scale(p_old_shares), trim_scale(v_had), v_e.shares, v_e.total) WHERE id = v_e.id;
    END LOOP;
  END LOOP;
  RETURN 'applied';
END $$;

-- Paused splits, so the updater finishes them even after a restart or once Yahoo stops listing them.
CREATE OR REPLACE FUNCTION public.pending_splits()
RETURNS TABLE (symbol TEXT, split_date DATE, new_shares NUMERIC, old_shares NUMERIC) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT x.symbol, x.split_date, x.new_shares, x.old_shares FROM public.stock_splits x WHERE x.applied_at IS NULL
$$;

-- ── Who may call what ─────────────────────────────────────────
-- Supabase grants EXECUTE to anon and authenticated by default, so revoke by name.
DO $$
DECLARE f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = ANY (ARRAY[
    '_require_player', '_require_admin', '_worth', '_positions', '_portfolio_value', '_lock_portfolio', '_save_portfolio', '_step', '_record', '_check_minimums', '_apply_trade', '_reset',
    'fill_pending_orders', 'cancel_unfilled_orders', 'refresh_portfolios', 'apply_split', 'pending_splits',
    'is_my_team', 'market_status', 'place_trade', 'cancel_order', 'ensure_game_state', 'reset_portfolio', 'my_team', 'get_team_leaderboard', 'get_practice_leaderboard',
    'admin_list_players', 'admin_reset_portfolio', 'admin_import_teams', 'admin_list_teams', 'admin_delete_team', 'admin_stale_stocks'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.market_status(), public.get_team_leaderboard(UUID), public.get_practice_leaderboard() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.is_my_team(UUID), public.place_trade(TEXT, TEXT, INTEGER, UUID, UUID), public.cancel_order(BIGINT), public.ensure_game_state(),
  public.reset_portfolio(), public.my_team(UUID), public.admin_list_players(), public.admin_reset_portfolio(UUID),
  public.admin_import_teams(UUID, JSONB), public.admin_list_teams(UUID), public.admin_delete_team(UUID), public.admin_stale_stocks()
  TO authenticated;

COMMIT;
