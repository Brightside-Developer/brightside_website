import { createHmac, timingSafeEqual } from 'node:crypto';
import { adminApi, reply } from '@/lib/server/adminApi';

const MAX_AGE = 5 * 60_000; // how old a signed request may be
const MAX_BYTES = 20_000;

function signedByForm(secret: string, time: string, body: string, signature: string) {
  if (!/^[0-9a-f]{64}$/.test(signature) || !(Math.abs(Date.now() - Number(time)) < MAX_AGE)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(`${time}.${body}`).digest(), Buffer.from(signature, 'hex'));
}

// One sign-up from the Google Form (server/google-form/Code.gs). The database checks it and either adds the
// team or holds it for an admin, so anything the form can send gets a 200. Other answers mean "send it again later".
export async function POST(request: Request) {
  const api = adminApi();
  const secret = process.env.SIGNUP_FORM_SECRET;
  if (!api || !secret) return reply(503, { error: 'Sign-ups are not set up' });

  if (Number(request.headers.get('content-length')) > MAX_BYTES) return reply(413, { error: 'Too large' });
  const body = await request.text();
  if (body.length > MAX_BYTES) return reply(413, { error: 'Too large' });
  if (!signedByForm(secret, request.headers.get('x-time') ?? '', body, request.headers.get('x-signature') ?? '')) return reply(401, { error: 'Bad signature' });

  const form = JSON.parse(body);
  const { data, error } = await api.rpc('receive_signup', {
    p_competition_id: form.competition_id, p_response_id: form.response_id, p_team: form.team, p_members: form.members,
  });
  if (error) {
    console.error('signup error:', error.message);
    return reply(500, { error: 'Not saved' });
  }
  return reply(200, { status: data });
}
