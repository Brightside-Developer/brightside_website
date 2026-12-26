import { cachedJson, readActiveStocks, remember } from '@/lib/marketFeed';

export const dynamic = 'force-dynamic';

const COLUMNS = 'symbol, name, price, change, changePercent, volume, dayHigh, dayLow, high52w, low52w, bid, ask, market_cap, pe_ratio, revenue_growth, open_price, close_price, avg_daily_chg';

const read = remember(60_000, () => readActiveStocks(COLUMNS));

// The full stock list, loaded once per visit. /api/prices then keeps it current.
export function GET() {
  return cachedJson(300, async () => {
    const { as_of, rows } = await read();
    return { as_of, stocks: rows };
  });
}
