-- Removes direct browser writes, private data from public reads, and the old name-showing leaderboards.
--
-- Run only after 20261224_02_trading_and_teams.sql AND after the app that uses its functions is live.
-- Older open tabs cannot trade until they are refreshed.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.competition_teams') IS NULL THEN
    RAISE EXCEPTION 'Run 20261224_02_trading_and_teams.sql first';
  END IF;
END $$;

-- The grants are the lock. Without them, no row policy can allow a browser write.
REVOKE ALL ON public.game_state, public.competition_portfolios FROM anon, authenticated;
GRANT SELECT ON public.game_state, public.competition_portfolios TO authenticated;

DROP POLICY IF EXISTS "Users manage own game state" ON public.game_state;
DROP POLICY IF EXISTS "Admins manage game_state"    ON public.game_state;
DROP POLICY IF EXISTS "Users read own game state"   ON public.game_state;
DROP POLICY IF EXISTS "Admins read game_state"      ON public.game_state;
CREATE POLICY "Users read own game state"
  ON public.game_state FOR SELECT TO authenticated USING (auth.uid() = uid);
CREATE POLICY "Admins read game_state"
  ON public.game_state FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

-- The site now checks for changes once a minute, so stop broadcasting them.
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename IN ('stocks', 'game_state') LOOP
    EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
  END LOOP;
END $$;

-- competition_portfolios holds pre-team competitions. Kept, but each player sees only their own row.
DROP POLICY IF EXISTS "Anyone reads competition portfolios" ON public.competition_portfolios;
DROP POLICY IF EXISTS "Users read own comp portfolio"       ON public.competition_portfolios;
DROP POLICY IF EXISTS "Users insert own comp portfolio"     ON public.competition_portfolios;
DROP POLICY IF EXISTS "Users update own comp portfolio"     ON public.competition_portfolios;
DROP POLICY IF EXISTS "Users delete own comp portfolio"     ON public.competition_portfolios;
CREATE POLICY "Users read own comp portfolio"
  ON public.competition_portfolios FOR SELECT TO authenticated USING (auth.uid() = uid);

-- Join codes are no longer used. The column stays, but browsers can't read it.
REVOKE SELECT ON public.competitions FROM anon, authenticated;
GRANT SELECT (id, name, description, start_date, end_date, starting_cash, status, visibility, admin_user_id, prize_info, created_at)
  ON public.competitions TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_main_leaderboard();
DROP FUNCTION IF EXISTS public.get_competition_leaderboard(UUID);

COMMIT;

-- Check: this must return no rows.
SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name IN ('game_state', 'competition_portfolios')
  AND grantee IN ('anon', 'authenticated') AND privilege_type <> 'SELECT';
