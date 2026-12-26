import { supabase } from '@/lib/supabase';

// Server side of /api/stocks and /api/prices. Every visitor gets the same answer, so the
// cache in front of the site (Cloudflare) serves almost all requests and the database is read only a few times a minute.

const PAGE = 1000; // Supabase returns at most 1,000 rows per request

export interface PriceFile {
  as_of: string | null;
  // symbol -> [price, change, change %, day high, day low, volume]. Left out when nothing is new.
  prices?: Record<string, [number, number, number, number | null, number | null, number | null]>;
}

export async function readActiveStocks(columns: string) {
  // Read the time first: if a price pass lands during the read, the next check fetches it again.
  const { data: status, error } = await supabase.from('price_feed_status').select('last_success_at').maybeSingle();
  if (error) throw new Error(error.message);
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('stocks').select(columns).eq('is_active', true).order('symbol').range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data as unknown as Record<string, unknown>[]));
    if (data.length < PAGE) break;
  }
  if (!rows.length) throw new Error('No active stocks');
  return { as_of: (status?.last_success_at ?? null) as string | null, rows };
}

// Shares one read between requests that reach the server together, or within `ms`.
// Failed reads are not kept.
export function remember<T>(ms: number, read: () => Promise<T>) {
  let saved: { until: number; value: Promise<T> } | null = null;
  return () => {
    if (saved && Date.now() < saved.until) return saved.value;
    const mine = { until: Date.now() + ms, value: read() };
    saved = mine;
    mine.value.catch(() => { if (saved === mine) saved = null; });
    return mine.value;
  };
}

export async function cachedJson(seconds: number, body: () => Promise<unknown>) {
  try {
    return Response.json(await body(), {
      headers: { 'Cache-Control': `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds}` },
    });
  } catch (e) {
    console.error('market feed error:', e);
    return Response.json({ error: 'Prices are unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
