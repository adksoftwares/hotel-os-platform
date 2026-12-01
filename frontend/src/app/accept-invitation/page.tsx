"use client";

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, Building2, CheckCircle2, Eye, EyeOff, Lock, UserRound } from 'lucide-react';

export default function AcceptInvitationPage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get('token') || '');
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!token) { setError('This invitation link is missing its secure token. Ask your hotel group administrator to send a new invitation.'); return; }
    if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
    if (password.length < 12) { setError('Choose a password with at least 12 characters.'); return; }
    setLoading(true);
    try {
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');
      const response = await fetch(`${base}/organizations/invitations/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, firstName: firstName.trim(), lastName: lastName.trim(), username: username.trim(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(' ') : data.message || 'Unable to create your account. The invitation may have expired.');
      if (typeof data.access_token !== 'string' || !data.user) throw new Error('The account service returned an invalid response.');
      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setComplete(true);
      window.setTimeout(() => router.replace('/'), 900);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
    <section className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
      <header className="bg-slate-950 px-8 py-8 text-center text-white">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600"><Building2 className="h-6 w-6"/></div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Hotel OS · Secure invitation</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Join your hotel group</h1>
        <p className="mt-2 text-sm text-slate-300">Create your account to accept the invitation and access your hotel workspace.</p>
      </header>
      {complete ? <div className="p-8 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600"/>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Your account is ready</h2>
        <p className="mt-2 text-sm text-slate-600">Your invitation has been accepted. Taking you to your hotel workspace…</p>
      </div> : <form onSubmit={handleSubmit} className="space-y-5 p-7 sm:p-8">
        {!token && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Checking your invitation link. If this message remains, request a fresh invitation.</div>}
        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-700">First name
            <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-emerald-500"><UserRound className="h-4 w-4 text-slate-400"/><input required maxLength={80} autoComplete="given-name" value={firstName} onChange={e=>setFirstName(e.target.value)} className="min-w-0 w-full py-3 text-sm outline-none" placeholder="First name"/></span>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Last name
            <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-emerald-500"><UserRound className="h-4 w-4 text-slate-400"/><input required maxLength={80} autoComplete="family-name" value={lastName} onChange={e=>setLastName(e.target.value)} className="min-w-0 w-full py-3 text-sm outline-none" placeholder="Last name"/></span>
          </label>
        </div>
        <label className="block text-xs font-semibold text-slate-700">Create username
          <input required minLength={3} maxLength={40} pattern="[a-zA-Z0-9._-]{3,40}" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" placeholder="e.g. alex.manager"/>
          <span className="mt-1 block font-normal text-slate-500">3–40 letters, numbers, dots, underscores or hyphens.</span>
        </label>
        <label className="block text-xs font-semibold text-slate-700">Create password
          <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-emerald-500"><Lock className="h-4 w-4 text-slate-400"/><input required minLength={12} maxLength={128} autoComplete="new-password" type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} className="min-w-0 flex-1 py-3 text-sm outline-none" placeholder="At least 12 characters"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}</button></span>
        </label>
        <label className="block text-xs font-semibold text-slate-700">Confirm password
          <input required minLength={12} maxLength={128} autoComplete="new-password" type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Enter your password again"/>
        </label>
        <button disabled={loading || !token} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{loading?'Creating secure account…':'Create account & accept invitation'}<ArrowRight className="h-4 w-4"/></button>
        <p className="text-center text-xs text-slate-500">The email address and group access are verified against your one-time invitation.</p>
        <p className="text-center text-xs text-slate-500">Already have a Hotel OS account? <Link href={`/login?inviteToken=${encodeURIComponent(token)}`} className="font-semibold text-emerald-700 hover:underline">Sign in to accept</Link>.</p>
      </form>}
    </section>
  </main>;
}
