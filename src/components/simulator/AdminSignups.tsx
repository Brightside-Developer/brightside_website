'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { button, card, danger, head, input, link, muted, title, when } from './adminStyles';

interface Member { name: string; email: string; dob: string; state: string; guardian_ok: boolean }
interface Held { id: number; team: string; members: Member[]; problems: string[]; created_at: string }
interface Overview {
  added: number; queued: number; sent: number; used: number; review_total: number;
  review: Held[];
  rejected: { id: number; team: string; problems: string[]; created_at: string }[];
  failed: { team_id: string; slot: number; team: string; name: string; email: string; error: string | null }[];
}

const FIELDS = [['name', 'Name'], ['email', 'Email'], ['dob', 'Birth date'], ['state', 'State']] as const;

function HeldSignup({ signup, onDone }: { signup: Held; onDone: () => void }) {
  const [team, setTeam] = useState(signup.team);
  const [members, setMembers] = useState(signup.members);
  const [problems, setProblems] = useState(signup.problems);
  const [differentPeople, setDifferentPeople] = useState(false);
  const [busy, setBusy] = useState(false);

  const change = (i: number, part: Partial<Member>) => setMembers(ms => ms.map((m, n) => (n === i ? { ...m, ...part } : m)));

  const save = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_fix_signup', { p_id: signup.id, p_team: team, p_members: members, p_different_people: differentPeople });
    setBusy(false);
    if (error) setProblems([error.message]);
    else if ((data as string[]).length) setProblems(data as string[]);
    else onDone();
  };

  const reject = async () => {
    if (!confirm(`Reject ${team || 'this sign-up'}? The members' details are deleted, and nobody is emailed.`)) return;
    const { error } = await supabase.rpc('admin_reject_signup', { p_id: signup.id });
    if (error) alert(error.message);
    onDone();
  };

  return (
    <li className="px-6 md:px-8 py-5 border-t border-primary/6 dark:border-mint/8">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <input aria-label="Team name" value={team} onChange={e => setTeam(e.target.value)} placeholder="Team name" className={`${input} font-bold w-64`} />
        <span className={muted}>Sent {when(signup.created_at)}</span>
      </div>
      <ul className="text-xs text-rose-600 mb-3 list-disc pl-4" role="status">{problems.map(p => <li key={p}>{p}</li>)}</ul>
      {members.map((m, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 mb-2">
          <span className={`${muted} w-14`}>Person {i + 1}</span>
          {FIELDS.map(([key, label]) => (
            <input key={key} aria-label={`Person ${i + 1} ${label}`} type={key === 'dob' ? 'date' : 'text'} value={m[key]} placeholder={label}
              onChange={e => change(i, { [key]: e.target.value })} className={`${input} ${key === 'email' ? 'w-56' : 'w-36'}`} />
          ))}
          <label className={`${muted} flex items-center gap-1.5`}>
            <input type="checkbox" checked={m.guardian_ok} onChange={e => change(i, { guardian_ok: e.target.checked })} /> Parent gave permission
          </label>
          {members.length > 1 && <button onClick={() => setMembers(ms => ms.filter((_, n) => n !== i))} className={danger}>Remove</button>}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-4 mt-3">
        <button onClick={save} disabled={busy} className={button}>{busy ? 'Saving…' : 'Save and add team'}</button>
        {problems.some(p => p.includes('same name and birth date')) && (
          <label className={`${muted} flex items-center gap-1.5`}>
            <input type="checkbox" checked={differentPeople} onChange={e => setDifferentPeople(e.target.checked)} /> I checked: these are different people
          </label>
        )}
        <button onClick={reject} className={danger}>Reject</button>
      </div>
    </li>
  );
}

/** Sign-ups from the Google Form: what needs an admin, and how the emails are going. */
export default function AdminSignups({ competition, onChange }: { competition: { id: string; name: string }; onChange: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_signups', { p_competition_id: competition.id });
    setError(error?.message ?? '');
    if (data) setData(data as Overview);
  }, [competition.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const done = () => { load(); onChange(); };

  const resend = async (teamId: string, slot: number) => {
    const { error } = await supabase.rpc('admin_send_link', { p_team_id: teamId, p_slot: slot });
    if (error) alert(error.message);
    load();
  };

  return (
    <div className={card}>
      <div className={head}>
        <div>
          <h3 className={title}>Sign-ups{data ? ` (${data.review_total} to check)` : ''}</h3>
          <p className={muted}>
            {data ? `${data.added} teams added from the form. Password emails: ${data.sent} sent, ${data.queued} waiting, ${data.failed.length} failed. Passwords set: ${data.used}.` : 'Loading…'}
          </p>
        </div>
        <button onClick={load} className={link}>Refresh</button>
      </div>
      {error && <p className="px-8 py-4 text-xs text-rose-600">Could not load: {error}</p>}
      {data && data.review.length === 0 && <p className={`px-6 md:px-8 py-5 ${muted}`}>Nothing to check.</p>}
      {data && <ul className="max-h-[600px] overflow-auto">{data.review.map(s => <HeldSignup key={s.id} signup={s} onDone={done} />)}</ul>}
      {data && data.failed.length > 0 && (
        <div className="px-6 md:px-8 py-5 border-t border-primary/6 dark:border-mint/8">
          <p className="text-xs font-bold text-primary dark:text-[#e8f0e0] mb-2">Emails that could not be delivered</p>
          <ul className="text-xs text-primary dark:text-[#e8f0e0] space-y-1.5">
            {data.failed.map(f => (
              <li key={f.team_id + f.slot}><b>{f.team}</b>: {f.name}, {f.email} <span className={muted}>{f.error}</span> <button onClick={() => resend(f.team_id, f.slot)} className={`${link} ml-2`}>Try again</button></li>
            ))}
          </ul>
        </div>
      )}
      {data && data.rejected.length > 0 && (
        <details className="px-6 md:px-8 py-4 border-t border-primary/6 dark:border-mint/8">
          <summary className={`${muted} cursor-pointer`}>Rejected ({data.rejected.length} most recent)</summary>
          <ul className={`${muted} mt-2 space-y-1`}>{data.rejected.map(r => <li key={r.id}><b>{r.team || '(no team name)'}</b>, {when(r.created_at)}: {r.problems.join(' ')}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
