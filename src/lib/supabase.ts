import { createClient, type SupportedStorage } from '@supabase/supabase-js';

// Fallback values prevent createClient from throwing during Next.js static
// prerendering when env vars aren't available (e.g. CI build without secrets).
// All actual API calls happen client-side at runtime where real values are set.
// On our own server, API_URL is the same API without the trip through the internet.
const supabaseUrl = (typeof window === 'undefined' && process.env.API_URL) || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

const ROOT_DOMAIN = 'brightsidefinance.org';
const CHUNK_SIZE = 3000; // stay well under the ~4 KB per-cookie limit
const MAX_CHUNKS = 10;

/**
 * Session storage shared by www.brightsidefinance.org and
 * simulator.brightsidefinance.org. localStorage is per-origin, so on the
 * production domain the session is kept in cookies scoped to the root
 * domain instead (chunked, since a session can exceed one cookie).
 * Anywhere else (localhost, Vercel previews) it uses localStorage as before.
 */
function createSharedStorage(): SupportedStorage | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window.location.hostname;
  if (host !== ROOT_DOMAIN && !host.endsWith(`.${ROOT_DOMAIN}`)) return undefined;

  const attrs = `; Domain=.${ROOT_DOMAIN}; Path=/; SameSite=Lax; Secure`;

  const readCookie = (name: string): string | null => {
    const prefix = `${name}=`;
    for (const part of document.cookie.split('; ')) {
      if (part.startsWith(prefix)) return part.slice(prefix.length);
    }
    return null;
  };

  const removeChunks = (key: string, from: number) => {
    for (let i = from; i < MAX_CHUNKS; i++) {
      if (readCookie(`${key}.${i}`) === null) break;
      document.cookie = `${key}.${i}=${attrs}; Max-Age=0`;
    }
  };

  const getCookieItem = (key: string): string | null => {
    let encoded = '';
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const chunk = readCookie(`${key}.${i}`);
      if (chunk === null) break;
      encoded += chunk;
    }
    if (!encoded) return null;
    try {
      return decodeURIComponent(encoded);
    } catch {
      return null;
    }
  };

  const setCookieItem = (key: string, value: string) => {
    const encoded = encodeURIComponent(value);
    const count = Math.ceil(encoded.length / CHUNK_SIZE);
    if (count > MAX_CHUNKS) return; // too large to store; ignore rather than corrupt
    for (let i = 0; i < count; i++) {
      const chunk = encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      document.cookie = `${key}.${i}=${chunk}${attrs}; Max-Age=31536000`;
    }
    removeChunks(key, count);
  };

  return {
    getItem(key) {
      const value = getCookieItem(key);
      if (value !== null) return value;
      // One-time migration: carry an existing per-origin session over to the
      // shared cookie so users aren't signed out by this change.
      const legacy = window.localStorage.getItem(key);
      if (legacy !== null) {
        setCookieItem(key, legacy);
        window.localStorage.removeItem(key);
      }
      return legacy;
    },
    setItem(key, value) {
      setCookieItem(key, value);
    },
    removeItem(key) {
      removeChunks(key, 0);
      window.localStorage.removeItem(key);
    },
  };
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { storage: createSharedStorage() },
});
