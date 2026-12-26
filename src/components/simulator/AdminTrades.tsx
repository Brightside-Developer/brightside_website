'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { button, card, danger, head, input, link, money, muted, row, td, th, title, when } from './adminStyles';

interface TeamTrade {
  id: number;
  created_at: string;
  type: string;
  symbol: string | null;
  shares: number | null;
  price: number | null;
  first_price: number | null;
  total: number | null;
  note: string | null;
  voided: boolean;
  checked: boolean;
  corrected: boolean;
  reason: string | null;
}

interface ReviewTrade {
  id: number;
  team: string;
  created_at: string;
  type: string;
  symbol: string;
  shares: number;
  price: number;
  review_price: number | null;
}

const TRADES = ['BUY', 'SELL', 'SHORT', 'COVER'];

/** Changes one trade's price, cancels it or brings it back. Returns an error message, or null. */
async function correctTrade(id: number, price: number | null, cancel: boolean, reason: string) {
  const { error } = await supabase.rpc('admin_correct_trade', { p_log_id: id, p_price: price, p_void: cancel, p_reason: reason });
  return error?.message ?? null;
}

/** One team's trades, with a way to fix each of them. */
export function TeamTrades({ team, onChange, onClose }: { team: { id: string; name: string }; onChange: () => void; onClose: () => void }) {
  const [trades, setTrades] = useState<TeamTrade[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_team_trades', { p_team_id: team.id });
    if (error) setError(error.message);
    else setTrades(data as TeamTrade[]);
  }, [team.id]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const save = async (t: TeamTrade, cancel: boolean) => {
    if (cancel && !confirm(`Cancel this trade: ${t.type.toLowerCase()} ${t.shares} ${t.symbol}?`)) return;
    setSaving(true);
    const problem = await correctTrade(t.id, price ? Number(price) : null, cancel, reason);
    setSaving(false);
    setError(problem ?? '');
    if (problem) return;
    setEditing(null);
    load();
    onChange();
  };

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Trades of {team.name}</h3>
          <p className={muted}>Fixing a trade recalculates the team&apos;s cash, value and win rate. The share count stays the same.</p>
        </div>
        <button onClick={onClose} className={link}>Close</button>
      </div>
      {error && <p role="alert" className="px-6 md:px-8 py-3 text-xs text-rose-600">{error}</p>}
      {!trades ? !error && <p className={`px-8 py-8 ${muted}`}>Loading…</p>
        : trades.length === 0 ? <p className={`px-8 py-8 ${muted}`}>No trades yet.</p>
        : (
          <div className="overflow-auto max-h-[480px]">
            <table className="min-w-full">
              <thead className="sticky top-0 bg-white dark:bg-[#242924]">
                <tr>{['Time', 'Trade', 'Price', 'Total', 'Status', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <React.Fragment key={t.id}>
                    <tr className={row}>
                      <td className={`${td} whitespace-nowrap`}>{when(t.created_at)}</td>
                      <td className={`${td} ${t.voided ? 'line-through opacity-60' : ''}`}>
                        {t.type} {t.shares} <b>{t.symbol}</b>
                        {t.note && <div className={muted}>{t.note}</div>}
                      </td>
                      <td className={td}>{t.price != null && money(t.price)}{t.first_price != null && t.first_price !== t.price && <div className={muted}>was {money(t.first_price)}</div>}</td>
                      <td className={td}>{t.total != null && money(t.total)}</td>
                      <td className={td}>
                        {t.voided ? 'Cancelled' : t.corrected ? 'Corrected' : t.checked ? 'Checked' : ''}
                        {t.reason && <div className={muted}>{t.reason}</div>}
                      </td>
                      <td className={td}>
                        {TRADES.includes(t.type) && (
                          <button className={link} onClick={() => { setEditing(editing === t.id ? null : t.id); setPrice(String(t.price ?? '')); setReason(''); setError(''); }}>
                            {editing === t.id ? 'Close' : 'Fix'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {editing === t.id && (
                      <tr>
                        <td colSpan={6} className="px-4 pb-4">
                          <div className="flex flex-wrap gap-3 items-center">
                            <input aria-label="Price per share" type="number" min="0" step="any" value={price} onChange={e => setPrice(e.target.value)} className={`${input} w-28`} />
                            <input aria-label="Reason" placeholder="Reason (kept on record)" value={reason} onChange={e => setReason(e.target.value)} className={`${input} flex-1 min-w-[180px]`} />
                            <button onClick={() => save(t, false)} disabled={saving} className={button}>{t.voided ? 'Bring back' : 'Save price'}</button>
                            {!t.voided && <button onClick={() => save(t, true)} disabled={saving} className={danger}>Cancel trade</button>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

/** Trades the nightly price check could not settle by itself. */
export function TradesToReview({ competition }: { competition: { id: string } }) {
  const [trades, setTrades] = useState<ReviewTrade[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_trades_to_review', { p_competition_id: competition.id });
    setError(error?.message ?? '');
    if (data) setTrades(data as ReviewTrade[]);
  }, [competition.id]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const settle = async (t: ReviewTrade, price: number, reason: string) => {
    const problem = await correctTrade(t.id, price, false, reason);
    if (problem) setError(problem); else load();
  };

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Trades to review{trades ? ` (${trades.length})` : ''}</h3>
          <p className={muted}>The nightly check found a very different price, or no price. Pick the right one.</p>
        </div>
        <button onClick={load} className={link}>Refresh</button>
      </div>
      {error && <p role="alert" className="px-6 md:px-8 py-3 text-xs text-rose-600">{error}</p>}
      {trades?.length === 0 && <p className={`px-8 py-8 ${muted}`}>Nothing to review.</p>}
      {!!trades?.length && (
        <div className="overflow-auto max-h-[480px]">
          <table className="min-w-full">
            <thead><tr>{['Time', 'Team', 'Trade', 'Price used', 'Price found', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {trades.map(t => (
                <tr key={t.id} className={row}>
                  <td className={`${td} whitespace-nowrap`}>{when(t.created_at)}</td>
                  <td className={td}>{t.team}</td>
                  <td className={td}>{t.type} {t.shares} <b>{t.symbol}</b></td>
                  <td className={td}>{money(t.price)}</td>
                  <td className={td}>{t.review_price != null ? money(t.review_price) : 'None yet'}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <button className={`${link} mr-3`} onClick={() => settle(t, t.price, 'Reviewed: kept the price used')}>Keep</button>
                    {t.review_price != null && <button className={link} onClick={() => settle(t, t.review_price!, 'Reviewed: used the price found')}>Use found price</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Fixes a wrong price for every team that traded a stock in a period. */
export function FixPrice({ competition, onChange }: { competition: { id: string }; onChange: () => void }) {
  const [form, setForm] = useState({ symbol: '', from: '', to: '', price: '', reason: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [key]: e.target.value }));

  const run = async (apply: boolean) => {
    const { data, error } = await supabase.rpc('admin_correct_prices', {
      p_competition_id: competition.id, p_symbol: form.symbol, p_from: new Date(form.from).toISOString(), p_to: new Date(form.to).toISOString(),
      p_price: Number(form.price), p_reason: form.reason, p_apply: apply,
    }).single();
    if (error) { setMessage(error.message); return null; }
    return data as { trades: number; teams: number };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    const found = await run(false);
    if (found?.trades === 0) setMessage('No trades found for that stock and time.');
    else if (found && confirm(`Change the price of ${found.trades} trades by ${found.teams} teams to ${money(Number(form.price))}?`)) {
      const done = await run(true);
      if (done) { setMessage(`Fixed ${done.trades} trades by ${done.teams} teams.`); onChange(); }
    }
    setBusy(false);
  };

  const field = (key: keyof typeof form, label: string, type: string, width: string) => (
    <label className={`${muted} ${width}`}>
      {label}
      <input required type={type} step={type === 'number' ? 'any' : undefined} min={type === 'number' ? 0 : undefined} value={form[key]} onChange={set(key)} className={`${input} block mt-1 w-full`} />
    </label>
  );

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Fix a wrong price</h3>
          <p className={muted}>Corrects every team&apos;s trades in one stock between two times, in your time zone. You see the count before anything changes.</p>
        </div>
      </div>
      <form onSubmit={submit} className="px-6 md:px-8 py-5 flex flex-wrap gap-3 items-end">
        {field('symbol', 'Stock', 'text', 'w-24')}
        {field('from', 'From', 'datetime-local', 'w-48')}
        {field('to', 'To', 'datetime-local', 'w-48')}
        {field('price', 'Right price', 'number', 'w-28')}
        {field('reason', 'Reason', 'text', 'flex-1 min-w-[160px]')}
        <button disabled={busy} className={button}>Find trades</button>
        <span role="status" className={`${muted} w-full`}>{message}</span>
      </form>
    </div>
  );
}
