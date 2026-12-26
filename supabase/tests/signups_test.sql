-- Tests for 20261225_02_signups.sql. Runs after company_events_test.sql, on the same throwaway database.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = warning;
DO $$ BEGIN
  IF current_database() <> 'trading_test' THEN RAISE EXCEPTION 'Refusing to run: database must be named trading_test'; END IF;
END $$;
RESET ROLE; SELECT set_config('test.uid', '', false);
CREATE TABLE auth.sessions (id INT, user_id UUID);
GRANT SELECT, INSERT, DELETE ON auth.sessions TO service_role;
\ir ../migrations/20261225_02_signups.sql
\ir ../migrations/20261225_02_signups.sql
DELETE FROM pending_orders; DELETE FROM portfolio_log; DELETE FROM competition_teams;

-- p(name, email, age, state, permission): one person, that many years old.
CREATE FUNCTION p(n TEXT, e TEXT, y NUMERIC DEFAULT 20, s TEXT DEFAULT 'Texas', g BOOLEAN DEFAULT false) RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER AS
  $$ SELECT jsonb_build_object('name', n, 'email', e, 'age', y::TEXT, 'state', s, 'guardian_ok', g) $$;
CREATE FUNCTION send(r TEXT, t TEXT, VARIADIC m JSONB[]) RETURNS TEXT LANGUAGE sql AS $$ SELECT receive_signup('10000000-0000-0000-0000-000000000001', r, t, to_jsonb(m)) $$;
CREATE FUNCTION why(r TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$ SELECT array_to_string(problems, ' ') FROM signups WHERE response_id = r $$;
CREATE FUNCTION sid(r TEXT) RETURNS BIGINT LANGUAGE sql SECURITY DEFINER AS $$ SELECT id FROM signups WHERE response_id = r $$;
CREATE FUNCTION held(label TEXT, want TEXT, t TEXT, VARIADIC m JSONB[]) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM t_ok(label || ' is held', send(label, t, VARIADIC m) = 'review');
  IF why(label) IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL: % (got: %)', label, why(label); END IF;
END $$;

SET ROLE service_role;
-- ── Good forms ──
SELECT t_ok('team of two', send('r1', '  Bull   Market ', p('Ana  Li', ' U1@X.org '), p('Bo', 'new@x.org', 16, 'oh', true)) = 'added');
SELECT t_ok('name and email are cleaned', (SELECT name FROM competition_teams) = 'Bull Market' AND (SELECT array_agg(full_name || '/' || email ORDER BY slot) FROM team_members) = '{"Ana Li/u1@x.org",Bo/new@x.org}');
SELECT t_ok('starts with the full cash', (SELECT cash = 100000 AND total_value = 100000 FROM competition_teams));
SELECT t_ok('same form again', send('r1', 'Other', p('X', 'x@x.org')) = 'added');
SELECT t_ok('not added twice', (SELECT count(*) = 1 FROM competition_teams));
SELECT t_ok('team of one', send('r2', 'Solo', p('Cy', 'cy@x.org', 13.1, 'Texas', true)) = 'added');
SELECT t_ok('an email is waiting for each', (SELECT count(*) = 3 FROM member_links WHERE status = 'queued'));

-- ── Forms that need an admin ──
SELECT held('taken name', 'That team name is taken.', 'bull market', p('D', 'd@x.org'));
SELECT held('no name', 'The team name is missing.', ' ', p('D', 'd@x.org'));
SELECT held('long name', 'The team name is longer than 40 characters.', repeat('x', 41), p('D', 'd@x.org'));
SELECT held('web address', 'The team name looks like a web address or has symbols that are not allowed.', 'win at evil.com', p('D', 'd@x.org'));
SELECT held('nobody', 'A team needs 1 or 2 people.', 'T', VARIADIC '{}'::JSONB[]);
SELECT held('three', 'A team needs 1 or 2 people.', 'T', p('D', 'd@x.org'), p('E', 'e@x.org'), p('F', 'f@x.org'));
SELECT held('bad person', 'Person 1: the name is missing. Person 1: the email does not look right. Person 1: the state is missing or is not a US state.', 'T', p('', 'd@x', 20, 'Ontario'));
SELECT held('email used', 'Person 1: this email is already on a team.', 'T', p('D', 'CY@x.org'));
SELECT held('same email', 'Both people have the same email.', 'T', p('D', 'd@x.org'), p('E', 'd@x.org'));
SELECT held('minor', 'Person 1: is a minor without a parent or guardian''s permission.', 'T', p('D', 'd@x.org', 17));
SELECT held('minor at 18 in Alabama', 'Person 1: is a minor without a parent or guardian''s permission.', 'T', p('D', 'd@x.org', 18, 'Alabama'));
SELECT held('minor at 20 in Mississippi', 'Person 1: is a minor without a parent or guardian''s permission.', 'T', p('D', 'd@x.org', 20, 'Mississippi'));
SELECT held('over 21', 'Person 1: is over 21.', 'T', p('D', 'd@x.org', 22));
SELECT held('typed 0', 'Person 1: the age does not look right.', 'T', p('D', 'd@x.org', 0.5));
SELECT held('not an age', 'Person 1: the age does not look right.', 'T', p('D', 'd@x.org') || '{"age": "2009"}');
SELECT held('no age', 'Person 1: the age does not look right.', 'T', p('D', 'd@x.org') || '{"age": "sixteen"}');
SELECT held('same person', 'Person 1: same name, age and state as someone on the team "Solo".', 'T', p('CY', 'cy2@x.org', 14, 'TX', true));
SELECT held('minor in typed Alabama', 'Person 1: is a minor without a parent or guardian''s permission.', 'T', p('D', 'd@x.org', 18, ' al. '));
SELECT held('not in the US', 'Person 1: the state is missing or is not a US state.', 'T', p('D', 'd@x.org', 20, 'Ontario'));
SELECT t_ok('odd shapes do not fail', receive_signup('10000000-0000-0000-0000-000000000001', 'odd', NULL, '{"a": 1}') = 'review' AND receive_signup('10000000-0000-0000-0000-000000000001', 'odd2', 'T', '["x", null, {"guardian_ok": "yes"}]') = 'review');
SELECT t_ok('ended', receive_signup('10000000-0000-0000-0000-000000000004', 'ended', 'T', jsonb_build_array(p('D', 'd@x.org'))) = 'review');
SELECT t_ok('ended, reason', why('ended') = 'This competition has ended.');
SELECT t_err('unknown competition', $$SELECT receive_signup(gen_random_uuid(), 'zz', 'T', '[]')$$, 'Competition not found.');

RESET ROLE;
SELECT t_ok('typed states', (SELECT array_agg(_to_state(v) ORDER BY n) = '{Texas,Texas,New York,New York,District of Columbia,District of Columbia,District of Columbia,Washington,NULL,NULL}'
  FROM unnest('{"tx","TEXAS "," new  york","N.Y.","D.C.","Washington, DC","district of columbia","washington","",USA}'::TEXT[]) WITH ORDINALITY AS x(v, n)) IS TRUE);
SET ROLE service_role;
-- ── Under 13: nothing about them is kept ──
SELECT t_ok('under 13', send('kid', 'Kids', p('Zed', 'zed@x.org', 12.5, 'Texas', true), p('Yan', 'yan@x.org')) = 'too_young');
SELECT t_ok('no details kept', (SELECT status = 'rejected' AND members = '[]' FROM signups WHERE response_id = 'kid') AND NOT EXISTS (SELECT 1 FROM signups WHERE signups::TEXT ~* 'zed|yan@') AND NOT EXISTS (SELECT 1 FROM competition_teams WHERE name = 'Kids'));
SELECT t_ok('asked again, same answer', send('kid', 'Kids', p('Zed', 'zed@x.org', 12.5)) = 'too_young');

-- ── Emails ──
SELECT t_ok('claimed', (SELECT count(*) = 2 AND bool_and(attempts = 1) FROM claim_links(2)));
SELECT t_ok('claimed the rest', (SELECT count(*) = 1 FROM claim_links(5)));
SELECT t_ok('nothing twice', (SELECT count(*) = 0 FROM claim_links(5)));
RESET ROLE; UPDATE member_links SET next_try_at = now(); SET ROLE service_role;
SELECT t_ok('knows existing accounts', (SELECT array_agg(email ORDER BY email) FILTER (WHERE has_account AND has_login) = '{u1@x.org}' AND count(*) FILTER (WHERE NOT has_account) = 2 FROM claim_links(9)));
CREATE TEMP TABLE k AS SELECT team_id AS t, slot AS s, email FROM member_links JOIN team_members USING (team_id, slot);
SELECT t_ok('save', bool_and(save_link(t, s, 'hash-' || email))) FROM k;
SELECT finish_link(t, s, 'sent') FROM k WHERE email IN ('u1@x.org', 'new@x.org');
SELECT finish_link(t, s, 'wait', 'busy') FROM k WHERE email = 'cy@x.org';
SELECT t_ok('waiting is not a try', (SELECT status = 'queued' AND attempts = 1 AND next_try_at > now() FROM member_links WHERE token_hash = 'hash-cy@x.org'));
SELECT finish_link(t, s, 'failed', 'no such address') FROM k WHERE email = 'cy@x.org';
SELECT t_ok('gives up in the end', (SELECT status = 'failed' AND error = 'no such address' FROM member_links WHERE token_hash = 'hash-cy@x.org'));

-- ── Links ──
SELECT t_ok('shows the team', check_link('hash-u1@x.org') = '{"state": "ok", "team": "Bull Market", "email": "u1@x.org"}' AND check_link('nope') = '{"state": "invalid"}');
SELECT t_err('no account yet', $$SELECT use_link('hash-new@x.org')$$, 'No account for this link.');
SELECT t_ok('not used up by that', check_link('hash-new@x.org') ->> 'state' = 'ok');
INSERT INTO auth.sessions VALUES (1, '00000000-0000-0000-0000-000000000001'), (2, '00000000-0000-0000-0000-000000000002');
SELECT t_ok('used', use_link('hash-u1@x.org') ->> 'user_id' = '00000000-0000-0000-0000-000000000001');
SELECT t_ok('signed out everywhere, only them', (SELECT array_agg(id) = '{2}' FROM auth.sessions));
SELECT t_ok('works once', use_link('hash-u1@x.org') IS NULL);
SELECT t_ok('shows as used', check_link('hash-u1@x.org') ->> 'state' = 'used' AND NOT renew_link('hash-u1@x.org'));
SELECT undo_link('hash-u1@x.org');
SELECT t_ok('given back after a failed save', use_link('hash-u1@x.org') IS NOT NULL);
SELECT t_ok('a live link cannot ask for another', NOT renew_link('hash-new@x.org'));
RESET ROLE; UPDATE member_links SET expires_at = now() - INTERVAL '1 second' WHERE token_hash = 'hash-new@x.org'; SET ROLE service_role;
SELECT t_ok('expired', use_link('hash-new@x.org') IS NULL AND check_link('hash-new@x.org') ->> 'state' = 'expired');
SELECT t_ok('renewed', renew_link('hash-new@x.org'));
SELECT t_ok('asking twice is fine', renew_link('hash-new@x.org'));
SELECT t_ok('queued again', (SELECT status = 'queued' FROM member_links WHERE token_hash = 'hash-new@x.org'));
SELECT t_ok('new link saved', save_link(t, s, 'hash2')) FROM k WHERE email = 'new@x.org';
SELECT t_ok('the new link replaces it', check_link('hash-new@x.org') ->> 'state' = 'invalid' AND check_link('hash2') ->> 'state' = 'ok');
SELECT t_ok('lasts 7 days', (SELECT expires_at - now() BETWEEN INTERVAL '7 days' - INTERVAL '1 minute' AND INTERVAL '7 days' FROM member_links WHERE token_hash = 'hash2'));

-- ── Admin ──
RESET ROLE; SET ROLE authenticated; SELECT as_user(1);
SELECT t_err('player: list',   $$SELECT admin_signups('10000000-0000-0000-0000-000000000001')$$, 'Admins only.');
SELECT t_err('player: fix',    $$SELECT admin_fix_signup(1, 'T', '[]')$$, 'Admins only.');
SELECT t_err('player: reject', $$SELECT admin_reject_signup(1)$$, 'Admins only.');
SELECT t_err('player: send',   $$SELECT admin_send_link(gen_random_uuid(), 1)$$, 'Admins only.');
SELECT t_err('player: tables', $$SELECT * FROM signups$$, '%permission denied%');
SELECT t_err('player: links',  $$SELECT * FROM member_links$$, '%permission denied%');
SELECT t_err('player: receive', $$SELECT receive_signup(gen_random_uuid(), 'a', 'b', '[]')$$, '%permission denied%');
SELECT t_err('player: use',    $$SELECT use_link('hash2')$$, '%permission denied%');
SELECT t_err('player: claim',  $$SELECT claim_links(1)$$, '%permission denied%');
SELECT t_err('player: settle', $$SELECT _settle_signup(1, true)$$, '%permission denied%');
SELECT as_user(4);
CREATE TEMP TABLE o AS SELECT admin_signups('10000000-0000-0000-0000-000000000001') AS j; GRANT SELECT ON o TO PUBLIC;
SELECT t_ok('counts', (j ->> 'added')::INT = 2 AND (j ->> 'review_total')::INT = jsonb_array_length(j -> 'review') AND jsonb_array_length(j -> 'failed') = 1 AND jsonb_array_length(j -> 'rejected') = 1) FROM o;
SELECT t_ok('still wrong', admin_fix_signup(sid('minor'), 'Fixed', jsonb_build_array(p('Dee', 'dee', 17, 'Texas', true))) = '{"Person 1: the email does not look right."}');
SELECT t_ok('fixed', admin_fix_signup(sid('minor'), 'Fixed', jsonb_build_array(p('Dee', 'dee@x.org', 17, 'Texas', true))) = '{}');
SELECT t_err('only once', $$SELECT admin_fix_signup(sid('minor'), 'Fixed 2', '[]')$$, 'This sign-up was already handled%');
SELECT t_ok('really two people', admin_fix_signup(sid('same person'), 'Twins', jsonb_build_array(p('CY', 'cy2@x.org', 13.1, 'Texas', true)), true) = '{}');
SELECT admin_reject_signup(sid('nobody'));
SELECT t_ok('link state in the team list', (SELECT members -> 0 ->> 'link' = 'used' AND members -> 1 ->> 'link' = 'queued' AND (members -> 1 ->> 'slot')::INT = 2 FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name = 'Bull Market'));
SELECT t_ok('pasted team', ok) FROM admin_import_teams('10000000-0000-0000-0000-000000000001', '[{"team":"Pasted","members":[{"name":"Pat","email":"pat@x.org"}]}]');
SELECT admin_send_link(id, 1) FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name IN ('Pasted', 'Solo');
SELECT t_ok('links queued', (SELECT bool_and(members -> 0 ->> 'link' = 'queued') FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name IN ('Pasted', 'Solo')));

-- The new account joins its team at first login.
RESET ROLE; INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-00000000000a', 'new@x.org', now());
SET ROLE authenticated; SELECT set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
SELECT t_ok('on the team', my_team('10000000-0000-0000-0000-000000000001') ->> 'name' = 'Bull Market');
SELECT as_user(4); SELECT admin_delete_team(id) FROM admin_list_teams('10000000-0000-0000-0000-000000000001') WHERE name = 'Solo';
RESET ROLE; SET ROLE service_role;
SELECT t_ok('a deleted team can sign up again', send('r9', 'Solo', p('Cy', 'cy@x.org', 13.1, 'Texas', true)) = 'review');
SELECT t_ok('same person check still works', why('r9') LIKE '%"Twins"%');
RESET ROLE;
SELECT 'signups_test: all passed' AS result;
