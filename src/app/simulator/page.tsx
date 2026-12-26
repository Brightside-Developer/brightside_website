'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { SIMULATOR_AUTH_URL, useSiteHref } from '@/lib/site';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import AdminPanel from '@/components/simulator/AdminPanel';
import type { PriceFile } from '@/lib/marketFeed';
import { Chart, registerables } from 'chart.js/auto';
import {
  FaChevronDown,
  FaMagnifyingGlass,
  FaSpinner,
  FaCircleCheck,
  FaCircleXmark,
  FaArrowTrendUp,
  FaArrowTrendDown,
} from 'react-icons/fa6';

Chart.register(...registerables);

interface StockData {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number;
  dayHigh?: number;
  dayLow?: number;
  high52w?: number;
  low52w?: number;
  bid?: number;
  ask?: number;
  market_cap?: number;
  pe_ratio?: number;
  revenue_growth?: number;
  open_price?: number;
  close_price?: number;
  avg_daily_chg?: number;
}

// Single source of truth for mapping a raw `stocks` row into StockData. Keeps the 18 columns in one place so
// adding/renaming a column only touches here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToStock(row: any): StockData {
  return {
    symbol: row.symbol,
    name: row.name,
    price: row.price,
    change: row.change,
    changePercent: row.changePercent,
    volume: row.volume,
    dayHigh: row.dayHigh,
    dayLow: row.dayLow,
    high52w: row.high52w,
    low52w: row.low52w,
    bid: row.bid,
    ask: row.ask,
    market_cap: row.market_cap,
    pe_ratio: row.pe_ratio,
    revenue_growth: row.revenue_growth,
    open_price: row.open_price,
    close_price: row.close_price,
    avg_daily_chg: row.avg_daily_chg,
  };
}

interface Holding {
  shares: number;
  avgCost: number;
}

interface ShortPosition {
  shares: number;
  avgShortPrice: number;
}

type OrderType = 'BUY' | 'SELL' | 'SHORT' | 'COVER';

interface TradeEntry {
  id: string;
  date: string;
  type: OrderType | 'SPLIT' | 'DIVIDEND' | 'MERGER' | 'WRITEOFF';
  ticker: string;
  name: string;
  shares: number;
  price: number;
  total: number;
  note?: string | null;
  firstPrice?: number | null;  // the price before the nightly check or a correction changed it
  corrected?: boolean;
  cancelled?: boolean;
}

interface PortfolioSnapshot {
  t: number;
  v: number;
}

interface Competition {
  id: string;           // UUID
  name: string;
  admin_user_id: string;
  starting_cash: number;
  start_date: string;
  end_date: string;
  status: string;       // 'open' | 'active' | 'ended' etc.
  created_at: string;
  visibility: string;
}

const COMPETITION_COLUMNS = 'id, name, admin_user_id, starting_cash, start_date, end_date, status, created_at, visibility';

interface Team {
  id: string;
  name: string;
  cash: number;
  holdings: Record<string, unknown>;
  total_value: number;
  closed_trades: number;
  winning_trades: number;
  members: { name: string; joined: boolean; me: boolean }[];
}

// An order placed while the market was closed. It fills at the next opening price.
interface PendingOrder {
  id: number;
  team_id: string | null;
  type: OrderType;
  symbol: string;
  shares: number;
  status: 'pending' | 'filled' | 'rejected' | 'cancelled';
  reason: string | null;
  created_at: string;
}

interface MarketStatus {
  state: 'open' | 'opening' | 'closed' | 'stale';
  session_open: string | null;
}

interface LeaderboardEntry {
  rank: number;
  display_name: string;
  total_value: number;
  return_pct: number;
  is_mine: boolean;
}

type CompStatus = 'enrolling' | 'active' | 'ended';

function getCompStatus(comp: Competition): CompStatus {
  const s = comp.status?.toLowerCase() ?? '';
  if (s === 'ended' || s === 'completed' || s === 'closed') return 'ended';
  // Otherwise by date in New York, like the server, which decides whether a trade is allowed.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  if (today > comp.end_date) return 'ended';
  if (today >= comp.start_date) return 'active';
  return 'enrolling';
}

// Competition dates have no time zone. new Date('2027-02-01') would be Jan 31 in the US.
function formatDay(date: string) {
  return new Date(`${date}T00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// Splits the stored holdings JSON (shorts use SHORT:<symbol> keys) into longs and shorts.
function normalizeHoldings(raw: Record<string, unknown>) {
  const normalizedHoldings: Record<string, Holding> = {};
  const normalizedShorts: Record<string, ShortPosition> = {};
  Object.keys(raw).forEach(key => {
    if (key.startsWith('SHORT:')) {
      const val = raw[key] as { shares?: number; avgShortPrice?: number } | null;
      normalizedShorts[key.slice(6)] = { shares: val?.shares || 0, avgShortPrice: val?.avgShortPrice || 0 };
    } else {
      const val = raw[key] as number | { shares?: number; avgCost?: number } | null;
      normalizedHoldings[key] = typeof val === 'number'
        ? { shares: val, avgCost: 0 }
        : { shares: (val as { shares?: number })?.shares || 0, avgCost: (val as { avgCost?: number })?.avgCost || 0 };
    }
  });
  return { normalizedHoldings, normalizedShorts };
}

const TRADE_LOG_LIMIT = 200;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToTrade(row: any): TradeEntry {
  return {
    id: String(row.id),
    date: row.created_at,
    type: row.type,
    ticker: row.symbol,
    name: row.name || row.symbol,
    shares: row.shares,
    price: row.price,
    total: row.total,
    note: row.note,
    firstPrice: row.first_price,
    corrected: !!row.corrected_at,
    cancelled: row.voided,
  };
}

// Trade history from the server. Trades made before portfolio_log existed are only in
// this browser's cache, so older cached entries are kept after the server ones.
async function fetchTradeLog(owner: { uid: string } | { team_id: string }, cached: TradeEntry[]): Promise<TradeEntry[]> {
  const isTeam = 'team_id' in owner;
  const { data, error } = await supabase.from('portfolio_log')
    .select('id, created_at, type, symbol, name, shares, price, total, note, first_price, corrected_at, voided')
    .match(owner)
    .order('id', { ascending: false })
    .limit(TRADE_LOG_LIMIT);
  if (error || !data) {
    console.error('trade log load error:', error?.message);
    return cached;
  }
  const trades = data.filter(r => r.symbol).map(mapRowToTrade);
  if (isTeam) return trades;
  const ids = new Set(trades.map(t => t.id));
  const oldest = trades.length ? Date.parse(trades[trades.length - 1].date) : Infinity;
  const older = cached.filter(t => !ids.has(t.id) && Date.parse(t.date) < oldest);
  return [...trades, ...older].slice(0, TRADE_LOG_LIMIT);
}

function readCachedTrades(key: string): TradeEntry[] {
  try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; }
}

export default function Simulator() {
  const { user, authLoading, isBanned, isAdmin } = useAuth();

  const [activeTab, setActiveTab] = useState<'portfolio' | 'stocks'>('portfolio');
  const [gameMode, setGameMode] = useState<'main' | 'competition' | 'leaderboard' | 'admin'>('main');
  const [cash, setCash] = useState<number>(100000.0);
  const [holdings, setHoldings] = useState<Record<string, Holding>>({});
  const [marketData, setMarketData] = useState<Record<string, StockData>>({});
  const [historyCache, setHistoryCache] = useState<Record<string, { date: string; price: number }[]>>({});

  const [detailTicker, setDetailTicker] = useState<string | null>(null);
  const [detailRange, setDetailRange] = useState<string>('1M');
  const [stocksSortCol, setStocksSortCol] = useState<keyof StockData>('volume');
  const [stocksSortDir, setStocksSortDir] = useState<-1 | 1>(-1);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showSearchResults, setShowSearchResults] = useState<boolean>(false);

  const [shorts, setShorts] = useState<Record<string, ShortPosition>>({});
  const [compShorts, setCompShorts] = useState<Record<string, ShortPosition>>({});

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalTicker, setModalTicker] = useState<string>('');
  const [modalType, setModalType] = useState<'BUY' | 'SELL' | 'SHORT' | 'COVER'>('BUY');
  const [modalQty, setModalQty] = useState<string>('');
  const [modalError, setModalError] = useState<string>('');
  const [modalSuccess, setModalSuccess] = useState<string>('');
  const [modalMode, setModalMode] = useState<'main' | 'competition'>('main');

  const [isDark, setIsDark] = useState<boolean>(false);
  const [marketLoading, setMarketLoading] = useState<boolean>(true);
  const [tradeInFlight, setTradeInFlight] = useState<boolean>(false);
  const pendingOrder = useRef<{ key: string; id: string } | null>(null);

  const [tradeLog, setTradeLog] = useState<TradeEntry[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);
  const [stocksPage, setStocksPage] = useState(0);
  const [tableSearch, setTableSearch] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const lastSnapRef = useRef<number>(0);
  const sessionSnapDone = useRef(false);
  const STOCKS_PER_PAGE = 50;

  const [competition, setCompetition] = useState<Competition | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [market, setMarket] = useState<MarketStatus | null>(null);
  const [checkedDay, setCheckedDay] = useState<string | null>(null);
  const siteHref = useSiteHref();
  const [compCash, setCompCash] = useState(100000);
  const [compHoldings, setCompHoldings] = useState<Record<string, Holding>>({});
  const [compTradeLog, setCompTradeLog] = useState<TradeEntry[]>([]);
  const [compSnapshots, setCompSnapshots] = useState<PortfolioSnapshot[]>([]);
  const [compLoading, setCompLoading] = useState(false);
  const [compRetry, setCompRetry] = useState(0);

  const [lbTab, setLbTab] = useState<'main' | 'competition'>('main');
  const [mainLb, setMainLb] = useState<LeaderboardEntry[]>(() => {
    try { return JSON.parse(localStorage.getItem('lb_practice') ?? '[]'); } catch { return []; }
  });
  const [compLb, setCompLb] = useState<LeaderboardEntry[]>(() => {
    try { return JSON.parse(localStorage.getItem('lb_teams') ?? '[]'); } catch { return []; }
  });
  const [lbLoading, setLbLoading] = useState(false);
  const [lbLoaded, setLbLoaded] = useState(false);
  const [lbError, setLbError] = useState(false);
  const [compError, setCompError] = useState(false);
  const [pageOpenedAt] = useState(() => Date.now());

  const portfolioChartRef = useRef<HTMLCanvasElement | null>(null);
  const compPortfolioChartRef = useRef<HTMLCanvasElement | null>(null);
  const detailChartRef = useRef<HTMLCanvasElement | null>(null);
  const portfolioChartInst = useRef<Chart | null>(null);
  const compPortfolioChartInst = useRef<Chart | null>(null);
  const detailChartInst = useRef<Chart | null>(null);

  const formatMoney = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

  const formatVolume = (v?: number) => {
    if (v === undefined || v === null) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return v.toString();
  };

  const formatMktCap = (v?: number) => {
    if (v === undefined || v === null) return '—';
    if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    return '$' + v.toLocaleString();
  };

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsDark(document.documentElement.classList.contains('dark'));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const cachedState = localStorage.getItem('game_state');
    if (cachedState) {
      try {
        const data = JSON.parse(cachedState);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (data.cash !== undefined) setCash(data.cash);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (data.holdings) setHoldings(data.holdings);
      } catch {}
    }

    const cachedMarket = localStorage.getItem('market_data_lite');
    if (cachedMarket) {
      try {
        const parsed = JSON.parse(cachedMarket);
        const map: Record<string, StockData> = {};
        Object.keys(parsed).forEach(symbol => {
          map[symbol] = { symbol, ...parsed[symbol] };
        });
        setMarketData(map);
        setMarketLoading(false);
      } catch {}
    }

    try {
      const t = localStorage.getItem('trade_log');
      if (t) setTradeLog(JSON.parse(t));
    } catch {}
    try {
      const w = localStorage.getItem('watchlist');
      if (w) setWatchlist(JSON.parse(w));
    } catch {}
    try {
      const s = localStorage.getItem('portfolio_snapshots');
      if (s) {
        const parsed: PortfolioSnapshot[] = JSON.parse(s);
        setSnapshots(parsed);
        if (parsed.length > 0) lastSnapRef.current = parsed[parsed.length - 1].t;
      }
    } catch {}
  }, []);

  useEffect(() => {
    // Prices come from two shared, cached files instead of the database: the full list once,
    // then a small price file every minute. `asOf` is the time of the prices we already have.
    let mounted = true;
    let loaded = false;
    let busy = false;
    let asOf: string | null = null;

    const loadStocks = async () => {
      const res = await fetch('/api/stocks');
      if (!res.ok) throw new Error(`stocks: ${res.status}`);
      const { as_of, stocks } = await res.json() as { as_of: string | null; stocks: StockData[] };
      if (!mounted) return;
      const fullMarket = Object.fromEntries(stocks.map(row => [row.symbol, mapRowToStock(row)]));
      setMarketData(prev => ({ ...prev, ...fullMarket }));
      setMarketLoading(false);
      asOf = as_of;
      loaded = true;
      try { localStorage.setItem('market_data_lite', JSON.stringify(fullMarket)); } catch {}
    };

    const loadPrices = async () => {
      const res = await fetch(`/api/prices${asOf ? `?since=${encodeURIComponent(asOf)}` : ''}`);
      if (!res.ok) throw new Error(`prices: ${res.status}`);
      const { as_of, prices } = await res.json() as PriceFile;
      // The cache can briefly hold an older file than the one we have.
      if (!mounted || !prices || (asOf && as_of && Date.parse(as_of) <= Date.parse(asOf))) return;
      asOf = as_of;
      setMarketData(prev => {
        const next = { ...prev };
        for (const [symbol, [price, change, changePercent, dayHigh, dayLow, volume]] of Object.entries(prices)) {
          if (next[symbol]) next[symbol] = { ...next[symbol], price, change, changePercent, dayHigh: dayHigh ?? undefined, dayLow: dayLow ?? undefined, volume: volume ?? 0 };
        }
        return next;
      });
    };

    const update = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        if (!loaded) await loadStocks();
        if (mounted) await loadPrices();
      } catch (e) {
        console.error('price update error:', e); // keeps the prices on screen and tries again in a minute
      } finally {
        busy = false;
      }
    };

    update();
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      mounted = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  // Soft timeout: resolves to fallback instead of rejecting, so one slow query
  // doesn't block everything else.
  function withTimeout<T>(p: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
    return Promise.race([Promise.resolve(p), new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms))]);
  }

  const applyTeam = useCallback((t: Team) => {
    setTeam(t);
    setCompCash(t.cash);
    const { normalizedHoldings, normalizedShorts } = normalizeHoldings(t.holdings || {});
    setCompHoldings(normalizedHoldings);
    setCompShorts(normalizedShorts);
  }, []);

  // Counts trades and resets made here, so an answer that was already on its way can't undo them on screen.
  const localChanges = useRef(0);
  const gameUpdatedAt = useRef<string | null>(null);

  // Main game: picks up filled orders, splits and automatic closing done on the server.
  const loadGame = useCallback(async (uid: string, isMounted: () => boolean) => {
    const before = localChanges.current;
    const { data, error } = await supabase.from('game_state').select('cash, holdings, updated_at').eq('uid', uid).maybeSingle();
    if (error) { console.error('portfolio check error:', error.message); return; }
    if (!data || !isMounted() || before !== localChanges.current || data.updated_at === gameUpdatedAt.current) return;
    gameUpdatedAt.current = data.updated_at;
    const { normalizedHoldings, normalizedShorts } = normalizeHoldings(data.holdings || {});
    setCash(data.cash);
    setHoldings(normalizedHoldings);
    setShorts(normalizedShorts);
    try { localStorage.setItem('game_state', JSON.stringify({ cash: data.cash, holdings: normalizedHoldings })); } catch {}
    const log = await fetchTradeLog({ uid }, readCachedTrades('trade_log'));
    if (!isMounted() || before !== localChanges.current) return;
    setTradeLog(log);
    try { localStorage.setItem('trade_log', JSON.stringify(log)); } catch {}
  }, []);

  // my_team also links this account to its team the first time, by confirmed email.
  const loadTeam = useCallback(async (compId: string, isMounted: () => boolean) => {
    const before = localChanges.current;
    const { data, error } = await supabase.rpc('my_team', { p_competition_id: compId });
    if (error) { console.error('team load error:', error.message); return; }
    if (!isMounted() || before !== localChanges.current) return;
    if (!data) { setTeam(null); return; }
    applyTeam(data as Team);
    const logKey = `comp_trade_log_${compId}`;
    const log = await fetchTradeLog({ team_id: (data as Team).id }, readCachedTrades(logKey));
    if (!isMounted() || before !== localChanges.current) return;
    setCompTradeLog(log);
    try { localStorage.setItem(logKey, JSON.stringify(log)); } catch {}
  }, [applyTeam]);

  const loadOrders = useCallback(async () => {
    const [{ data: status }, { data: rows }, { data: feed }] = await Promise.all([
      supabase.rpc('market_status').maybeSingle(),
      supabase.from('pending_orders').select('id, team_id, type, symbol, shares, status, reason, created_at').order('id', { ascending: false }).limit(100),
      supabase.from('price_feed_status').select('prices_checked_day').maybeSingle(),
    ]);
    if (feed) setCheckedDay(feed.prices_checked_day);
    if (status) setMarket(status as MarketStatus);
    if (rows) setOrders(rows as PendingOrder[]);
  }, []);

  // Orders fill on the server, and a teammate can trade at any time, so check once a minute while the page is visible.
  const competitionId = competition?.id;
  useEffect(() => {
    if (!user?.id) return;
    let mounted = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadOrders();
    const uid = user.id;
    const check = () => {
      if (document.hidden) return;
      loadOrders();
      loadGame(uid, () => mounted);
      if (competitionId) loadTeam(competitionId, () => mounted);
    };
    const t = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { mounted = false; clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, [user?.id, competitionId, loadOrders, loadGame, loadTeam]);

  // Stocks that left the list (is_active = false) are not in the market data, but people may still hold them.
  const heldSymbols = [...new Set([holdings, shorts, compHoldings, compShorts].flatMap(h => Object.keys(h)))].sort().join(',');
  useEffect(() => {
    if (marketLoading || !heldSymbols) return;
    supabase.from('stocks').select('*').eq('is_active', false).in('symbol', heldSymbols.split(',')).then(({ data }) => {
      if (data?.length) setMarketData(prev => ({ ...prev, ...Object.fromEntries(data.map(row => [row.symbol, mapRowToStock(row)])) }));
    });
  }, [heldSymbols, marketLoading]);

  useEffect(() => {
    // Gate on user (from the cached token) NOT the React `session` state —
    // getSession() can fail to resolve, leaving `session` null forever, which
    // would silently block every data load. The supabase client attaches the
    // JWT from localStorage automatically, so user?.id is the reliable trigger.
    if (!user?.id) return;
    let mounted = true;

    fetchTradeLog({ uid: user.id }, readCachedTrades('trade_log')).then(log => {
      if (!mounted) return;
      setTradeLog(log);
      try { localStorage.setItem('trade_log', JSON.stringify(log)); } catch {}
    });

    const loadAll = async () => {
      if (mounted) { setCompLoading(true); setCompError(false); }
      try {
        // Fire game_state + competitions in parallel — neither depends on the other.
        // Use a distinct timeout sentinel so a slow DB never looks like "no row exists".
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const TIMED_OUT = { data: null, error: { message: 'timeout' } } as any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const [gsResult, compsResult] = await Promise.all([
          withTimeout<any>(
            supabase.from('game_state').select('cash, holdings').eq('uid', user.id).maybeSingle(),
            20000, TIMED_OUT
          ),
          withTimeout<any>(
            supabase.from('competitions').select(COMPETITION_COLUMNS).order('start_date', { ascending: false }).limit(1),
            20000, { data: null, error: null }
          ),
        ]);

        if (!mounted) return;

        // Process game_state — only create new state if row genuinely doesn't exist
        // (no data AND no error). A timeout produces an error sentinel, so we skip
        // the reset path and keep whatever localStorage has.
        if (gsResult.data) {
          const newCash = gsResult.data.cash ?? 100000.0;
          const { normalizedHoldings, normalizedShorts } = normalizeHoldings(gsResult.data.holdings || {});
          setCash(newCash);
          setHoldings(normalizedHoldings);
          setShorts(normalizedShorts);
          localStorage.setItem('game_state', JSON.stringify({ cash: newCash, holdings: normalizedHoldings }));
        } else if (!gsResult.error) {
          // Null read with no error: either a genuine new user OR an auth race
          // where the JWT wasn't attached yet. Create the row only if absent
          // (ensure_game_state won't overwrite existing data), but do NOT reset
          // the UI state — a genuine new user already shows the 100k/{} defaults,
          // and a false-null keeps whatever the cache loaded. This prevents the
          // "portfolio reset to 100k" bug without depending on session state.
          const { error } = await supabase.rpc('ensure_game_state');
          if (error) console.error('ensure_game_state error:', error.message);
        } else {
          console.warn('game_state load timed out — keeping cached state');
        }

        // Process competitions
        if (!compsResult.data || compsResult.data.length === 0) {
          if (compsResult.error) setCompError(true);
          return;
        }
        const comp = compsResult.data[0] as Competition;
        setCompetition(comp);

        // Show the cached trade log first; the server copy replaces it below.
        // Chart snapshots are not stored server-side, so localStorage is their only copy.
        try {
          const ctl = localStorage.getItem(`comp_trade_log_${comp.id}`);
          if (ctl) setCompTradeLog(JSON.parse(ctl));
          const csnaps = localStorage.getItem(`comp_snapshots_${comp.id}`);
          if (csnaps) setCompSnapshots(JSON.parse(csnaps));
        } catch {}

        await loadTeam(comp.id, () => mounted);
      } catch (e) {
        console.error('loadAll error:', e);
        if (mounted) setCompError(true);
      } finally {
        if (mounted) setCompLoading(false);
      }
    };

    loadAll();
    return () => {
      mounted = false;
    };
  }, [user?.id, compRetry, loadTeam]);

  // Visitors who are not logged in can still see the competition and its leaderboard.
  useEffect(() => {
    if (authLoading || user) return;
    supabase.from('competitions').select(COMPETITION_COLUMNS).order('start_date', { ascending: false }).limit(1).then(({ data }) => {
      if (data?.[0]) setCompetition(data[0] as Competition);
    });
  }, [authLoading, user]);

  const { totalValue, returnAmt, returnPct, holdingsList } = useMemo(() => {
    let holdingsTotal = 0;
    const list = Object.keys(holdings).map(ticker => {
      const h = holdings[ticker];
      const shares = h.shares;
      const avgCost = h.avgCost;
      const currentPrice = marketData[ticker]?.price || avgCost;
      const name = marketData[ticker]?.name || ticker;
      const invested = shares * avgCost;
      const currentValue = shares * currentPrice;
      holdingsTotal += currentValue;
      const retAmt = invested > 0 ? currentValue - invested : 0;
      const retPct = invested > 0 ? (retAmt / invested) * 100 : 0;
      return { ticker, name, shares, avgCost, currentPrice, invested, currentValue, returnAmt: retAmt, returnPct: retPct };
    }).filter(h => h.shares > 0);

    const shortLiability = Object.keys(shorts).reduce((sum, sym) => {
      return sum + shorts[sym].shares * (marketData[sym]?.price ?? shorts[sym].avgShortPrice);
    }, 0);
    const total = cash + holdingsTotal - shortLiability;
    const rAmt = total - 100000.0;
    const rPct = (rAmt / 100000.0) * 100;
    return { totalValue: total, returnAmt: rAmt, returnPct: rPct, holdingsList: list };
  }, [cash, holdings, shorts, marketData]);

  const {
    totalValue: compTotalValue,
    returnAmt: compReturnAmt,
    returnPct: compReturnPct,
    holdingsList: compHoldingsList,
  } = useMemo(() => {
    const baseline = competition?.starting_cash ?? 100000;
    let holdingsTotal = 0;
    const list = Object.keys(compHoldings).map(ticker => {
      const h = compHoldings[ticker];
      const shares = h.shares;
      const avgCost = h.avgCost;
      const currentPrice = marketData[ticker]?.price || avgCost;
      const name = marketData[ticker]?.name || ticker;
      const invested = shares * avgCost;
      const currentValue = shares * currentPrice;
      holdingsTotal += currentValue;
      const retAmt = invested > 0 ? currentValue - invested : 0;
      const retPct = invested > 0 ? (retAmt / invested) * 100 : 0;
      return { ticker, name, shares, avgCost, currentPrice, invested, currentValue, returnAmt: retAmt, returnPct: retPct };
    }).filter(h => h.shares > 0);

    const shortLiability = Object.keys(compShorts).reduce((sum, sym) => {
      return sum + compShorts[sym].shares * (marketData[sym]?.price ?? compShorts[sym].avgShortPrice);
    }, 0);
    const total = compCash + holdingsTotal - shortLiability;
    const rAmt = total - baseline;
    const rPct = (rAmt / baseline) * 100;
    return { totalValue: total, returnAmt: rAmt, returnPct: rPct, holdingsList: list };
  }, [compCash, compHoldings, compShorts, marketData, competition]);

  const fetchStockHistory = async (ticker: string) => {
    if (historyCache[ticker]) return historyCache[ticker];
    try {
      const { data } = await supabase
        .from('stock_history')
        .select('prices')
        .eq('symbol', ticker)
        .single();
      const prices = data ? data.prices || [] : [];
      setHistoryCache(prev => ({ ...prev, [ticker]: prices }));
      return prices;
    } catch (e) {
      console.error(`[History] Failed to fetch history for ${ticker}:`, e);
      return [];
    }
  };

  const filterHistory = (history: { date: string; price: number }[], range: string) => {
    const now = new Date();
    let days = 30;
    if (range === '1W') days = 7;
    else if (range === '1M') days = 30;
    else if (range === '3M') days = 90;
    else if (range === '6M') days = 180;
    else if (range === '1Y') days = 365;
    else if (range === '5Y') days = 1825;
    const cutoff = new Date();
    cutoff.setDate(now.getDate() - days);
    return history.filter(h => new Date(h.date) >= cutoff);
  };

  const recordSnapshot = useCallback((value: number, force = false) => {
    const now = Date.now();
    if (!force && now - lastSnapRef.current < 60 * 60 * 1000) return;
    lastSnapRef.current = now;
    setSnapshots(prev => {
      const updated = [...prev, { t: now, v: value }].slice(-365);
      localStorage.setItem('portfolio_snapshots', JSON.stringify(updated));
      return updated;
    });
  }, []);

  const toggleWatchlist = (ticker: string) => {
    setWatchlist(prev => {
      const next = prev.includes(ticker) ? prev.filter(t => t !== ticker) : [...prev, ticker];
      localStorage.setItem('watchlist', JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    if (sessionSnapDone.current) return;
    if (Object.keys(marketData).length === 0) return;
    sessionSnapDone.current = true;
    recordSnapshot(totalValue);
  }, [totalValue, marketData, recordSnapshot]);

  const buildChartConfig = useCallback((snapsArr: PortfolioSnapshot[], dark: boolean) => {
    const first = snapsArr[0].v;
    const last = snapsArr[snapsArr.length - 1].v;
    const isUp = last >= first;
    const borderColor = isUp ? '#2e7d32' : '#d32f2f';
    const backgroundColor = isUp ? 'rgba(46,125,50,0.08)' : 'rgba(211,47,47,0.08)';
    const gridColor = dark ? 'rgba(142,186,126,0.06)' : 'rgba(43,66,36,0.05)';
    const textColor = dark ? '#8fa887' : '#9ca3af';
    return {
      type: 'line' as const,
      data: {
        labels: snapsArr.map(s => {
          const d = new Date(s.t);
          return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }),
        datasets: [{
          label: 'Portfolio Value',
          data: snapsArr.map(s => s.v),
          fill: true,
          borderColor,
          backgroundColor,
          borderWidth: 2,
          pointRadius: snapsArr.length <= 15 ? 3 : 0,
          pointBackgroundColor: borderColor,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            mode: 'index' as const,
            intersect: false,
            callbacks: { label: (ctx: { raw: unknown }) => `Value: ${formatMoney(ctx.raw as number)}` },
          },
        },
        scales: {
          x: { display: true, grid: { display: false }, ticks: { color: textColor, font: { size: 10, family: getComputedStyle(document.body).fontFamily }, maxTicksLimit: 6 } },
          y: { grid: { color: gridColor }, ticks: { color: textColor, font: { size: 10, family: getComputedStyle(document.body).fontFamily }, callback: (v: unknown) => formatMoney(v as number) } },
        },
        elements: { line: { tension: 0.3 } },
      },
    };
  }, []);

  useEffect(() => {
    if (!portfolioChartRef.current) return;
    if (portfolioChartInst.current) { portfolioChartInst.current.destroy(); portfolioChartInst.current = null; }
    if (snapshots.length < 2) return;
    const ctx = portfolioChartRef.current.getContext('2d');
    if (!ctx) return;
    portfolioChartInst.current = new Chart(ctx, buildChartConfig(snapshots, isDark));
    return () => { if (portfolioChartInst.current) { portfolioChartInst.current.destroy(); portfolioChartInst.current = null; } };
  }, [snapshots, isDark, buildChartConfig]);

  useEffect(() => {
    if (!compPortfolioChartRef.current) return;
    if (compPortfolioChartInst.current) { compPortfolioChartInst.current.destroy(); compPortfolioChartInst.current = null; }
    if (compSnapshots.length < 2) return;
    const ctx = compPortfolioChartRef.current.getContext('2d');
    if (!ctx) return;
    compPortfolioChartInst.current = new Chart(ctx, buildChartConfig(compSnapshots, isDark));
    return () => { if (compPortfolioChartInst.current) { compPortfolioChartInst.current.destroy(); compPortfolioChartInst.current = null; } };
  }, [compSnapshots, isDark, buildChartConfig]);

  useEffect(() => {
    if (!detailChartRef.current || !detailTicker) return;
    let active = true;

    const renderChart = async () => {
      const history = await fetchStockHistory(detailTicker);
      if (!active) return;
      const filtered = filterHistory(history, detailRange);
      if (detailChartInst.current) detailChartInst.current.destroy();
      if (!detailChartRef.current) return;
      const ctx = detailChartRef.current.getContext('2d');
      if (!ctx) return;

      const gridColor = isDark ? 'rgba(142, 186, 126, 0.06)' : 'rgba(43, 66, 36, 0.05)';
      const textColor = isDark ? '#8fa887' : '#9ca3af';
      const isUp = filtered.length >= 2 ? filtered[filtered.length - 1].price >= filtered[0].price : true;
      const strokeColor = isUp ? '#2e7d32' : '#d32f2f';
      const fillColor = isUp ? 'rgba(46, 125, 50, 0.06)' : 'rgba(211, 47, 47, 0.06)';

      detailChartInst.current = new Chart(ctx, {
        type: 'line',
        data: {
          labels: filtered.map(d => d.date),
          datasets: [{
            label: 'Price', data: filtered.map(d => d.price),
            fill: true, borderColor: strokeColor, backgroundColor: fillColor,
            borderWidth: 2, pointRadius: 0,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              mode: 'index', intersect: false,
              callbacks: { label: (context) => `Price: ${formatMoney(context.raw as number)}` },
            },
          },
          scales: {
            x: { display: true, grid: { display: false }, ticks: { color: textColor, font: { size: 9, family: getComputedStyle(document.body).fontFamily }, maxTicksLimit: 6 } },
            y: { grid: { color: gridColor }, ticks: { color: textColor, font: { size: 9, family: getComputedStyle(document.body).fontFamily }, callback: (v) => formatMoney(v as number) } },
          },
          elements: { line: { tension: 0.2 } },
        },
      });
    };

    renderChart();
    return () => {
      active = false;
      if (detailChartInst.current) { detailChartInst.current.destroy(); detailChartInst.current = null; }
    };
  }, [detailTicker, detailRange, isDark, historyCache]);

  const sortedStocks = useMemo(() => {
    let list = Object.values(marketData).filter(s => (s.price ?? 0) > 0);
    if (tableSearch.trim()) {
      const q = tableSearch.toUpperCase().trim();
      list = list.filter(s => s.symbol.includes(q) || (s.name || '').toUpperCase().includes(q));
    }
    list.sort((a, b) => {
      if (stocksSortCol === 'symbol') return stocksSortDir * a.symbol.localeCompare(b.symbol);
      if (stocksSortCol === 'volume') return stocksSortDir * (a.price * a.volume - b.price * b.volume);
      return stocksSortDir * (((a[stocksSortCol] as number) || 0) - ((b[stocksSortCol] as number) || 0));
    });
    return list;
  }, [marketData, stocksSortCol, stocksSortDir, tableSearch]);

  const pagedStocks = useMemo(
    () => sortedStocks.slice(stocksPage * STOCKS_PER_PAGE, (stocksPage + 1) * STOCKS_PER_PAGE),
    [sortedStocks, stocksPage]
  );
  const totalPages = Math.ceil(sortedStocks.length / STOCKS_PER_PAGE);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStocksPage(0);
  }, [tableSearch, stocksSortCol]);

  const handleSortChange = (col: keyof StockData) => {
    if (stocksSortCol === col) {
      setStocksSortDir(prev => (prev === -1 ? 1 : -1));
    } else {
      setStocksSortCol(col);
      setStocksSortDir(col === 'symbol' ? 1 : -1);
    }
  };

  const searchMatches = useMemo(() => {
    const query = searchQuery.toUpperCase().trim();
    if (query.length === 0) return [];
    return Object.values(marketData)
      .filter(stock => (stock.price ?? 0) > 0 && (stock.symbol.toUpperCase().includes(query) || (stock.name || '').toUpperCase().includes(query)))
      .slice(0, 8);
  }, [searchQuery, marketData]);

  // The server decides the price, checks cash and dates, and saves the trade (see place_trade
  // in supabase/migrations). The browser only sends the order and shows the result.
  const processTrade = async (type: OrderType, ticker: string, qty: number, mode: 'main' | 'competition' = 'main') => {
    if (!user) return { error: 'Please log in to trade.' };
    if (tradeInFlight) return { error: 'Transaction in progress. Please wait...' };
    if (mode === 'competition' && !competition) return { error: 'No competition loaded.' };
    const compId = mode === 'competition' ? competition!.id : null;

    // After a timeout we can't tell whether the trade went through. Retrying the same order
    // reuses its request id, so the server returns the first result instead of trading twice.
    const orderKey = [compId, type, ticker, qty].join('|');
    if (pendingOrder.current?.key !== orderKey) pendingOrder.current = { key: orderKey, id: crypto.randomUUID() };

    setTradeInFlight(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await withTimeout<any>(
        supabase.rpc('place_trade', {
          p_type: type,
          p_symbol: ticker,
          p_shares: qty,
          p_request_id: pendingOrder.current.id,
          p_competition_id: compId,
        }),
        10000,
        { data: null, error: { message: 'Request timed out — try again.' } }
      );

      if (error) {
        // An error code means the server answered and rejected the order, so the id is finished.
        if (error.code) pendingOrder.current = null;
        console.error('Trade error:', error);
        return { error: error.message || 'Failed to save trade. Check your connection.' };
      }
      pendingOrder.current = null;

      if (data.status === 'pending') {
        loadOrders();
        return { success: true, pending: true };
      }

      localChanges.current++;
      const { normalizedHoldings, normalizedShorts } = normalizeHoldings(data.holdings);
      const entry = mapRowToTrade(data.trade);
      const addEntry = (key: string) => (prev: TradeEntry[]) => {
        const updated = [entry, ...prev.filter(t => t.id !== entry.id)].slice(0, TRADE_LOG_LIMIT);
        try { localStorage.setItem(key, JSON.stringify(updated)); } catch {}
        return updated;
      };

      if (compId) {
        setCompCash(data.cash);
        setCompHoldings(normalizedHoldings);
        setCompShorts(normalizedShorts);
        setCompTradeLog(addEntry(`comp_trade_log_${compId}`));
        const now = Date.now();
        setCompSnapshots(prev => {
          const updated = [...prev, { t: now, v: data.total_value }].slice(-365);
          try { localStorage.setItem(`comp_snapshots_${compId}`, JSON.stringify(updated)); } catch {}
          return updated;
        });
      } else {
        setCash(data.cash);
        setHoldings(normalizedHoldings);
        setShorts(normalizedShorts);
        try { localStorage.setItem('game_state', JSON.stringify({ cash: data.cash, holdings: normalizedHoldings })); } catch {}
        setTradeLog(addEntry('trade_log'));
        recordSnapshot(data.total_value, true);
      }

      return { success: true, price: entry.price };
    } catch (e) {
      console.error('Trade error:', e);
      return { error: 'Failed to process trade. Check connection.' };
    } finally {
      setTradeInFlight(false);
    }
  };

  const openQuickModal = (ticker: string, type: 'BUY' | 'SELL' | 'SHORT' | 'COVER') => {
    setModalMode(gameMode === 'competition' ? 'competition' : 'main');
    setModalTicker(ticker);
    setModalType(type);
    setModalQty('');
    setModalError('');
    setModalSuccess('');
    setIsModalOpen(true);
  };

  const handleModalConfirm = async () => {
    setModalError('');
    setModalSuccess('');
    const qty = parseInt(modalQty);
    if (isNaN(qty) || qty <= 0) { setModalError('Enter a valid number of shares.'); return; }
    const res = await processTrade(modalType, modalTicker, qty, modalMode);
    if (res?.error) {
      setModalError(res.error);
    } else {
      const verb = { BUY: 'buy', SELL: 'sell', SHORT: 'short', COVER: 'cover' }[modalType];
      const actionLabel = modalType === 'BUY' ? 'Bought' : modalType === 'SELL' ? 'Sold' : modalType === 'SHORT' ? 'Shorted' : 'Covered';
      if (res.pending) setModalSuccess(`Order placed: ${verb} ${qty} share${qty !== 1 ? 's' : ''} of ${modalTicker} at the next opening price.`);
      else setModalSuccess(`${actionLabel} ${qty} share${qty !== 1 ? 's' : ''} of ${modalTicker}${res.price ? ` at ${formatMoney(res.price)}` : ''}!`);
      setModalQty('');
      setTimeout(() => setIsModalOpen(false), res.pending ? 3000 : 1500);
    }
  };

  const resetPortfolio = async () => {
    if (!user) return;
    const { error } = await supabase.rpc('reset_portfolio');
    if (error) {
      console.error('reset error:', error);
      alert('Could not reset: ' + error.message);
    } else {
      localChanges.current++;
      loadOrders();
      setCash(100000.0);
      setHoldings({});
      setShorts({});
      localStorage.setItem('game_state', JSON.stringify({ cash: 100000.0, holdings: {} }));
    }
  };

  const cancelOrder = async (id: number) => {
    const { error } = await supabase.rpc('cancel_order', { p_order_id: id });
    if (error) alert(error.message);
    loadOrders();
  };

  const loadLeaderboard = async () => {
    if (lbLoading) return;
    setLbLoading(true);
    setLbError(false);
    try {
      const TIMEOUT = 20000;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fallback: any = { data: null };
      const [mainResult, compResult] = await Promise.all([
        withTimeout<any>(supabase.rpc('get_practice_leaderboard'), TIMEOUT, fallback),
        competition
          ? withTimeout<any>(supabase.rpc('get_team_leaderboard', { p_competition_id: competition.id }), TIMEOUT, fallback)
          : Promise.resolve({ data: [] }),
      ]);

      const gotMain = Array.isArray(mainResult.data);
      const gotComp = Array.isArray(compResult.data);

      if (!gotMain && !gotComp) {
        setLbError(true);
        setLbLoaded(false);
      } else {
        if (gotMain) {
          setMainLb(mainResult.data as LeaderboardEntry[]);
          try { localStorage.setItem('lb_practice', JSON.stringify(mainResult.data)); } catch {}
        }
        if (gotComp) {
          setCompLb(compResult.data as LeaderboardEntry[]);
          try { localStorage.setItem('lb_teams', JSON.stringify(compResult.data)); } catch {}
        }
        setLbLoaded(true);
      }
    } catch (err) {
      console.error('Leaderboard load failed:', err);
      setLbError(true);
      setLbLoaded(false);
    } finally {
      setLbLoading(false);
    }
  };

  useEffect(() => {
    if (gameMode === 'leaderboard' && !lbLoaded && !lbLoading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadLeaderboard();
    }
    // If user switches to competition tab and load already timed out (no data, not loading),
    // kick off a fresh load.
    if (gameMode === 'competition' && !compLoading && !competition && user?.id) {
      setCompRetry(r => r + 1);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMode]);

  // Keep the leaderboard current while it is open.
  useEffect(() => {
    if (gameMode !== 'leaderboard') return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      const [main, comp] = await Promise.all([
        supabase.rpc('get_practice_leaderboard'),
        competitionId ? supabase.rpc('get_team_leaderboard', { p_competition_id: competitionId }) : Promise.resolve({ data: null }),
      ]);
      if (main.data) setMainLb(main.data as LeaderboardEntry[]);
      if (comp.data) setCompLb(comp.data as LeaderboardEntry[]);
    }, 60_000);
    return () => clearInterval(t);
  }, [gameMode, competitionId]);

  // Eager background load: fire main leaderboard immediately when user is ready —
  // it doesn't need competition data. Competition leaderboard fires once comp settles.
  useEffect(() => {
    if (lbLoaded || lbLoading || !user?.id) return;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    loadLeaderboard();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Competition leaderboard patch: loadLeaderboard fires before competition state is
  // set, so comp_id is null on the first run. Once competition resolves, fetch it separately.
  useEffect(() => {
    if (!competition?.id) return;
    const TIMEOUT = 20000;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    withTimeout<any>(
      supabase.rpc('get_team_leaderboard', { p_competition_id: competition.id }),
      TIMEOUT, { data: null }
    ).then(result => {
      if (Array.isArray(result.data)) {
        setCompLb(result.data as LeaderboardEntry[]);
        try { localStorage.setItem('lb_teams', JSON.stringify(result.data)); } catch {}
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competition?.id]);

  const selectedStockDetail = detailTicker ? marketData[detailTicker] : null;

  const currentHoldingsForModal = modalMode === 'competition' ? compHoldings : holdings;

  const renderPortfolio = (isComp: boolean) => {
    const tv = isComp ? compTotalValue : totalValue;
    const ra = isComp ? compReturnAmt : returnAmt;
    const rp = isComp ? compReturnPct : returnPct;
    const hl = isComp ? compHoldingsList : holdingsList;
    const c = isComp ? compCash : cash;
    const tl = isComp ? compTradeLog : tradeLog;
    const chartRef = isComp ? compPortfolioChartRef : portfolioChartRef;
    const snaps = isComp ? compSnapshots : snapshots;
    // Matches the server's rule: longs + shorts can't exceed the portfolio's value.
    const sh = isComp ? compShorts : shorts;
    const power = Math.max(0, c - 2 * Object.keys(sh).reduce((sum, k) => sum + sh[k].shares * (marketData[k]?.price ?? sh[k].avgShortPrice), 0));
    const myOrders = orders.filter(o => (isComp ? o.team_id === team?.id : !o.team_id));
    const waiting = myOrders.filter(o => o.status === 'pending');
    // Show what happened to orders that did not go through, for two days.
    const failed = myOrders.filter(o => (o.status === 'rejected' || (o.status === 'cancelled' && !o.reason?.startsWith('Cancelled by')))
      && Date.parse(o.created_at) > pageOpenedAt - 2 * 86400_000);
    const marketNote = market?.state === 'closed' || market?.state === 'opening'
      ? `The market is closed. Orders placed now fill at the next opening price${market.session_open && Date.parse(market.session_open) > pageOpenedAt
          ? ` (${new Date(market.session_open).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} your time)` : ''}.`
      : market?.state === 'stale' ? 'Prices are delayed right now, so trading is paused.' : '';

    return (
      <div className="flex flex-col gap-5">
        {!authLoading && !user && (
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-12 shadow-sm text-center">
            <h3 className="font-serif text-2xl font-bold text-primary dark:text-[#e8f0e0] mb-2">Log in to start trading</h3>
            <p className="text-sm text-[#6b7280] dark:text-[#8fa887] mb-6 max-w-[340px] mx-auto">
              Create a free account to practice with $100,000 in virtual buying power.
            </p>
            <Link
              href={SIMULATOR_AUTH_URL}
              className="bg-primary hover:bg-primary-light dark:bg-primary-light dark:hover:bg-sage text-cream font-bold px-8 py-3.5 rounded-full transition-all shadow-md text-sm inline-block"
            >
              Log In / Sign Up
            </Link>
          </div>
        )}

        {user && marketNote && (
          <div className="text-xs font-semibold px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 text-amber-700 dark:text-amber-400">
            {marketNote}
          </div>
        )}

        {user && waiting.length + failed.length > 0 && (
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm px-6 md:px-8 py-5">
            <h3 className="font-serif text-lg font-bold text-primary dark:text-[#e8f0e0] mb-2">Orders</h3>
            {[...waiting, ...failed].map(o => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm text-primary dark:text-[#e8f0e0] border-t border-primary/4 dark:border-mint/5">
                <span><b>{o.type}</b> {o.shares} {o.symbol}</span>
                {o.status === 'pending'
                  ? <button onClick={() => cancelOrder(o.id)} className="text-xs font-semibold text-rose-600 cursor-pointer">Cancel</button>
                  : <span className="text-xs text-rose-600">{o.status === 'rejected' ? 'Not filled' : 'Cancelled'}: {o.reason}</span>}
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm col-span-2 xl:col-span-1">
            <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[#9ca3af] dark:text-[#6b7d65] block mb-2">Total Value</span>
            <div className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0]">{formatMoney(tv)}</div>
          </div>
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm">
            <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[#9ca3af] dark:text-[#6b7d65] block mb-2">Total Return</span>
            <div className={`font-serif text-2xl font-black ${ra >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {ra >= 0 ? '+' : ''}{formatMoney(ra)}
            </div>
            <div className={`text-xs font-bold mt-1 ${ra >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {ra >= 0 ? '+' : ''}{rp.toFixed(2)}%
            </div>
          </div>
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm">
            <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[#9ca3af] dark:text-[#6b7d65] block mb-2">Cash</span>
            <div className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0]">{formatMoney(c)}</div>
            {power < c && <div className="text-xs text-[#9ca3af] dark:text-[#6b7d65] mt-1">{formatMoney(power)} buying power</div>}
          </div>
          <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm">
            <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[#9ca3af] dark:text-[#6b7d65] block mb-2">Positions</span>
            <div className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0]">{hl.length}</div>
            <div className="text-xs text-[#9ca3af] dark:text-[#6b7d65] mt-1">open</div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm">
          <div className="flex justify-between items-center mb-3">
            <span className="font-mono text-[10px] tracking-wider uppercase text-[#9ca3af] dark:text-[#6b7d65]">Portfolio Allocation</span>
            <div className="flex gap-4 font-mono text-[10px]">
              <span className="flex items-center gap-1.5 text-[#9ca3af] dark:text-[#6b7d65]">
                <span className="w-2 h-2 rounded-sm bg-primary/25 dark:bg-mint/25 inline-block" />
                Cash {((c / Math.max(tv, 1)) * 100).toFixed(1)}%
              </span>
              <span className="flex items-center gap-1.5 text-[#9ca3af] dark:text-[#6b7d65]">
                <span className="w-2 h-2 rounded-sm bg-primary dark:bg-mint inline-block" />
                Invested {(((tv - c) / Math.max(tv, 1)) * 100).toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="h-2 bg-primary/8 dark:bg-mint/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-primary dark:bg-mint rounded-full transition-all duration-700"
              style={{ width: `${Math.max(0, Math.min(100, ((tv - c) / Math.max(tv, 1)) * 100))}%` }}
            />
          </div>
        </div>

        <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-6 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <span className="font-mono text-[10px] tracking-wider uppercase text-[#9ca3af] dark:text-[#6b7d65]">Performance</span>
            {snaps.length >= 2 && (
              <span className={`font-bold text-xs ${ra >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {ra >= 0 ? '+' : ''}{rp.toFixed(2)}% all time
              </span>
            )}
          </div>
          {snaps.length < 2 ? (
            <div className="h-[160px] flex flex-col items-center justify-center gap-2 text-center">
              <p className="text-xs font-semibold text-[#9ca3af] dark:text-[#6b7d65]">No history yet</p>
              <p className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65]">Make your first trade to start tracking performance.</p>
            </div>
          ) : (
            <div className="h-[160px] relative">
              <canvas ref={chartRef} />
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm overflow-hidden">
          <div className="px-6 md:px-8 py-5 border-b border-primary/6 dark:border-mint/8 flex justify-between items-center">
            <h3 className="font-serif text-lg font-bold text-primary dark:text-[#e8f0e0]">Holdings</h3>
            <div className="flex items-center gap-3">
              {hl.length > 0 && (
                <button
                  onClick={() => setActiveTab('stocks')}
                  className="text-xs font-semibold text-primary-light dark:text-mint hover:text-primary dark:hover:text-cream transition-colors cursor-pointer"
                >
                  + Add position
                </button>
              )}
              {user && !isComp && (
                <button
                  onClick={() => {
                    if (confirm('Reset your portfolio? This cannot be undone.')) resetPortfolio();
                  }}
                  className="text-xs font-semibold text-[#9ca3af] dark:text-[#6b7d65] hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {hl.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-8">
              <div className="w-12 h-12 rounded-full bg-primary/6 dark:bg-mint/10 flex items-center justify-center mb-4">
                <FaArrowTrendUp className="text-primary-light dark:text-mint text-lg" />
              </div>
              <p className="font-semibold text-sm text-primary dark:text-[#e8f0e0] mb-1">No positions yet</p>
              <p className="text-xs text-[#9ca3af] dark:text-[#6b7d65] mb-5 max-w-[260px]">
                You have {formatMoney(power)} in buying power ready to invest.
              </p>
              <button
                onClick={() => setActiveTab('stocks')}
                className="bg-primary dark:bg-primary-light hover:bg-primary-light dark:hover:bg-sage text-cream font-bold text-xs px-6 py-2.5 rounded-full transition-all cursor-pointer shadow-sm"
              >
                Browse Markets →
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-primary/6 dark:border-mint/8">
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3.5">Asset</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Shares</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 hidden sm:table-cell">Avg Cost</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Price</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 hidden md:table-cell">Value</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Return</th>
                    <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3.5">Trade</th>
                  </tr>
                </thead>
                <tbody>
                  {hl.map(item => (
                    <tr key={item.ticker} className="border-b border-primary/4 dark:border-mint/5 last:border-0 hover:bg-primary/2 dark:hover:bg-mint/3 transition-colors">
                      <td className="px-6 md:px-8 py-4">
                        <button
                          onClick={() => { setActiveTab('stocks'); setDetailTicker(item.ticker); }}
                          className="text-left cursor-pointer group"
                        >
                          <div className="font-bold text-sm text-primary dark:text-[#e8f0e0] group-hover:text-primary-light dark:group-hover:text-mint transition-colors">{item.ticker}</div>
                          <div className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65] truncate max-w-[140px]">{item.name}</div>
                        </button>
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-sm text-primary dark:text-[#e8f0e0]">{item.shares}</td>
                      <td className="px-4 py-4 text-right text-sm text-primary dark:text-[#e8f0e0] hidden sm:table-cell">{formatMoney(item.avgCost)}</td>
                      <td className="px-4 py-4 text-right text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(item.currentPrice)}</td>
                      <td className="px-4 py-4 text-right text-sm font-semibold text-primary dark:text-[#e8f0e0] hidden md:table-cell">{formatMoney(item.currentValue)}</td>
                      <td className="px-4 py-4 text-right">
                        <div className={`text-sm font-bold ${item.returnAmt >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {item.returnAmt >= 0 ? '+' : ''}{formatMoney(item.returnAmt)}
                        </div>
                        <div className={`text-[10px] font-semibold ${item.returnAmt >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {item.returnPct >= 0 ? '+' : ''}{item.returnPct.toFixed(2)}%
                        </div>
                      </td>
                      <td className="px-6 md:px-8 py-4">
                        <div className="flex gap-1.5 justify-end">
                          <button
                            onClick={() => openQuickModal(item.ticker, 'BUY')}
                            className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-600 hover:text-white px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                          >Buy</button>
                          <button
                            onClick={() => openQuickModal(item.ticker, 'SELL')}
                            className="bg-rose-500/10 text-rose-600 hover:bg-rose-600 hover:text-white px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                          >Sell</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {(() => {
          const currentShorts = isComp ? compShorts : shorts;
          const shortsList = Object.keys(currentShorts).map(sym => {
            const sp = currentShorts[sym];
            const currentPrice = marketData[sym]?.price ?? sp.avgShortPrice;
            const pl = (sp.avgShortPrice - currentPrice) * sp.shares;
            const plPerShare = sp.avgShortPrice - currentPrice;
            return { sym, sp, currentPrice, pl, plPerShare };
          }).filter(s => s.sp.shares > 0);

          if (shortsList.length === 0) return null;
          return (
            <div className="bg-white dark:bg-[#242924] border border-rose-200/60 dark:border-rose-900/30 rounded-[20px] shadow-sm overflow-hidden">
              <div className="px-6 md:px-8 py-5 border-b border-rose-100/60 dark:border-rose-900/20">
                <h3 className="font-serif text-lg font-bold text-rose-700 dark:text-rose-400">Short Positions</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full">
                  <thead>
                    <tr className="border-b border-rose-100/60 dark:border-rose-900/20">
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3.5">Ticker</th>
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Shares</th>
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 hidden sm:table-cell">Shorted At</th>
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Current</th>
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 hidden md:table-cell">P/L / Share</th>
                      <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3.5">Total P/L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shortsList.map(({ sym, sp, currentPrice, pl, plPerShare }) => (
                      <tr key={sym} className="border-b border-rose-100/40 dark:border-rose-900/15 last:border-0 hover:bg-rose-50/40 dark:hover:bg-rose-900/10 transition-colors">
                        <td className="px-6 md:px-8 py-4">
                          <button
                            onClick={() => { setActiveTab('stocks'); setDetailTicker(sym); }}
                            className="text-left cursor-pointer group"
                          >
                            <div className="font-bold text-sm text-primary dark:text-[#e8f0e0] group-hover:text-primary-light dark:group-hover:text-mint transition-colors">{sym}</div>
                            <div className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65] truncate max-w-[140px]">{marketData[sym]?.name || sym}</div>
                          </button>
                        </td>
                        <td className="px-4 py-4 text-right font-bold text-sm text-primary dark:text-[#e8f0e0]">{sp.shares}</td>
                        <td className="px-4 py-4 text-right text-sm text-primary dark:text-[#e8f0e0] hidden sm:table-cell">{formatMoney(sp.avgShortPrice)}</td>
                        <td className="px-4 py-4 text-right text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(currentPrice)}</td>
                        <td className="px-4 py-4 text-right hidden md:table-cell">
                          <span className={`text-sm font-bold ${plPerShare >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {plPerShare >= 0 ? '+' : ''}{formatMoney(plPerShare)}
                          </span>
                        </td>
                        <td className="px-6 md:px-8 py-4 text-right">
                          <div className={`text-sm font-bold ${pl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {pl >= 0 ? '+' : ''}{formatMoney(pl)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm overflow-hidden">
          <button
            onClick={() => setShowHistory(h => !h)}
            className="w-full px-6 md:px-8 py-5 flex justify-between items-center cursor-pointer"
          >
            <h3 className="font-serif text-lg font-bold text-primary dark:text-[#e8f0e0]">Trade History</h3>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65]">{tl.length} trade{tl.length !== 1 ? 's' : ''}</span>
              <FaChevronDown className={`text-[#9ca3af] text-xs transition-transform duration-200 ${showHistory ? 'rotate-180' : ''}`} />
            </div>
          </button>
          <AnimatePresence initial={false}>
            {showHistory && (
              <motion.div
                key="history-body"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                style={{ overflow: 'hidden' }}
              >
                <div className="border-t border-primary/6 dark:border-mint/8">
                  {tl.length === 0 ? (
                    <p className="px-8 py-8 text-center text-xs text-[#9ca3af] dark:text-[#6b7d65]">No trades recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full">
                        <thead>
                          <tr className="border-b border-primary/6 dark:border-mint/8">
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3">Date</th>
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-4 py-3">Type</th>
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-4 py-3">Ticker</th>
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3">Shares</th>
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3">Price</th>
                            <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tl.map(entry => (
                            <tr key={entry.id} className={`${entry.cancelled ? 'line-through opacity-60 ' : ''}border-b border-primary/4 dark:border-mint/5 last:border-0 hover:bg-primary/2 dark:hover:bg-mint/3 transition-colors`}>
                              <td className="px-6 md:px-8 py-3 font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] whitespace-nowrap">
                                {new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                {' '}
                                {new Date(entry.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </td>
                              <td className="px-4 py-3">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  entry.type === 'BUY' ? 'bg-emerald-500/10 text-emerald-600' :
                                  entry.type === 'SELL' ? 'bg-rose-500/10 text-rose-600' :
                                  entry.type === 'SHORT' ? 'bg-orange-100 text-orange-700' :
                                  entry.type === 'DIVIDEND' ? 'bg-sky-100 text-sky-700' :
                                  'bg-violet-100 text-violet-700'
                                }`}>
                                  {entry.type}
                                </span>
                                {[entry.note, entry.cancelled ? 'Cancelled by Brightside'
                                  : entry.firstPrice != null && entry.firstPrice !== entry.price && `${entry.corrected ? 'Corrected by Brightside' : 'Price checked'}: was ${formatMoney(entry.firstPrice)}`]
                                  .filter(Boolean).map(text => <div key={String(text)} className="text-[10px] text-[#9ca3af] mt-1 max-w-[220px]">{text}</div>)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">{entry.ticker}</div>
                                <div className="text-[10px] text-[#9ca3af] truncate max-w-[100px]">{entry.name}</div>
                              </td>
                              <td className="px-4 py-3 text-right text-sm font-bold text-primary dark:text-[#e8f0e0]">{entry.shares}</td>
                              <td className="px-4 py-3 text-right text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(entry.price)}</td>
                              <td className="px-6 md:px-8 py-3 text-right text-sm font-bold text-primary dark:text-[#e8f0e0]">{formatMoney(entry.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  };

  const renderMarkets = () => (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 items-start">
      <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm overflow-hidden">
        <div className="px-6 md:px-8 py-5 border-b border-primary/6 dark:border-mint/8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <h3 className="font-serif text-lg font-bold text-primary dark:text-[#e8f0e0]">Markets</h3>
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-44">
              <FaMagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9ca3af] text-[10px] pointer-events-none" />
              <input
                type="text"
                placeholder="Filter stocks…"
                value={tableSearch}
                onChange={e => setTableSearch(e.target.value)}
                className="w-full py-2 pl-8 pr-3 rounded-xl border border-primary/10 dark:border-mint/10 bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-[#e8f0e0] text-xs focus:outline-none focus:border-primary/30 dark:focus:border-mint/30 transition-all"
              />
            </div>
            <span className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] whitespace-nowrap flex items-center gap-1.5 shrink-0">
              {marketLoading ? <span className="inline-block w-14 h-2 bg-primary/10 dark:bg-mint/10 rounded animate-pulse" /> : `${sortedStocks.length.toLocaleString()} stocks`}
            </span>
          </div>
        </div>

        {marketLoading && Object.keys(marketData).length === 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-primary/6 dark:border-mint/8 select-none">
                  <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3.5">Symbol</th>
                  <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Price</th>
                  <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Change</th>
                  <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3.5 hidden sm:table-cell">Volume</th>
                  <th className="w-10 px-3 py-3.5" />
                </tr>
              </thead>
              <tbody className="animate-pulse">
                {Array.from({ length: 12 }).map((_, i) => (
                  <tr key={i} className="border-b border-primary/4 dark:border-mint/5 last:border-0">
                    <td className="px-6 md:px-8 py-3.5">
                      <div className="h-3.5 w-14 bg-primary/10 dark:bg-mint/10 rounded mb-1.5" />
                      <div className="h-2.5 w-24 bg-primary/6 dark:bg-mint/6 rounded" />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="h-3.5 w-16 bg-primary/10 dark:bg-mint/10 rounded ml-auto" />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="h-5 w-16 bg-primary/8 dark:bg-mint/8 rounded-full ml-auto" />
                    </td>
                    <td className="px-6 md:px-8 py-3.5 text-right hidden sm:table-cell">
                      <div className="h-3 w-14 bg-primary/6 dark:bg-mint/6 rounded ml-auto" />
                    </td>
                    <td className="px-3 py-3.5" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-primary/6 dark:border-mint/8 select-none">
                  <th onClick={() => handleSortChange('symbol')} className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3.5 cursor-pointer hover:text-primary dark:hover:text-mint transition-colors">
                    Symbol {stocksSortCol === 'symbol' ? (stocksSortDir === 1 ? '▲' : '▼') : <span className="opacity-35">↕</span>}
                  </th>
                  <th onClick={() => handleSortChange('price')} className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 cursor-pointer hover:text-primary dark:hover:text-mint transition-colors">
                    Price {stocksSortCol === 'price' ? (stocksSortDir === 1 ? '▲' : '▼') : <span className="opacity-35">↕</span>}
                  </th>
                  <th onClick={() => handleSortChange('changePercent')} className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5 cursor-pointer hover:text-primary dark:hover:text-mint transition-colors">
                    Change {stocksSortCol === 'changePercent' ? (stocksSortDir === 1 ? '▲' : '▼') : <span className="opacity-35">↕</span>}
                  </th>
                  <th onClick={() => handleSortChange('volume')} className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3.5 cursor-pointer hover:text-primary dark:hover:text-mint transition-colors hidden sm:table-cell">
                    Volume {stocksSortCol === 'volume' ? (stocksSortDir === 1 ? '▲' : '▼') : <span className="opacity-35">↕</span>}
                  </th>
                  <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-center w-10 px-3 py-3.5">★</th>
                </tr>
              </thead>
              <tbody>
                {pagedStocks.map(stock => {
                  const isUp = stock.change >= 0;
                  const isSelected = detailTicker === stock.symbol;
                  return (
                    <tr
                      key={stock.symbol}
                      onClick={() => setDetailTicker(stock.symbol)}
                      className={`border-b border-primary/4 dark:border-mint/5 last:border-0 cursor-pointer transition-colors ${isSelected ? 'bg-primary/5 dark:bg-mint/8' : 'hover:bg-primary/2 dark:hover:bg-mint/3'}`}
                    >
                      <td className="px-6 md:px-8 py-3.5">
                        <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">{stock.symbol}</div>
                        <div className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65] truncate max-w-[120px]">{stock.name}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(stock.price)}</td>
                      <td className="px-4 py-3.5 text-right">
                        <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full ${isUp ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                          {isUp ? <FaArrowTrendUp className="text-[9px]" /> : <FaArrowTrendDown className="text-[9px]" />}
                          {isUp ? '+' : ''}{stock.changePercent.toFixed(2)}%
                        </span>
                      </td>
                      <td className="px-6 md:px-8 py-3.5 text-right font-mono text-xs text-[#9ca3af] dark:text-[#6b7d65] hidden sm:table-cell">
                        {formatVolume(stock.volume)}
                      </td>
                      <td className="px-3 py-3.5 text-center" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => toggleWatchlist(stock.symbol)}
                          className={`text-base leading-none transition-colors ${watchlist.includes(stock.symbol) ? 'text-amber-400' : 'text-[#d1d5db] dark:text-[#3a4a38] hover:text-amber-400'}`}
                        >★</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {totalPages > 1 && (
              <div className="px-6 md:px-8 py-4 border-t border-primary/6 dark:border-mint/8 flex items-center justify-between">
                <button
                  onClick={() => setStocksPage(p => Math.max(0, p - 1))}
                  disabled={stocksPage === 0}
                  className="text-xs font-semibold text-[#9ca3af] dark:text-[#6b7d65] disabled:opacity-30 hover:text-primary dark:hover:text-mint transition-colors cursor-pointer disabled:cursor-default"
                >← Prev</button>
                <span className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65]">{stocksPage + 1} / {totalPages}</span>
                <button
                  onClick={() => setStocksPage(p => Math.min(totalPages - 1, p + 1))}
                  disabled={stocksPage >= totalPages - 1}
                  className="text-xs font-semibold text-[#9ca3af] dark:text-[#6b7d65] disabled:opacity-30 hover:text-primary dark:hover:text-mint transition-colors cursor-pointer disabled:cursor-default"
                >Next →</button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm sticky top-28 overflow-hidden">
        <div className="p-5 border-b border-primary/6 dark:border-mint/8">
          <div className="relative">
            <FaMagnifyingGlass className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9ca3af] dark:text-[#6b7d65] text-xs pointer-events-none" />
            <input
              type="text"
              placeholder="Search ticker or company…"
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setShowSearchResults(true); }}
              onFocus={() => setShowSearchResults(true)}
              className="w-full py-2.5 pl-9 pr-4 rounded-xl border border-primary/12 dark:border-mint/12 focus:border-primary/40 dark:focus:border-mint/40 focus:outline-none bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-[#e8f0e0] text-sm transition-all placeholder-[#9ca3af] dark:placeholder-[#6b7d65]"
            />
            {showSearchResults && searchQuery.trim().length > 0 && (
              <div className="absolute top-full left-0 right-0 bg-white dark:bg-[#242924] border border-primary/10 dark:border-mint/10 rounded-xl mt-1.5 shadow-xl z-50 max-h-[220px] overflow-y-auto">
                {searchMatches.length > 0 ? searchMatches.map(match => (
                  <div
                    key={match.symbol}
                    onClick={() => { setDetailTicker(match.symbol); setSearchQuery(''); setShowSearchResults(false); }}
                    className="py-2.5 px-4 cursor-pointer flex justify-between items-center border-b border-primary/5 dark:border-mint/5 hover:bg-primary/4 dark:hover:bg-mint/8 last:border-b-0 transition-colors"
                  >
                    <div>
                      <span className="font-bold text-sm text-primary dark:text-[#e8f0e0]">{match.symbol}</span>
                      <span className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65] ml-2">{match.name}</span>
                    </div>
                    <span className="font-bold text-xs text-primary dark:text-[#e8f0e0]">{formatMoney(match.price)}</span>
                  </div>
                )) : (
                  <div className="py-4 px-4 text-center text-xs text-[#9ca3af] dark:text-[#6b7d65] font-semibold">No results</div>
                )}
              </div>
            )}
          </div>
        </div>

        {!selectedStockDetail ? (
          <div>
            {watchlist.length > 0 && (
              <div className="p-5 border-b border-primary/6 dark:border-mint/8">
                <span className="font-mono text-[10px] tracking-wider uppercase text-[#9ca3af] dark:text-[#6b7d65] block mb-3">Watchlist</span>
                <div className="flex flex-col gap-0.5">
                  {watchlist.map(ticker => {
                    const s = marketData[ticker];
                    if (!s) return null;
                    const up = s.change >= 0;
                    return (
                      <div
                        key={ticker}
                        onClick={() => setDetailTicker(ticker)}
                        className="flex items-center justify-between py-2 px-3 rounded-xl hover:bg-primary/4 dark:hover:bg-mint/6 cursor-pointer group transition-colors"
                      >
                        <div>
                          <span className="font-bold text-sm text-primary dark:text-[#e8f0e0]">{ticker}</span>
                          <span className="text-[10px] text-[#9ca3af] dark:text-[#6b7d65] ml-2 hidden sm:inline truncate">{s.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`font-bold text-xs ${up ? 'text-emerald-600' : 'text-rose-600'}`}>{formatMoney(s.price)}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${up ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                            {up ? '+' : ''}{s.changePercent.toFixed(2)}%
                          </span>
                          <button
                            onClick={e => { e.stopPropagation(); toggleWatchlist(ticker); }}
                            className="opacity-0 group-hover:opacity-100 text-[#9ca3af] hover:text-rose-500 text-xs transition-all leading-none"
                            title="Remove"
                          >✕</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex flex-col items-center justify-center py-14 text-center px-8 gap-3">
              <div className="w-12 h-12 rounded-full bg-primary/6 dark:bg-mint/10 flex items-center justify-center">
                <FaMagnifyingGlass className="text-primary-light dark:text-mint" />
              </div>
              <p className="font-semibold text-sm text-primary dark:text-[#e8f0e0]">Select a stock</p>
              <p className="text-xs text-[#9ca3af] dark:text-[#6b7d65] max-w-[200px] leading-relaxed">Click any row in the table or search above.</p>
            </div>
          </div>
        ) : (
          <div className="p-5">
            <div className="flex justify-between items-start mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0]">{selectedStockDetail.symbol}</h3>
                  <button
                    onClick={() => toggleWatchlist(selectedStockDetail.symbol)}
                    className={`text-lg leading-none transition-colors ${watchlist.includes(selectedStockDetail.symbol) ? 'text-amber-400' : 'text-[#d1d5db] dark:text-[#3a4a38] hover:text-amber-400'}`}
                    title={watchlist.includes(selectedStockDetail.symbol) ? 'Remove from watchlist' : 'Add to watchlist'}
                  >★</button>
                </div>
                <div className="text-xs text-[#9ca3af] dark:text-[#6b7d65] truncate max-w-[180px] mt-0.5">{selectedStockDetail.name}</div>
              </div>
              <div className="text-right">
                <div className="text-xl font-black text-primary dark:text-[#e8f0e0]">{formatMoney(selectedStockDetail.price)}</div>
                <div className={`text-xs font-bold mt-0.5 flex items-center gap-1 justify-end ${(selectedStockDetail.change ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {(selectedStockDetail.change ?? 0) >= 0 ? <FaArrowTrendUp className="text-[10px]" /> : <FaArrowTrendDown className="text-[10px]" />}
                  {(selectedStockDetail.change ?? 0) >= 0 ? '+' : ''}{(selectedStockDetail.changePercent ?? 0).toFixed(2)}%
                </div>
              </div>
            </div>

            <div className="h-[180px] w-full relative mb-3">
              <canvas ref={detailChartRef} />
            </div>

            <div className="flex gap-0.5 mb-5">
              {['1W', '1M', '3M', '6M', '1Y', '5Y'].map(range => (
                <button
                  key={range}
                  onClick={() => setDetailRange(range)}
                  className={`flex-1 py-1.5 text-[9px] font-mono font-bold rounded-lg transition-all cursor-pointer ${range === detailRange ? 'bg-primary dark:bg-primary-light text-cream' : 'text-[#9ca3af] dark:text-[#6b7d65] hover:text-primary dark:hover:text-mint hover:bg-primary/5 dark:hover:bg-mint/5'}`}
                >{range}</button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-px bg-primary/6 dark:bg-mint/8 rounded-xl overflow-hidden mb-5">
              {[
                { label: 'Open', value: selectedStockDetail.open_price ? formatMoney(selectedStockDetail.open_price) : '—', cls: '' },
                { label: 'Prev Close', value: selectedStockDetail.close_price ? formatMoney(selectedStockDetail.close_price) : '—', cls: '' },
                { label: 'Day High', value: selectedStockDetail.dayHigh ? formatMoney(selectedStockDetail.dayHigh) : '—', cls: 'text-emerald-600' },
                { label: 'Day Low', value: selectedStockDetail.dayLow ? formatMoney(selectedStockDetail.dayLow) : '—', cls: 'text-rose-600' },
                { label: '52W High', value: selectedStockDetail.high52w ? formatMoney(selectedStockDetail.high52w) : '—', cls: '' },
                { label: '52W Low', value: selectedStockDetail.low52w ? formatMoney(selectedStockDetail.low52w) : '—', cls: '' },
                { label: 'Volume', value: formatVolume(selectedStockDetail.volume), cls: '' },
                { label: 'Market Cap', value: selectedStockDetail.market_cap ? formatMktCap(selectedStockDetail.market_cap) : '—', cls: '' },
                { label: 'P/E Ratio', value: selectedStockDetail.pe_ratio ? selectedStockDetail.pe_ratio.toFixed(1) : '—', cls: '' },
                { label: 'Rev Growth', value: selectedStockDetail.revenue_growth ? `${(selectedStockDetail.revenue_growth * 100).toFixed(1)}%` : '—', cls: selectedStockDetail.revenue_growth && selectedStockDetail.revenue_growth > 0 ? 'text-emerald-600' : selectedStockDetail.revenue_growth && selectedStockDetail.revenue_growth < 0 ? 'text-rose-600' : '' },
                { label: 'Avg Daily Chg', value: selectedStockDetail.avg_daily_chg ? `${selectedStockDetail.avg_daily_chg.toFixed(2)}%` : '—', cls: '' },
                { label: 'Bid / Ask', value: (selectedStockDetail.bid && selectedStockDetail.ask) ? `${formatMoney(selectedStockDetail.bid)} / ${formatMoney(selectedStockDetail.ask)}` : '—', cls: '' },
              ].map(({ label, value, cls }) => (
                <div key={label} className="bg-white dark:bg-[#242924] px-4 py-3 flex justify-between items-center">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-[#9ca3af] dark:text-[#6b7d65]">{label}</span>
                  <span className={`font-bold text-xs ${cls || 'text-primary dark:text-[#e8f0e0]'}`}>{value}</span>
                </div>
              ))}
            </div>

            <div className="relative">
              {!user && (
                <div className="absolute inset-0 bg-white/80 dark:bg-[#242924]/85 backdrop-blur-[3px] rounded-xl flex flex-col items-center justify-center z-10 gap-2">
                  <span className="text-xs font-bold text-primary dark:text-[#e8f0e0]">Log in to trade</span>
                  <Link href={SIMULATOR_AUTH_URL} className="bg-primary hover:bg-primary-light dark:bg-primary-light text-cream font-bold px-5 py-2 rounded-full text-xs transition-all">Sign In</Link>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => openQuickModal(selectedStockDetail.symbol, 'BUY')}
                  disabled={!user}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold py-3 rounded-xl transition-all cursor-pointer text-sm active:scale-98"
                >Buy</button>
                <button
                  onClick={() => openQuickModal(selectedStockDetail.symbol, 'SELL')}
                  disabled={!user || !(gameMode === 'competition' ? compHoldings[selectedStockDetail.symbol]?.shares : holdings[selectedStockDetail.symbol]?.shares)}
                  className="bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold py-3 rounded-xl transition-all cursor-pointer text-sm active:scale-98"
                >Sell</button>
                <button
                  onClick={() => openQuickModal(selectedStockDetail.symbol, 'SHORT')}
                  disabled={!user}
                  className="bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white font-bold py-3 rounded-xl transition-all cursor-pointer text-sm active:scale-98"
                >Short</button>
                <button
                  onClick={() => openQuickModal(selectedStockDetail.symbol, 'COVER')}
                  disabled={!user || !(gameMode === 'competition' ? compShorts[selectedStockDetail.symbol]?.shares : shorts[selectedStockDetail.symbol]?.shares)}
                  className="bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white font-bold py-3 rounded-xl transition-all cursor-pointer text-sm active:scale-98"
                >Cover</button>
              </div>
              {(() => {
                const h = gameMode === 'competition' ? compHoldings[selectedStockDetail.symbol] : holdings[selectedStockDetail.symbol];
                const sp = gameMode === 'competition' ? compShorts[selectedStockDetail.symbol] : shorts[selectedStockDetail.symbol];
                const currentPrice = marketData[selectedStockDetail.symbol]?.price ?? 0;
                return (
                  <div className="mt-2.5 space-y-0.5">
                    {(h?.shares ?? 0) > 0 && (
                      <div className="text-center text-[10px] text-[#9ca3af] dark:text-[#6b7d65] font-mono">
                        You own {h!.shares} share{h!.shares !== 1 ? 's' : ''} · avg {formatMoney(h!.avgCost)}
                      </div>
                    )}
                    {(sp?.shares ?? 0) > 0 && (
                      <div className="text-center text-[10px] text-amber-600 dark:text-amber-400 font-mono">
                        Short: {sp!.shares} share{sp!.shares !== 1 ? 's' : ''} · avg {formatMoney(sp!.avgShortPrice)} · P/L: {(() => {
                          const pl = (sp!.avgShortPrice - currentPrice) * sp!.shares;
                          return <span className={pl >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{pl >= 0 ? '+' : ''}{formatMoney(pl)}</span>;
                        })()}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (isBanned) {
    return (
      <div className="flex-1 flex items-center justify-center bg-warm-white dark:bg-[#1a1f1a] px-6">
        <div className="text-center max-w-sm">
          <div className="w-14 h-14 rounded-full bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center mx-auto mb-5">
            <span className="text-rose-600 dark:text-rose-400 text-2xl">🚫</span>
          </div>
          <h2 className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0] mb-2">Account Suspended</h2>
          <p className="text-sm text-[#6b7280] dark:text-[#8fa887]">
            Your account has been suspended from the simulator. Contact a Brightside administrator if you believe this is a mistake.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 relative bg-warm-white dark:bg-[#1a1f1a]">
      <div className="absolute inset-0 z-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 70% 60% at 70% 50%, rgba(43,66,36,0.05) 0%, transparent 100%)' }} />

      <div className="max-w-[1400px] w-full mx-auto px-6 md:px-12 py-28 relative z-10 flex-1 flex flex-col">

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-8">
          <div>
            <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-primary-light dark:text-mint block mb-1.5">Paper Trading</span>
            <h1 className="font-serif text-3xl font-black text-primary dark:text-[#e8f0e0]">Market Simulator</h1>
          </div>
          <div className="flex gap-1 bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-full p-1 shadow-sm self-start sm:self-auto">
            {([...(['main', 'competition', 'leaderboard'] as const), ...(isAdmin ? ['admin' as const] : [])]).map(mode => (
              <button
                key={mode}
                onClick={() => setGameMode(mode)}
                className={`px-4 py-2 rounded-full text-sm font-bold transition-all duration-200 cursor-pointer capitalize ${
                  gameMode === mode
                    ? 'bg-primary dark:bg-primary-light text-cream shadow-sm'
                    : 'text-[#9ca3af] dark:text-[#6b7d65] hover:text-primary dark:hover:text-mint'
                }`}
              >
                {mode === 'main' ? 'Main Game' : mode === 'competition' ? 'Competition' : mode === 'admin' ? 'Admin' : 'Leaderboard'}
              </button>
            ))}
          </div>
        </div>

        {(gameMode === 'main' || gameMode === 'competition') && (
          <div className="flex gap-1 bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-full p-1 shadow-sm self-start mb-6 w-fit">
            {(['portfolio', 'stocks'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-5 py-1.5 rounded-full text-sm font-bold transition-all duration-200 cursor-pointer ${
                  activeTab === tab
                    ? 'bg-primary/10 dark:bg-mint/15 text-primary dark:text-mint'
                    : 'text-[#9ca3af] dark:text-[#6b7d65] hover:text-primary dark:hover:text-mint'
                }`}
              >
                {tab === 'portfolio' ? 'Portfolio' : 'Markets'}
              </button>
            ))}
          </div>
        )}

        <AnimatePresence mode="wait">

          {gameMode === 'main' && activeTab === 'portfolio' && (
            <motion.div
              key="main-portfolio"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {renderPortfolio(false)}
            </motion.div>
          )}

          {gameMode === 'main' && activeTab === 'stocks' && (
            <motion.div
              key="main-stocks"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {renderMarkets()}
            </motion.div>
          )}

          {gameMode === 'competition' && activeTab === 'portfolio' && (
            <motion.div
              key="comp-portfolio"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {compLoading ? (
                <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[24px] p-8 md:p-12 shadow-sm animate-pulse">
                  <div className="h-2.5 w-24 bg-primary/10 dark:bg-mint/10 rounded mb-3" />
                  <div className="h-7 w-56 bg-primary/10 dark:bg-mint/10 rounded mb-5" />
                  <div className="flex gap-6 mb-7">
                    {[0, 1, 2].map(j => (
                      <div key={j}>
                        <div className="h-2 w-10 bg-primary/6 dark:bg-mint/6 rounded mb-2" />
                        <div className="h-4 w-24 bg-primary/10 dark:bg-mint/10 rounded" />
                      </div>
                    ))}
                  </div>
                  <div className="h-11 w-40 bg-primary/10 dark:bg-mint/10 rounded-full" />
                </div>
              ) : compError ? (
                <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-12 shadow-sm text-center">
                  <p className="text-sm text-[#9ca3af] dark:text-[#6b7d65] mb-4">Could not load competition data.</p>
                  <button
                    onClick={() => { setCompError(false); setCompRetry(n => n + 1); }}
                    className="text-xs font-bold px-5 py-2 rounded-full bg-primary/8 dark:bg-mint/10 text-primary-light dark:text-mint hover:bg-primary/15 dark:hover:bg-mint/20 transition-all cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : !competition ? (
                <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] p-12 shadow-sm text-center">
                  <p className="text-sm text-[#9ca3af] dark:text-[#6b7d65]">No active competition found.</p>
                </div>
              ) : !team ? (
                <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[24px] p-8 md:p-12 shadow-sm">
                  <div className="flex flex-col md:flex-row gap-8 items-start">
                    <div className="flex-1">
                      <span className="font-mono text-[10px] tracking-[0.18em] uppercase text-primary-light dark:text-mint block mb-2">
                        {getCompStatus(competition) === 'enrolling' ? 'Starting Soon' : getCompStatus(competition) === 'active' ? 'Competition Active' : 'Competition Ended'}
                      </span>
                      <h2 className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0] mb-3">{competition.name}</h2>

                      <div className="flex gap-6 mb-6">
                        <div>
                          <div className="font-mono text-[9px] uppercase tracking-wider text-[#9ca3af] dark:text-[#6b7d65] mb-1">Start</div>
                          <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">
                            {formatDay(competition.start_date)}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[9px] uppercase tracking-wider text-[#9ca3af] dark:text-[#6b7d65] mb-1">End</div>
                          <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">
                            {formatDay(competition.end_date)}
                          </div>
                        </div>
                        <div>
                          <div className="font-mono text-[9px] uppercase tracking-wider text-[#9ca3af] dark:text-[#6b7d65] mb-1">Starting Cash</div>
                          <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(competition.starting_cash)}</div>
                        </div>
                      </div>

                      <p className="mb-6 text-sm"><Link href={siteHref('/competition-rules')} className="font-semibold text-primary-light dark:text-mint underline">Read the rules</Link></p>

                      {!user ? (
                        <Link href={SIMULATOR_AUTH_URL} className="bg-primary hover:bg-primary-light text-cream font-bold px-8 py-3.5 rounded-full text-sm inline-block transition-all shadow-md">
                          Log In
                        </Link>
                      ) : getCompStatus(competition) === 'ended' ? (
                        <div className="text-sm text-[#9ca3af] dark:text-[#6b7d65] font-semibold">Competition has ended.</div>
                      ) : (
                        <p className="text-sm text-[#6b7280] dark:text-[#8fa887] max-w-[460px]">
                          You are not on a team yet. Teams are added from the sign-up form, and matched by email.
                          You are logged in as <b>{user.email}</b>. If you signed up with a different email, log in with that one.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary-light dark:text-mint mb-4">
                    <span className="w-2 h-2 rounded-full bg-primary-light dark:bg-mint animate-pulse inline-block" />
                    Competition mode — {competition.name}
                  </div>
                  <div className="mb-4 text-sm text-primary dark:text-[#e8f0e0]">
                    <b>{team.name}</b>
                    <span className="text-xs text-[#9ca3af] dark:text-[#6b7d65]"> · {team.members.map(m => m.me ? 'You' : m.joined ? m.name : `${m.name} (not logged in yet)`).join(' and ')} · {team.closed_trades ? `Win rate ${Math.round(100 * team.winning_trades / team.closed_trades)}% (${team.winning_trades} of ${team.closed_trades} closed trades)` : 'No closed trades yet'}</span>
                    <p className="mt-1 text-xs text-[#9ca3af] dark:text-[#6b7d65]">
                      Prices and values are provisional until the check at 10 PM Central each trading day.
                      {checkedDay && ` Last checked: trades of ${formatDay(checkedDay)}.`}{' '}
                      <Link href={siteHref('/competition-rules')} className="underline hover:text-primary dark:hover:text-mint">Read the rules</Link>
                    </p>
                  </div>
                  {getCompStatus(competition) === 'enrolling' && (
                    <div className="mb-4 text-xs font-semibold px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 text-amber-700 dark:text-amber-400">
                      You&apos;re on a team. Trading opens {formatDay(competition.start_date)}.
                    </div>
                  )}
                  {getCompStatus(competition) === 'ended' && (
                    <div className="mb-4 text-xs font-semibold px-4 py-3 rounded-xl bg-gray-100 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700/40 text-gray-600 dark:text-gray-400">
                      This competition has ended — trading is closed.
                    </div>
                  )}
                  {renderPortfolio(true)}
                </div>
              )}
            </motion.div>
          )}

          {gameMode === 'competition' && activeTab === 'stocks' && (
            <motion.div
              key="comp-stocks"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              {renderMarkets()}
            </motion.div>
          )}

          {gameMode === 'admin' && isAdmin && (
            <motion.div key="admin" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              <AdminPanel competition={competition} />
            </motion.div>
          )}

          {gameMode === 'leaderboard' && (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex gap-1 bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-full p-1 shadow-sm mb-6 w-fit">
                {(['main', 'competition'] as const).map(t => (
                  <button
                    key={t}
                    onClick={() => setLbTab(t)}
                    className={`px-5 py-1.5 rounded-full text-sm font-bold transition-all cursor-pointer ${
                      lbTab === t
                        ? 'bg-primary dark:bg-primary-light text-cream shadow-sm'
                        : 'text-[#9ca3af] dark:text-[#6b7d65] hover:text-primary dark:hover:text-mint'
                    }`}
                  >
                    {t === 'main' ? 'Main Game' : 'Competition'}
                  </button>
                ))}
              </div>

              <div className="bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm overflow-hidden">
                <div className="px-6 md:px-8 py-5 border-b border-primary/6 dark:border-mint/8 flex justify-between items-center">
                  <h3 className="font-serif text-lg font-bold text-primary dark:text-[#e8f0e0]">
                    {lbTab === 'main' ? 'All-Time Leaderboard' : (competition?.name ?? 'Competition Leaderboard')}
                  </h3>
                  {lbLoading
                    ? <div className="w-20 h-3 bg-primary/10 dark:bg-mint/10 rounded animate-pulse" />
                    : <button onClick={loadLeaderboard} className="text-xs font-semibold text-primary-light dark:text-mint hover:text-primary dark:hover:text-cream transition-colors cursor-pointer">
                        {lbError ? 'Retry' : 'Refresh'}
                      </button>
                  }
                </div>

                {lbLoading ? (
                  <table className="min-w-full">
                    <tbody className="animate-pulse">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <tr key={i} className="border-b border-primary/4 dark:border-mint/5 last:border-0">
                          <td className="px-6 md:px-8 py-4">
                            <div className="h-3.5 w-6 bg-primary/10 dark:bg-mint/10 rounded" />
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-primary/10 dark:bg-mint/10 shrink-0" />
                              <div className="h-3.5 w-28 bg-primary/10 dark:bg-mint/10 rounded" />
                            </div>
                          </td>
                          <td className="px-4 py-4 text-right">
                            <div className="h-3.5 w-20 bg-primary/10 dark:bg-mint/10 rounded ml-auto" />
                          </td>
                          <td className="px-6 md:px-8 py-4 text-right">
                            <div className="h-3.5 w-14 bg-primary/8 dark:bg-mint/8 rounded ml-auto" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full">
                      <thead>
                        <tr className="border-b border-primary/6 dark:border-mint/8">
                          <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-6 md:px-8 py-3.5">Rank</th>
                          <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-4 py-3.5">{lbTab === 'main' ? 'Player' : 'Team'}</th>
                          <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-4 py-3.5">Portfolio Value</th>
                          <th className="font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-right px-6 md:px-8 py-3.5">Return</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(lbTab === 'main' ? mainLb : compLb).map(entry => {
                          const isMe = entry.is_mine;
                          const medal = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : null;
                          return (
                            <tr
                              key={`${entry.rank}-${entry.display_name}`}
                              className={`border-b border-primary/4 dark:border-mint/5 last:border-0 transition-colors ${isMe ? 'bg-primary/5 dark:bg-mint/8' : 'hover:bg-primary/2 dark:hover:bg-mint/3'}`}
                            >
                              <td className="px-6 md:px-8 py-4 font-mono text-sm font-bold text-[#9ca3af] dark:text-[#6b7d65]">
                                {medal ? <span className="text-base">{medal}</span> : `#${entry.rank}`}
                              </td>
                              <td className="px-4 py-4">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-7 h-7 rounded-full bg-primary/15 dark:bg-mint/20 flex items-center justify-center text-[10px] font-bold text-primary dark:text-mint">
                                    {entry.display_name.charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="font-bold text-sm text-primary dark:text-[#e8f0e0]">
                                      {entry.display_name}
                                      {isMe && <span className="ml-1.5 text-[10px] text-primary-light dark:text-mint font-bold">you</span>}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-4 text-right font-bold text-sm text-primary dark:text-[#e8f0e0]">{formatMoney(entry.total_value)}</td>
                              <td className="px-6 md:px-8 py-4 text-right">
                                <span className={`font-bold text-sm ${entry.return_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                  {entry.return_pct >= 0 ? '+' : ''}{entry.return_pct.toFixed(2)}%
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                        {(lbTab === 'main' ? mainLb : compLb).length === 0 && !lbLoading && (
                          <tr>
                            <td colSpan={4} className="px-8 py-16 text-center text-xs text-[#9ca3af] dark:text-[#6b7d65]">
                              {lbError ? 'Could not load leaderboard — click Retry to try again.' : 'No entries yet.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-[4px]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', duration: 0.35 }}
              className="bg-white dark:bg-[#242924] border border-primary/10 dark:border-mint/10 rounded-2xl p-6 md:p-8 w-full max-w-[380px] shadow-2xl relative z-10"
            >
              <h3 className="font-serif text-xl font-bold text-primary dark:text-[#e8f0e0] mb-1">
                {modalType === 'BUY' ? 'Buy ' : modalType === 'SELL' ? 'Sell ' : modalType === 'SHORT' ? 'Short ' : 'Cover '}{modalTicker}
              </h3>
              {modalMode === 'competition' && (
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-primary-light dark:text-mint mb-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary-light dark:bg-mint animate-pulse inline-block" />
                  Competition
                </div>
              )}
              <p className="text-xs text-[#6b7280] dark:text-[#8fa887] mb-6">
                Price: <span className="font-bold">{formatMoney(marketData[modalTicker]?.price || 0)}</span>
                {(modalType === 'BUY' || modalType === 'SELL') && <> · You own {currentHoldingsForModal[modalTicker]?.shares || 0} share{(currentHoldingsForModal[modalTicker]?.shares || 0) !== 1 ? 's' : ''}</>}
                {(modalType === 'SHORT' || modalType === 'COVER') && <> · Short: {(modalMode === 'competition' ? compShorts[modalTicker]?.shares : shorts[modalTicker]?.shares) || 0} share{((modalMode === 'competition' ? compShorts[modalTicker]?.shares : shorts[modalTicker]?.shares) || 0) !== 1 ? 's' : ''}</>}
              </p>

              <div className="mb-5">
                <input
                  type="number"
                  placeholder="Number of shares"
                  min="1"
                  step="1"
                  value={modalQty}
                  onChange={e => setModalQty(e.target.value)}
                  className="w-full py-3 px-5 rounded-xl border border-primary/15 dark:border-mint/15 focus:border-sage focus:outline-none bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-cream text-center font-bold text-lg"
                  autoFocus
                />
              </div>

              <AnimatePresence>
                {modalError && (
                  <motion.div
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mb-4 text-xs font-semibold text-rose-600 bg-rose-500/10 py-2.5 px-4 rounded-lg flex items-center gap-2"
                  >
                    <FaCircleXmark /> <span>{modalError}</span>
                  </motion.div>
                )}
                {modalSuccess && (
                  <motion.div
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mb-4 text-xs font-semibold text-emerald-600 bg-emerald-500/10 py-2.5 px-4 rounded-lg flex items-center gap-2"
                  >
                    <FaCircleCheck /> <span>{modalSuccess}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex gap-3">
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 border border-primary/15 dark:border-mint/15 hover:bg-primary/4 dark:hover:bg-mint/6 rounded-xl font-bold text-xs text-[#6b7280] dark:text-[#8fa887] cursor-pointer transition-all active:scale-97"
                >Cancel</button>
                <button
                  onClick={handleModalConfirm}
                  disabled={tradeInFlight}
                  className={`flex-[2] py-3 rounded-xl text-white font-bold text-xs shadow-md active:scale-97 cursor-pointer transition-all ${
                    modalType === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-700' :
                    modalType === 'SELL' ? 'bg-rose-600 hover:bg-rose-700' :
                    modalType === 'SHORT' ? 'bg-amber-600 hover:bg-amber-700' :
                    'bg-violet-600 hover:bg-violet-700'
                  } flex justify-center items-center gap-2`}
                >
                  {tradeInFlight ? (
                    <FaSpinner className="animate-spin text-sm" />
                  ) : (
                    modalType === 'BUY' ? 'Buy Shares' :
                    modalType === 'SELL' ? 'Sell Shares' :
                    modalType === 'SHORT' ? 'Short Shares' :
                    'Cover Short'
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
