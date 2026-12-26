'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { parseTeams } from '@/lib/teamImport';
import AdminCompanyEvents from './AdminCompanyEvents';
import AdminSignups from './AdminSignups';
import { FixPrice, TeamTrades, TradesToReview } from './AdminTrades';
import { card, danger, head, link, money, muted, td, th, title, when } from './adminStyles';

interface StaleStock {
  symbol: string;
  name: string | null;
  price: number | null;
  last_traded_at: string | null;
  has_price: boolean;
  owners: number;
  orders: number;
}

// How a member's "Set your password" email is going. Null: no email was asked for, as for pasted teams.
const LINK = { queued: 'email waiting to send', sent: 'link sent', used: 'password set', expired: 'link expired', failed: 'email failed' };

interface Team {
  id: string;
  name: string;
  total_value: number;
  closed_trades: number;
  winning_trades: number;
  members: { name: string; email: string; joined: boolean; slot: number; link: keyof typeof LINK | null }[];
}

const IMPORT_BATCH = 200;

function StaleStocks() {
  const [rows, setRows] = useState<StaleStock[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_stale_stocks');
    setError(error?.message ?? '');
    if (data) setRows(data as StaleStock[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Delayed stocks{rows ? ` (${rows.length})` : ''}</h3>
          <p className={muted}>No trade in the latest market day. Stocks players own or ordered come first.</p>
        </div>
        <button onClick={load} className={link}>Refresh</button>
      </div>
      {error ? <p className="px-8 py-8 text-xs text-rose-600">Could not load: {error}</p>
        : !rows ? <p className={`px-8 py-8 ${muted}`}>Loading…</p>
        : rows.length === 0 ? <p className={`px-8 py-8 ${muted}`}>Every stock has traded.</p>
        : (
          <div className="overflow-auto max-h-[480px]">
            <table className="min-w-full">
              <thead className="sticky top-0 bg-white dark:bg-[#242924]">
                <tr>{['Stock', 'Price', 'Last traded', 'Owners', 'Waiting orders'].map(h => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.symbol} className={`border-t border-primary/4 dark:border-mint/5 ${r.owners + r.orders > 0 ? 'bg-amber-50 dark:bg-amber-950/20' : ''}`}>
                    <td className={td}><span className="font-bold">{r.symbol}</span> <span className={muted}>{r.name}</span></td>
                    <td className={td}>{r.has_price && r.price ? money(r.price) : 'No price'}</td>
                    <td className={td}>{r.last_traded_at ? when(r.last_traded_at) : 'Unknown'}</td>
                    <td className={td}>{r.owners}</td>
                    <td className={td}>{r.orders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

function Teams({ competition }: { competition: { id: string; name: string } }) {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [text, setText] = useState('');
  const [progress, setProgress] = useState('');
  const [problems, setProblems] = useState<{ team: string; message: string }[]>([]);
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<Team | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_teams', { p_competition_id: competition.id });
    if (error) setProgress('Could not load teams: ' + error.message);
    else setTeams(data as Team[]);
  }, [competition.id]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const importTeams = async () => {
    const rows = parseTeams(text);
    if (!rows.length) { setProgress('Paste at least one team first.'); return; }
    setProblems([]);
    let added = 0;
    const failed: { team: string; message: string }[] = [];
    for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
      setProgress(`Adding ${i + 1}-${Math.min(i + IMPORT_BATCH, rows.length)} of ${rows.length}…`);
      const { data, error } = await supabase.rpc('admin_import_teams', { p_competition_id: competition.id, p_teams: rows.slice(i, i + IMPORT_BATCH) });
      if (error) { setProgress(`Stopped after ${added} teams: ${error.message}`); setProblems(failed); load(); return; }
      for (const r of data as { team: string; ok: boolean; message: string }[]) {
        if (r.ok) added++; else failed.push(r);
      }
    }
    setProgress(`Added ${added} team${added === 1 ? '' : 's'}${failed.length ? `, ${failed.length} need fixing` : ''}.`);
    setProblems(failed);
    if (!failed.length) setText('');
    load();
  };

  const remove = async (team: Team) => {
    if (!confirm(`Delete ${team.name}?`)) return;
    const { error } = await supabase.rpc('admin_delete_team', { p_team_id: team.id });
    if (error) alert(error.message);
    else if (viewing?.id === team.id) setViewing(null);
    load();
  };

  const sendLink = async (team: Team, slot: number) => {
    const { error } = await supabase.rpc('admin_send_link', { p_team_id: team.id, p_slot: slot });
    if (error) alert(error.message);
    load();
  };

  const q = search.trim().toLowerCase();
  const shown = (teams ?? []).filter(t => !q || t.name.toLowerCase().includes(q) || t.members.some(m => `${m.name} ${m.email}`.toLowerCase().includes(q)));
  const people = (teams ?? []).flatMap(t => t.members);

  return (
    <>
    <AdminSignups competition={competition} onChange={load} />
    {viewing && <TeamTrades key={viewing.id} team={viewing} onChange={load} onClose={() => setViewing(null)} />}
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Teams for {competition.name}</h3>
          <p className={muted}>{teams ? `${teams.length} teams, ${people.filter(m => m.joined).length} of ${people.length} people have logged in` : 'Loading…'}</p>
        </div>
        <input
          value={search} onChange={e => setSearch(e.target.value)} placeholder="Search team, name or email"
          className="py-2 px-4 rounded-full border border-primary/12 dark:border-mint/12 bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-cream text-xs focus:outline-none"
        />
      </div>
      <div className="px-6 md:px-8 py-5 border-b border-primary/6 dark:border-mint/8">
        <label htmlFor="team-import" className={`${muted} block mb-2`}>
          The sign-up form adds teams by itself. To add some by hand, paste rows in this column order: team name, name 1, email 1, name 2, email 2. Leave the last two empty for a team of one.
        </label>
        <textarea
          id="team-import" value={text} onChange={e => setText(e.target.value)} rows={4}
          className="w-full p-3 rounded-xl border border-primary/12 dark:border-mint/12 bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-cream font-mono text-xs focus:outline-none"
        />
        <div className="flex items-center gap-4 mt-2">
          <button onClick={importTeams} disabled={progress.startsWith('Adding')} className="bg-primary hover:bg-primary-light text-cream font-bold text-xs px-6 py-2.5 rounded-full cursor-pointer disabled:opacity-60">
            Add teams
          </button>
          <span className={muted} role="status">{progress}</span>
        </div>
        {problems.length > 0 && (
          <ul className="mt-3 max-h-40 overflow-auto text-xs text-rose-600">
            {problems.map((p, i) => <li key={i}><b>{p.team || '(no team name)'}</b>: {p.message}</li>)}
          </ul>
        )}
      </div>
      <div className="overflow-auto max-h-[480px]">
        <table className="min-w-full">
          <thead className="sticky top-0 bg-white dark:bg-[#242924]">
            <tr>{['Team', 'People', 'Value', 'Win rate', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.slice(0, 200).map(t => (
              <tr key={t.id} className="border-t border-primary/4 dark:border-mint/5">
                <td className={`${td} font-bold`}>{t.name}</td>
                <td className={td}>{t.members.map(m => (
                  <div key={m.email} className="text-xs">{m.name} <span className={muted}>{m.email}</span> {m.joined ? '' : <span className="text-amber-600">not logged in yet{m.link ? `, ${LINK[m.link]}` : ''}</span>}{' '}
                    {m.link !== 'queued' && <button onClick={() => sendLink(t, m.slot)} className={link}>{m.link ? 'Send a new link' : 'Send password link'}</button>}</div>
                ))}</td>
                <td className={td}>{money(t.total_value)}</td>
                <td className={td}>{t.closed_trades ? `${Math.round(100 * t.winning_trades / t.closed_trades)}% (${t.winning_trades} of ${t.closed_trades})` : 'None yet'}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <button onClick={() => setViewing(t)} className={`${link} mr-3`}>Trades</button>
                  <button onClick={() => remove(t)} className={danger}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length > 200 && <p className={`px-8 py-4 ${muted}`}>Showing 200 of {shown.length}. Search to find the rest.</p>}
      </div>
    </div>
    <FixPrice competition={competition} onChange={load} />
    </>
  );
}

export default function AdminPanel({ competition }: { competition: { id: string; name: string } | null }) {
  return (
    <div>
      {competition && <TradesToReview key={`review-${competition.id}`} competition={competition} />}
      <AdminCompanyEvents />
      <StaleStocks />
      {competition
        ? <Teams key={competition.id} competition={competition} />
        : <p className={muted}>Create a competition on the admin page to add teams.</p>}
    </div>
  );
}
