import { adminApi, reply, sha256 } from '@/lib/server/adminApi';
import { passwordProblem } from '@/lib/password';

// The emailed "Set your password" links. The page sends the token in the body, so it never appears in a URL we log.
//   check: whose link it is, and whether it still works
//   use:   set the password. This is what uses up the link, so an email scanner that opens it does no harm.
//   renew: email a new link to the owner of an expired one
export async function POST(request: Request) {
  const api = adminApi();
  if (!api) return reply(503, { error: 'Password links are not set up' });
  const body = await request.json().catch(() => null);
  const { action, token, password } = body ?? {};
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return reply(200, { state: 'invalid' });
  const p_hash = sha256(token);

  try {
    if (action === 'check') {
      const { data, error } = await api.rpc('check_link', { p_hash });
      if (error) throw error;
      return reply(200, data);
    }
    if (action === 'renew') {
      const { data, error } = await api.rpc('renew_link', { p_hash });
      if (error) throw error;
      return reply(200, { renewed: data });
    }
    if (action === 'use') {
      const problem = passwordProblem(password);
      if (problem) return reply(400, { error: problem });
      const { data: account, error } = await api.rpc('use_link', { p_hash });
      if (error) throw error;
      if (!account) return reply(409, { error: 'This link was already used or has expired.' });
      const { error: failed } = await api.auth.admin.updateUserById(account.user_id, { password, email_confirm: true });
      if (failed) {
        await api.rpc('undo_link', { p_hash });
        // For example, a password found in known leaks, if that check is turned on.
        if (failed.code === 'weak_password') return reply(400, { error: failed.message });
        throw failed;
      }
      return reply(200, { email: account.email });
    }
    return reply(400, { error: 'Unknown action' });
  } catch (e) {
    console.error('password link error:', (e as Error).message);
    return reply(500, { error: 'Something went wrong on our side. Please try again.' });
  }
}
