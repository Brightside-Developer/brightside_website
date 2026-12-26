import type { NextRequest } from 'next/server';
import { cachedJson, readActiveStocks, remember, type PriceFile } from '@/lib/marketFeed';

export const dynamic = 'force-dynamic';

const read = remember(15_000, async () => {
  const { as_of, rows } = await readActiveStocks('symbol, price, change, changePercent, dayHigh, dayLow, volume');
  return { as_of, prices: Object.fromEntries(rows.map(r => [r.symbol, [r.price, r.change, r.changePercent, r.dayHigh, r.dayLow, r.volume]])) } as PriceFile;
});

// ?since=<as_of the browser already has> gets a tiny answer when there is nothing newer.
export function GET(request: NextRequest) {
  const since = request.nextUrl.searchParams.get('since');
  return cachedJson(30, async (): Promise<PriceFile> => {
    const file = await read();
    return since && since === file.as_of ? { as_of: file.as_of } : file;
  });
}
