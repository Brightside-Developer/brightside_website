-- Team sign-ups from the Google Form, and the emailed "Set your password" links.
--
-- Run after 20261225_01_company_events_and_checks.sql.
--
--   Google Form -> /api/signups -> receive_signup(): adds the team, or holds the form for an admin.
--   scripts/signup_mailer.py -> claim_links(): creates each member's account and emails a link.
--   /set-password -> use_link(): each link works once, for 7 days. Only its SHA-256 hash is stored.
--
-- Nobody under 13 is kept: their form is refused and the members' details are not saved.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.company_events') IS NULL THEN RAISE EXCEPTION 'Run 20261225_01_company_events_and_checks.sql first'; END IF;
END $$;

-- ── Tables ────────────────────────────────────────────────────
-- Holds minors' details, so browsers get no access at all.
CREATE TABLE IF NOT EXISTS public.signups (
  id             BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  competition_id UUID        NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  response_id    TEXT        NOT NULL UNIQUE CHECK (char_length(response_id) BETWEEN 1 AND 200),  -- Google's id, so a resent form is not added twice
  team           TEXT        NOT NULL,
  members        JSONB       NOT NULL,             -- [{name, email, age, state, guardian_ok}]
  status         TEXT        NOT NULL DEFAULT 'review' CHECK (status IN ('review', 'added', 'rejected')),
  problems       TEXT[]      NOT NULL DEFAULT '{}',
  team_id        UUID        REFERENCES public.competition_teams(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_signups_status ON public.signups (competition_id, status, id DESC);
CREATE INDEX IF NOT EXISTS idx_signups_team   ON public.signups (team_id);

-- One row per member: the email to send, then the link that was sent.
CREATE TABLE IF NOT EXISTS public.member_links (
  team_id     UUID        NOT NULL,
  slot        SMALLINT    NOT NULL,
  status      TEXT        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  attempts    INTEGER     NOT NULL DEFAULT 0,
  next_try_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  error       TEXT,
  token_hash  TEXT        UNIQUE,
  expires_at  TIMESTAMPTZ,
  used_at     TIMESTAMPTZ,
  sent_at     TIMESTAMPTZ,
  PRIMARY KEY (team_id, slot),
  FOREIGN KEY (team_id, slot) REFERENCES public.team_members (team_id, slot) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_member_links_queue ON public.member_links (next_try_at) WHERE status = 'queued';

ALTER TABLE public.signups      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signups, public.member_links FROM anon, authenticated;

-- ── Checking a form ───────────────────────────────────────────
-- The form asks for an age in years, as typed text.
CREATE OR REPLACE FUNCTION public._to_age(p_text TEXT)
RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_text ~ '^\d{1,3}(\.\d{1,5})?$' THEN floor(p_text::NUMERIC)::INTEGER END
$$;

-- People type their state: "Texas", "texas" and "TX" are the same. NULL means it is not a US state.
CREATE OR REPLACE FUNCTION public._to_state(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT s.name FROM (VALUES
    ('AL','Alabama'),('AK','Alaska'),('AZ','Arizona'),('AR','Arkansas'),('CA','California'),('CO','Colorado'),('CT','Connecticut'),('DE','Delaware'),
    ('DC','District of Columbia'),('WASHINGTONDC','District of Columbia'),('FL','Florida'),('GA','Georgia'),('HI','Hawaii'),('ID','Idaho'),('IL','Illinois'),('IN','Indiana'),('IA','Iowa'),
    ('KS','Kansas'),('KY','Kentucky'),('LA','Louisiana'),('ME','Maine'),('MD','Maryland'),('MA','Massachusetts'),('MI','Michigan'),('MN','Minnesota'),('MS','Mississippi'),
    ('MO','Missouri'),('MT','Montana'),('NE','Nebraska'),('NV','Nevada'),('NH','New Hampshire'),('NJ','New Jersey'),('NM','New Mexico'),('NY','New York'),('NC','North Carolina'),
    ('ND','North Dakota'),('OH','Ohio'),('OK','Oklahoma'),('OR','Oregon'),('PA','Pennsylvania'),('RI','Rhode Island'),('SC','South Carolina'),('SD','South Dakota'),
    ('TN','Tennessee'),('TX','Texas'),('UT','Utah'),('VT','Vermont'),('VA','Virginia'),('WA','Washington'),('WV','West Virginia'),('WI','Wisconsin'),('WY','Wyoming')) s(code, name)
  CROSS JOIN (SELECT upper(regexp_replace(coalesce(p_text, ''), '[^[:alpha:]]', '', 'g')) AS typed) t
  WHERE t.typed IN (s.code, upper(replace(s.name, ' ', ''))) LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public._clean_members(p_members JSONB)
RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'name',  left(regexp_replace(btrim(coalesce(v ->> 'name', '')), '\s+', ' ', 'g'), 100),
      'email', left(lower(btrim(coalesce(v ->> 'email', ''))), 200),
      'age',   left(btrim(coalesce(v ->> 'age', '')), 20),
      'state', coalesce(public._to_state(v ->> 'state'), left(btrim(coalesce(v ->> 'state', '')), 60)),
      'guardian_ok', coalesce(v -> 'guardian_ok' = 'true'::JSONB, false)) ORDER BY n), '[]')
  FROM jsonb_array_elements(CASE jsonb_typeof(p_members) WHEN 'array' THEN p_members ELSE '[]' END) WITH ORDINALITY AS m(v, n) WHERE n <= 3
$$;

-- An age from 5 to 12 is a child. Below 5 is a typing mistake.
CREATE OR REPLACE FUNCTION public._has_child(p_members JSONB)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(bool_or(public._to_age(v ->> 'age') BETWEEN 5 AND 12), false) FROM jsonb_array_elements(p_members) v
$$;

-- Everything an admin must fix before the team can be added. Empty means it is fine.
-- p_different_people: an admin has checked that a matching name, age and state is not the same person.
CREATE OR REPLACE FUNCTION public._signup_problems(p_competition_id UUID, p_team TEXT, p_members JSONB, p_different_people BOOLEAN)
RETURNS TEXT[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c_link  CONSTANT TEXT := '(://|www\.|[[:alnum:]]\.[[:alpha:]]{2,})';  -- names go into our emails, so they must not contain web addresses
  v_out   TEXT[] := '{}';
  v_comp  public.competitions%ROWTYPE;
  m       RECORD;
  v_age   INTEGER;
  v_who   TEXT;
  v_other TEXT;
BEGIN
  SELECT * INTO v_comp FROM public.competitions WHERE id = p_competition_id;
  IF v_comp.status = 'ended' OR v_comp.end_date < public._today() THEN v_out := v_out || 'This competition has ended.'::TEXT; END IF;
  IF p_team = '' THEN v_out := v_out || 'The team name is missing.'::TEXT;
  ELSIF char_length(p_team) > 40 THEN v_out := v_out || 'The team name is longer than 40 characters.'::TEXT;
  ELSIF p_team ~* c_link OR p_team ~ '[[:cntrl:]<>]' THEN v_out := v_out || 'The team name looks like a web address or has symbols that are not allowed.'::TEXT;
  ELSIF EXISTS (SELECT 1 FROM public.competition_teams t WHERE t.competition_id = p_competition_id AND lower(btrim(t.name)) = lower(p_team)) THEN
    v_out := v_out || 'That team name is taken.'::TEXT;
  END IF;
  IF jsonb_array_length(p_members) NOT BETWEEN 1 AND 2 THEN RETURN v_out || 'A team needs 1 or 2 people.'::TEXT; END IF;

  FOR m IN SELECT n, v ->> 'name' AS name, v ->> 'email' AS email, v ->> 'age' AS age, v ->> 'state' AS state, (v ->> 'guardian_ok')::BOOLEAN AS guardian_ok
           FROM jsonb_array_elements(p_members) WITH ORDINALITY AS x(v, n) LOOP
    v_who := format('Person %s: ', m.n);
    IF m.name = '' THEN v_out := v_out || (v_who || 'the name is missing.');
    ELSIF char_length(m.name) > 60 OR m.name ~* c_link OR m.name ~ '[[:cntrl:][:digit:]<>@/]' THEN v_out := v_out || (v_who || 'the name does not look right.');
    END IF;
    IF m.email !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' OR char_length(m.email) > 100 THEN v_out := v_out || (v_who || 'the email does not look right.');
    ELSIF EXISTS (SELECT 1 FROM public.team_members t WHERE t.competition_id = p_competition_id AND t.email = m.email) THEN
      v_out := v_out || (v_who || 'this email is already on a team.');
    END IF;
    IF public._to_state(m.state) IS NULL THEN v_out := v_out || (v_who || 'the state is missing or is not a US state.'); END IF;

    v_age := public._to_age(m.age);
    IF v_age IS NULL OR v_age < 5 OR v_age > 110 THEN v_out := v_out || (v_who || 'the age does not look right.');
    ELSE
      IF v_age < 13 THEN v_out := v_out || (v_who || 'is under 13.'); END IF;
      -- Their age today. Someone who turns 22 before the start gets through, so winners' birth dates are checked before a prize is paid.
      IF v_age > 21 THEN v_out := v_out || (v_who || 'is over 21.'); END IF;
      IF v_age < (CASE WHEN m.state IN ('Alabama', 'Nebraska') THEN 19 WHEN m.state = 'Mississippi' THEN 21 ELSE 18 END) AND NOT m.guardian_ok THEN
        v_out := v_out || (v_who || 'is a minor without a parent or guardian''s permission.');
      END IF;
      IF NOT p_different_people THEN
        SELECT t.name INTO v_other FROM public.signups s JOIN public.competition_teams t ON t.id = s.team_id CROSS JOIN LATERAL jsonb_array_elements(s.members) o
          WHERE s.competition_id = p_competition_id AND lower(o ->> 'name') = lower(m.name) AND o ->> 'state' = m.state AND abs(public._to_age(o ->> 'age') - v_age) <= 1 LIMIT 1;
        IF FOUND THEN v_out := v_out || (v_who || format('same name, age and state as someone on the team "%s".', v_other)); END IF;
      END IF;
    END IF;
  END LOOP;
  IF p_members -> 0 ->> 'email' = p_members -> 1 ->> 'email' THEN v_out := v_out || 'Both people have the same email.'::TEXT; END IF;
  RETURN v_out;
END $$;

-- Checks a saved form and adds the team if nothing is wrong.
CREATE OR REPLACE FUNCTION public._settle_signup(p_id BIGINT, p_different_people BOOLEAN)
RETURNS public.signups LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s      public.signups%ROWTYPE;
  v_cash NUMERIC;
  v_team UUID;
BEGIN
  SELECT * INTO s FROM public.signups WHERE id = p_id;
  -- One at a time per competition, so two forms cannot both pass the duplicate checks.
  PERFORM pg_advisory_xact_lock(hashtextextended('signups:' || s.competition_id, 0));
  SELECT * INTO s FROM public.signups WHERE id = p_id FOR UPDATE;
  IF s.status <> 'review' THEN RETURN s; END IF;

  IF public._has_child(s.members) THEN
    UPDATE public.signups SET status = 'rejected', members = '[]', problems = ARRAY['Someone on this team is under 13, so their details were not kept.'] WHERE id = p_id RETURNING * INTO s;
    RETURN s;
  END IF;
  s.problems := public._signup_problems(s.competition_id, s.team, s.members, p_different_people);
  IF cardinality(s.problems) = 0 THEN
    BEGIN
      SELECT c.starting_cash INTO v_cash FROM public.competitions c WHERE c.id = s.competition_id;
      INSERT INTO public.competition_teams (competition_id, name, cash, total_value, starting_cash) VALUES (s.competition_id, s.team, v_cash, v_cash, v_cash) RETURNING id INTO v_team;
      INSERT INTO public.team_members (team_id, slot, competition_id, full_name, email)
        SELECT v_team, n, s.competition_id, v ->> 'name', v ->> 'email' FROM jsonb_array_elements(s.members) WITH ORDINALITY AS x(v, n);
      INSERT INTO public.member_links (team_id, slot) SELECT m.team_id, m.slot FROM public.team_members m WHERE m.team_id = v_team;
      s.status := 'added'; s.team_id := v_team;
    EXCEPTION WHEN unique_violation THEN  -- an admin import added them a moment ago
      s.problems := ARRAY['The team name or an email was just used by another team.'];
    END;
  END IF;
  UPDATE public.signups SET status = s.status, team_id = s.team_id, problems = s.problems WHERE id = p_id;
  RETURN s;
END $$;

-- Called by /api/signups. Sending the same form again changes nothing.
CREATE OR REPLACE FUNCTION public.receive_signup(p_competition_id UUID, p_response_id TEXT, p_team TEXT, p_members JSONB)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id     BIGINT;
  v_status TEXT;
  v_clean  JSONB := public._clean_members(p_members);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.competitions WHERE id = p_competition_id) THEN RAISE EXCEPTION 'Competition not found.'; END IF;
  INSERT INTO public.signups (competition_id, response_id, team, members)
    VALUES (p_competition_id, p_response_id, left(regexp_replace(btrim(coalesce(p_team, '')), '\s+', ' ', 'g'), 200), v_clean)
    ON CONFLICT (response_id) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN PERFORM public._settle_signup(v_id, false); END IF;
  SELECT s.status INTO v_status FROM public.signups s WHERE s.response_id = p_response_id;
  -- The form script deletes Google's copy when it hears this.
  RETURN CASE WHEN public._has_child(v_clean) THEN 'too_young' ELSE v_status END;
END $$;

-- ── Admin ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_signups(p_competition_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  RETURN (WITH s AS (SELECT * FROM public.signups WHERE competition_id = p_competition_id),
    l AS (SELECT k.*, m.full_name, m.email, t.name AS team FROM public.member_links k JOIN public.team_members m USING (team_id, slot) JOIN public.competition_teams t ON t.id = k.team_id WHERE m.competition_id = p_competition_id)
    SELECT jsonb_build_object(
      'added',  (SELECT count(*) FROM s WHERE status = 'added'),
      'queued', (SELECT count(*) FROM l WHERE status = 'queued'),
      'sent',   (SELECT count(*) FROM l WHERE status = 'sent'),
      'used',   (SELECT count(*) FROM l WHERE used_at IS NOT NULL),
      'review', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'team', r.team, 'members', r.members, 'problems', r.problems, 'created_at', r.created_at) ORDER BY r.id), '[]') FROM (SELECT * FROM s WHERE status = 'review' ORDER BY id LIMIT 200) r),
      'review_total', (SELECT count(*) FROM s WHERE status = 'review'),
      'rejected', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'team', r.team, 'problems', r.problems, 'created_at', r.created_at) ORDER BY r.id DESC), '[]') FROM (SELECT * FROM s WHERE status = 'rejected' ORDER BY id DESC LIMIT 50) r),
      'failed', (SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', l.team_id, 'slot', l.slot, 'team', l.team, 'name', l.full_name, 'email', l.email, 'error', l.error)), '[]') FROM l WHERE status = 'failed')));
END $$;

-- Saves an admin's corrections and tries again. Returns what is still wrong; empty means the team was added.
CREATE OR REPLACE FUNCTION public.admin_fix_signup(p_id BIGINT, p_team TEXT, p_members JSONB, p_different_people BOOLEAN DEFAULT false)
RETURNS TEXT[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  UPDATE public.signups SET team = left(regexp_replace(btrim(coalesce(p_team, '')), '\s+', ' ', 'g'), 200), members = public._clean_members(p_members) WHERE id = p_id AND status = 'review';
  IF NOT FOUND THEN RAISE EXCEPTION 'This sign-up was already handled. Refresh the page.'; END IF;
  RETURN (public._settle_signup(p_id, coalesce(p_different_people, false))).problems;
END $$;

CREATE OR REPLACE FUNCTION public.admin_reject_signup(p_id BIGINT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  UPDATE public.signups SET status = 'rejected', members = '[]' WHERE id = p_id AND status = 'review';
  IF NOT FOUND THEN RAISE EXCEPTION 'This sign-up was already handled. Refresh the page.'; END IF;
END $$;

-- Emails a new link. The member's earlier link stops working when it is sent. Also works for teams an admin pasted in.
CREATE OR REPLACE FUNCTION public.admin_send_link(p_team_id UUID, p_slot INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._require_admin();
  INSERT INTO public.member_links (team_id, slot) SELECT m.team_id, m.slot FROM public.team_members m WHERE m.team_id = p_team_id AND m.slot = p_slot
    ON CONFLICT (team_id, slot) DO UPDATE SET status = 'queued', attempts = 0, next_try_at = now(), error = NULL WHERE public.member_links.status <> 'queued';
END $$;

-- As in 20261224_02, plus each member's slot and the state of their link.
CREATE OR REPLACE FUNCTION public.admin_list_teams(p_competition_id UUID)
RETURNS TABLE (id UUID, name TEXT, total_value NUMERIC, closed_trades INTEGER, winning_trades INTEGER, members JSONB)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  PERFORM public._require_admin();
  RETURN QUERY SELECT t.id, t.name, t.total_value, t.closed_trades, t.winning_trades,
      (SELECT jsonb_agg(jsonb_build_object('name', m.full_name, 'email', m.email, 'joined', m.uid IS NOT NULL, 'slot', m.slot,
          'link', CASE WHEN k.status <> 'sent' THEN k.status WHEN k.used_at IS NOT NULL THEN 'used' WHEN k.expires_at < now() THEN 'expired' ELSE k.status END) ORDER BY m.slot)
       FROM public.team_members m LEFT JOIN public.member_links k ON k.team_id = m.team_id AND k.slot = m.slot WHERE m.team_id = t.id)
    FROM public.competition_teams t WHERE t.competition_id = p_competition_id ORDER BY t.name;
END $$;

-- ── The mailer (service role only) ────────────────────────────
-- Hands out emails to send. If the mailer dies, they come back after 10 minutes.
CREATE OR REPLACE FUNCTION public.claim_links(p_limit INTEGER)
RETURNS TABLE (team_id UUID, slot SMALLINT, attempts INTEGER, full_name TEXT, email TEXT, team TEXT, competition TEXT, has_account BOOLEAN, has_login BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH mine AS (
    UPDATE public.member_links k SET next_try_at = now() + INTERVAL '10 minutes', attempts = k.attempts + 1
    WHERE (k.team_id, k.slot) IN (SELECT q.team_id, q.slot FROM public.member_links q WHERE q.status = 'queued' AND q.next_try_at <= now()
                                  ORDER BY q.next_try_at LIMIT p_limit FOR UPDATE SKIP LOCKED)
    RETURNING k.team_id, k.slot, k.attempts)
  SELECT x.team_id, x.slot, x.attempts, m.full_name, m.email, t.name, c.name, u.id IS NOT NULL, u.email_confirmed_at IS NOT NULL
  FROM mine x JOIN public.team_members m ON m.team_id = x.team_id AND m.slot = x.slot
  JOIN public.competition_teams t ON t.id = x.team_id JOIN public.competitions c ON c.id = t.competition_id
  LEFT JOIN LATERAL (SELECT a.id, a.email_confirmed_at FROM auth.users a WHERE a.email = m.email LIMIT 1) u ON true;
END $$;

-- Saved just before the email goes out, so a delivered link always works.
CREATE OR REPLACE FUNCTION public.save_link(p_team_id UUID, p_slot INTEGER, p_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.member_links SET token_hash = p_hash, expires_at = now() + INTERVAL '7 days', used_at = NULL WHERE team_id = p_team_id AND slot = p_slot AND status = 'queued';
  RETURN FOUND;
END $$;

-- p_result: sent; retry (this email had a problem); wait (nothing can be sent right now, so it does not count as a try); failed (give up).
CREATE OR REPLACE FUNCTION public.finish_link(p_team_id UUID, p_slot INTEGER, p_result TEXT, p_error TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.member_links SET
    status      = CASE WHEN p_result = 'sent' THEN 'sent' WHEN p_result = 'failed' OR p_result = 'retry' AND attempts >= 8 THEN 'failed' ELSE 'queued' END,
    sent_at     = CASE WHEN p_result = 'sent' THEN now() ELSE sent_at END,
    attempts    = CASE WHEN p_result = 'wait' THEN greatest(attempts - 1, 0) ELSE attempts END,
    next_try_at = now() + CASE WHEN p_result = 'wait' THEN INTERVAL '5 minutes' ELSE INTERVAL '5 minutes' * attempts * attempts END,
    error       = left(p_error, 300)
  WHERE team_id = p_team_id AND slot = p_slot AND status = 'queued'
$$;

-- ── The /set-password page (service role only) ────────────────
CREATE OR REPLACE FUNCTION public.check_link(p_hash TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT jsonb_build_object('state', CASE WHEN k.used_at IS NOT NULL THEN 'used' WHEN k.expires_at <= now() THEN 'expired' ELSE 'ok' END, 'team', t.name, 'email', m.email)
    FROM public.member_links k JOIN public.team_members m ON m.team_id = k.team_id AND m.slot = k.slot JOIN public.competition_teams t ON t.id = k.team_id
    WHERE k.token_hash = p_hash), '{"state": "invalid"}')
$$;

-- Uses up the link and says whose password to set. Signs the account out everywhere, in case someone else had it.
CREATE OR REPLACE FUNCTION public.use_link(p_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_email TEXT; v_uid UUID;
BEGIN
  UPDATE public.member_links k SET used_at = now() FROM public.team_members m
    WHERE k.token_hash = p_hash AND k.used_at IS NULL AND k.expires_at > now() AND m.team_id = k.team_id AND m.slot = k.slot RETURNING m.email INTO v_email;
  IF v_email IS NULL THEN RETURN NULL; END IF;
  SELECT u.id INTO v_uid FROM auth.users u WHERE u.email = v_email LIMIT 1;
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No account for this link.'; END IF;
  DELETE FROM auth.sessions WHERE user_id = v_uid;
  RETURN jsonb_build_object('user_id', v_uid, 'email', v_email);
END $$;

-- Gives the link back when the password could not be saved.
CREATE OR REPLACE FUNCTION public.undo_link(p_hash TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.member_links SET used_at = NULL WHERE token_hash = p_hash AND used_at > now() - INTERVAL '1 minute'
$$;

-- A member whose link ran out asks for a new one. It goes to the same email, and only an expired, unused link can ask.
CREATE OR REPLACE FUNCTION public.renew_link(p_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.member_links SET status = 'queued', attempts = 0, next_try_at = now(), error = NULL
    WHERE token_hash = p_hash AND used_at IS NULL AND expires_at <= now() AND status <> 'queued';
  RETURN FOUND OR EXISTS (SELECT 1 FROM public.member_links WHERE token_hash = p_hash AND status = 'queued');
END $$;

-- ── Who may call what ─────────────────────────────────────────
DO $$
DECLARE f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::REGPROCEDURE FROM pg_proc p WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = ANY (ARRAY[
    '_to_age', '_to_state', '_clean_members', '_has_child', '_signup_problems', '_settle_signup', 'receive_signup', 'claim_links', 'save_link', 'finish_link', 'check_link', 'use_link', 'undo_link', 'renew_link',
    'admin_signups', 'admin_fix_signup', 'admin_reject_signup', 'admin_send_link', 'admin_list_teams'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.admin_signups(UUID), public.admin_fix_signup(BIGINT, TEXT, JSONB, BOOLEAN), public.admin_reject_signup(BIGINT),
  public.admin_send_link(UUID, INTEGER), public.admin_list_teams(UUID) TO authenticated;

COMMIT;
