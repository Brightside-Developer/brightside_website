-- Sets who can read and change the tables that came from Supabase. For our own server only: do NOT run it on Supabase,
-- where other programs may still use the tables this website does not.
--
-- Run after 20261225_02_signups.sql.
BEGIN;

-- People see only their own profile. Admins see all.
DROP POLICY IF EXISTS "Enable read access for all users" ON public.profiles;
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()));

-- Only admins create competitions. People can see only whether they are an admin themselves.
DROP POLICY IF EXISTS "Authenticated insert competitions" ON public.competitions;
DROP POLICY IF EXISTS "admin_users_select" ON public.admin_users;
DROP POLICY IF EXISTS "users_can_read_own_admin_row" ON public.admin_users;
CREATE POLICY "users_can_read_own_admin_row" ON public.admin_users FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Browsers never write these.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.admin_users, public.stocks, public.stock_history FROM anon, authenticated;

-- Tables and functions this website does not use. The data stays, but browsers have no access.
DO $$
DECLARE
  t TEXT;
  f REGPROCEDURE;
BEGIN
  FOREACH t IN ARRAY ARRAY['agenda_items', 'attendance', 'blog_posts', 'board_members', 'competition_enrollments', 'competition_leaderboard_snapshots', 'league_members',
    'leagues', 'meetings', 'minutes', 'rayting_events', 'rayting_scores', 'vote_responses', 'votes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t); END IF;
  END LOOP;
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p WHERE p.pronamespace = 'public'::REGNAMESPACE
    AND p.proname IN ('delete_user', 'handle_new_user', 'join_competition', 'snapshot_competition_leaderboards', 'sync_auth_to_profile', 'update_competition_statuses') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

COMMIT;
