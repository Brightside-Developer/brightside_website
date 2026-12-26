'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { passwordProblem } from '@/lib/password';
import { SIMULATOR_URL } from '@/lib/site';

const RESET = 'reset-';

type LinkState = { state: 'loading' | 'ok' | 'reset' | 'reset-expired' | 'used' | 'expired' | 'invalid' | 'error' | 'renewed'; team?: string; email?: string };

async function ask(action: string, token: string, password?: string) {
  const r = await fetch('/api/password-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, token, password }) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

const inputClass = 'w-full px-4 py-3 rounded-xl border border-primary/15 dark:border-mint/15 bg-white dark:bg-[#242924] text-primary dark:text-[#e8f0e0] text-sm focus:outline-none focus:border-primary/50 dark:focus:border-mint/50 focus:ring-2 focus:ring-primary/8 dark:focus:ring-mint/8 transition-all';
const labelClass = 'block font-semibold text-xs text-primary dark:text-[#e8f0e0] mb-1.5 tracking-wide';
const buttonClass = 'w-full bg-primary dark:bg-primary-light hover:bg-primary-light dark:hover:bg-sage text-cream font-bold py-3.5 rounded-full text-sm disabled:opacity-50 transition-all cursor-pointer';
const textClass = 'text-sm text-[#6b7280] dark:text-[#8fa887] leading-relaxed mb-6';

// Opened from two emails:
//   /set-password#<token>             the sign-up email (scripts/signup_mailer.py)
//   /set-password#reset-<token hash>  "Forgot password?" (public/email/recovery.html)
// Neither link is used up until the new password is sent, so email scanners that open links do no harm.
export default function SetPassword() {
  const [token, setToken] = useState('');
  const [link, setLink] = useState<LinkState>({ state: 'loading' });
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signedIn = useRef(false); // the reset link was accepted, but the password was not saved yet

  useEffect(() => {
    const load = () => {
      const t = window.location.hash.slice(1);
      setToken(t);
      signedIn.current = false;
      if (t.startsWith(RESET)) { setLink({ state: 'reset' }); return; }
      setLink({ state: 'loading' });
      ask('check', t).then(setLink, () => setLink({ state: 'error' }));
    };
    load();
    window.addEventListener('hashchange', load); // a newer link pasted into the same tab
    return () => window.removeEventListener('hashchange', load);
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password) ?? (password !== again ? 'The passwords do not match.' : null);
    setError(problem ?? '');
    if (problem || busy) return;
    setBusy(true);
    try {
      if (link.state === 'reset') {
        if (!signedIn.current) {
          const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: token.slice(RESET.length) });
          if (error?.code === 'otp_expired') { setLink({ state: 'reset-expired' }); setBusy(false); return; }
          if (error) throw error;
          signedIn.current = true;
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error?.code === 'same_password') throw new Error('That is already your password. Choose a different one.');
        if (error) throw error;
        window.location.href = '/';
        return;
      }
      const { email } = await ask('use', token, password);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      // The password is saved either way, so if signing in fails they can do it themselves.
      window.location.href = error ? '/auth?next=simulator' : SIMULATOR_URL;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const renew = async () => {
    setBusy(true);
    try {
      const { renewed } = await ask('renew', token);
      setLink({ state: renewed ? 'renewed' : 'invalid' });
    } catch {
      setLink({ state: 'error' });
    }
    setBusy(false);
  };

  const message = (title: string, text: string, action?: React.ReactNode) => (
    <>
      <h1 className="font-serif text-2xl font-black text-primary dark:text-[#e8f0e0] mb-2">{title}</h1>
      <p className={textClass}>{text}</p>
      {action}
    </>
  );

  return (
    <div className="flex-1 flex items-center justify-center px-6 py-32 bg-warm-white dark:bg-[#1a1f1a]">
      <div className="max-w-[400px] w-full">
        {link.state === 'loading' && <p className={textClass} role="status">Checking your link…</p>}
        {link.state === 'used' && message('This link was already used', 'Your password is set. Sign in with your email and password. If you forgot it, choose “Forgot password?” there.', <Link href="/auth?next=simulator" className={`${buttonClass} block text-center`}>Sign in</Link>)}
        {link.state === 'reset-expired' && message('This link does not work any more', 'It was already used, or it is more than 1 hour old. On the sign-in page, type your email and choose “Forgot password?” to get a new one.', <Link href="/auth" className={`${buttonClass} block text-center`}>Go to sign in</Link>)}
        {link.state === 'expired' && message('This link has expired', `Links work for 7 days. We can email a new one to ${link.email}.`, <button onClick={renew} disabled={busy} className={buttonClass}>{busy ? 'Please wait…' : 'Email me a new link'}</button>)}
        {link.state === 'renewed' && message('A new link is on its way', 'Check your email. It can take a while to arrive when many teams are signing up, so look in your spam folder too.')}
        {link.state === 'invalid' && message('This link does not work', 'If you got more than one email from us, use the link in the newest one. Also check that you opened the whole link.')}
        {link.state === 'error' && message('We could not check your link', 'Something went wrong on our side. Please try again in a few minutes.')}
        {(link.state === 'ok' || link.state === 'reset') && (
          <form onSubmit={save}>
            {link.state === 'reset'
              ? message('Choose a new password', 'After you save it, you are signed in here and signed out on your other devices.')
              : message('Set your password', `You are on the team “${link.team}”. After this, sign in with ${link.email}.`)}
            {link.email && <input type="email" autoComplete="username" value={link.email} readOnly hidden />}
            <label className={labelClass} htmlFor="password">New password</label>
            <input id="password" type="password" autoComplete="new-password" className={`${inputClass} mb-4`} value={password} onChange={e => setPassword(e.target.value)} />
            <label className={labelClass} htmlFor="again">Type it again</label>
            <input id="again" type="password" autoComplete="new-password" className={`${inputClass} mb-5`} value={again} onChange={e => setAgain(e.target.value)} />
            {error && <p role="alert" className="p-3 mb-4 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/30 rounded-xl">{error}</p>}
            <button type="submit" disabled={busy} className={buttonClass}>{busy ? 'Please wait…' : link.state === 'reset' ? 'Save password' : 'Save and start trading'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
