import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

/**
 * The API with the secret key, which skips every access rule. Only for route handlers:
 * API_SECRET_KEY has no NEXT_PUBLIC_ prefix, so Next.js never sends it to a browser.
 * Returns null when the key is not set, as on the old Vercel site.
 */
export function adminApi() {
  const url = process.env.API_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.API_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
