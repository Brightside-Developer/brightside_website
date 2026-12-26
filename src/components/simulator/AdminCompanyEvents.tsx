'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { button, card, danger, day, head, input, link, money, muted, title, when } from './adminStyles';

interface Events {
  notices: { symbol: string; type: 'DIVIDEND' | 'DELISTING' | 'TICKER_CHANGE'; date: string; amount: number | null; message: string | null; owners: number }[];
  off_list: { symbol: string; name: string; price: number | null; last_traded_at: string | null; owners: number }[];
  mergers: { id: number; symbol: string; to_symbol: string | null; ratio: number | null; cash_each: number; effective_date: string; applied_at: string | null }[];
}

const EMPTY = { symbol: '', to: '', name: '', ratio: '', cash: '', date: '' };
const line = 'flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm text-primary dark:text-[#e8f0e0]';

/** Mergers, ticker changes and delistings. Ordinary dividends and splits need nothing here. */
export default function AdminCompanyEvents() {
  const [events, setEvents] = useState<Events | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState('');
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [key]: e.target.value }));

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_company_events');
    if (error) setMessage(error.message); else setEvents(data as Events);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const call = async (fn: string, args: object, done = '') => {
    const { data, error } = await supabase.rpc(fn, args);
    setMessage(error ? error.message : done.replace('#', String(data)));
    load();
    return !error;
  };

  const addMerger = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await call('admin_add_merger', {
      p_symbol: form.symbol, p_to_symbol: form.to || null, p_ratio: form.ratio ? Number(form.ratio) : null,
      p_cash_each: form.cash ? Number(form.cash) : 0, p_date: form.date, p_to_name: form.name || null,
    }, 'Saved. It is applied on that trading day.');
    if (ok) setForm(EMPTY);
  };

  const delist = (symbol: string, price: number | null) => {
    if (confirm(`Close every position in ${symbol} at its last price${price ? ` of ${money(price)}` : ''} and remove it from trading? This cannot be undone.`)) {
      call('admin_delist', { p_symbol: symbol }, `${symbol} removed. Closed # positions.`);
    }
  };

  const field = (key: keyof typeof EMPTY, label: string, type: string, width: string, required = false) => (
    <label className={`${muted} ${width}`}>
      {label}
      <input required={required} type={type} step={type === 'number' ? 'any' : undefined} min={type === 'number' ? 0 : undefined} value={form[key]} onChange={set(key)} className={`${input} block mt-1 w-full`} />
    </label>
  );

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Mergers and delistings</h3>
          <p className={muted}>Dividends and splits are automatic. For a ticker change, add a merger with 1 new share per old share.</p>
        </div>
        <button onClick={load} className={link}>Refresh</button>
      </div>
      <div className="px-6 md:px-8 py-4">
        <p role="status" className="text-xs font-semibold text-primary-light dark:text-mint">{message}</p>
        {events?.notices.map(n => (
          <div key={n.symbol + n.type + n.date} className={line}>
            <b>{n.symbol}</b>
            <span>{n.type === 'DIVIDEND' ? `Dividend of ${money(n.amount ?? 0)} per share looks too large` : n.message}</span>
            <span className={muted}>{day(n.date)} · held by {n.owners} portfolios</span>
            {n.type === 'DIVIDEND' && <button className={link} onClick={() => call('admin_settle_event', { p_symbol: n.symbol, p_type: n.type, p_date: n.date, p_pay: true }, 'It will be paid with the next price update.')}>Pay it</button>}
            {n.type === 'TICKER_CHANGE' && <button className={link} onClick={() => setForm({ ...EMPTY, symbol: n.symbol, ratio: '1', date: n.date, to: n.message?.match(/new symbol (\S+)/)?.[1] ?? '' })}>Fill in the form</button>}
            {n.type === 'DELISTING' && <button className={danger} onClick={() => delist(n.symbol, null)}>Close positions</button>}
            <button className={link} onClick={() => call('admin_settle_event', { p_symbol: n.symbol, p_type: n.type, p_date: n.date })}>Hide</button>
          </div>
        ))}
        {events?.off_list.map(s => (
          <div key={s.symbol} className={line}>
            <b>{s.symbol}</b>
            <span>No longer on the stock list, but held by {s.owners} portfolios</span>
            <span className={muted}>{s.price ? money(s.price) : 'No price'}{s.last_traded_at && `, last traded ${when(s.last_traded_at)}`}</span>
            <button className={danger} onClick={() => delist(s.symbol, s.price)}>Close positions</button>
          </div>
        ))}
        {events?.mergers.map(m => (
          <div key={m.id} className={line}>
            <b>{m.symbol}</b>
            <span>{[m.to_symbol && `${m.ratio} ${m.to_symbol} per share`, m.cash_each > 0 && `${money(m.cash_each)} per share`].filter(Boolean).join(' and ')}</span>
            <span className={muted}>{day(m.effective_date)} · {m.applied_at ? 'Applied' : 'Waiting'}</span>
            {!m.applied_at && <button className={danger} onClick={() => call('admin_cancel_merger', { p_id: m.id })}>Remove</button>}
          </div>
        ))}
        {events && !events.notices.length && !events.off_list.length && !events.mergers.length && <p className={`${muted} py-2`}>Nothing coming up.</p>}
      </div>
      <form onSubmit={addMerger} className="px-6 md:px-8 py-5 border-t border-primary/6 dark:border-mint/8 flex flex-wrap gap-3 items-end">
        {field('symbol', 'Old stock', 'text', 'w-24', true)}
        {field('to', 'New stock (empty if all cash)', 'text', 'w-44')}
        {field('name', 'New company name', 'text', 'w-44')}
        {field('ratio', 'New shares per old share', 'number', 'w-40')}
        {field('cash', 'Cash per share', 'number', 'w-28')}
        {field('date', 'First day after the change', 'date', 'w-40', true)}
        <button className={button}>Add merger</button>
      </form>
      <DelistForm onDelist={delist} />
    </div>
  );
}

function DelistForm({ onDelist }: { onDelist: (symbol: string, price: number | null) => void }) {
  const [symbol, setSymbol] = useState('');
  return (
    <form onSubmit={e => { e.preventDefault(); onDelist(symbol.trim().toUpperCase(), null); }} className="px-6 md:px-8 py-5 border-t border-primary/6 dark:border-mint/8 flex flex-wrap gap-3 items-end">
      <label className={`${muted} w-24`}>
        Delisted stock
        <input required value={symbol} onChange={e => setSymbol(e.target.value)} className={`${input} block mt-1 w-full`} />
      </label>
      <button className={`${danger} py-2.5`}>Close positions at the last price</button>
    </form>
  );
}
