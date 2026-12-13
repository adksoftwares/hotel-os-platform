"use client";

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, Building2, Eye, EyeOff, Lock, User } from 'lucide-react';

export default function Login() {
  const router = useRouter();
  const [identifier,setIdentifier] = useState('');
  const [password,setPassword] = useState('');
  const [showPassword,setShowPassword] = useState(false);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);

  const handleLogin = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      // Remove legacy browser-cached staff credentials; authentication is server-owned.
      localStorage.removeItem('hotel_staff_accounts');
      const base=(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/,'');
      const response=await fetch(`${base}/auth/login`,{
        method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({email:identifier.trim(),password}),
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.message || 'Invalid username/email or password.');
      if(typeof data.access_token!=='string' || !data.access_token || !data.user) throw new Error('Authentication service returned an invalid response.');
      let accessToken = data.access_token;
      let user = data.user;
      const inviteToken = new URLSearchParams(window.location.search).get('inviteToken');
      if (inviteToken) {
        const accepted = await fetch(`${base}/organizations/invitations/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ token: inviteToken }),
        });
        const invitation = await accepted.json().catch(() => ({}));
        if (!accepted.ok) throw new Error(invitation.message || 'Unable to accept this invitation. The link may have expired or belong to another email address.');
        accessToken = invitation.access_token || accessToken;
        const membershipRole = invitation.membership?.role;
        user = {
          ...user,
          propertyId: invitation.activeProperty?.id || user.propertyId,
          organizationId: invitation.organizationId,
          organizationRole: membershipRole,
          role: membershipRole === 'GROUP_OWNER' || membershipRole === 'GROUP_ADMIN' ? 'ADMIN' : membershipRole === 'GROUP_MANAGER' ? 'MANAGER' : membershipRole === 'GROUP_VIEWER' ? 'GROUP_VIEWER' : user.role,
        };
      }
      localStorage.setItem('access_token',accessToken);
      localStorage.setItem('user',JSON.stringify(user));
      if(user.role==='SUPER_ADMIN') router.replace('/super-admin');
      else if(user.role==='WAITER') router.replace('/pos/waiter');
      else if(user.role==='MAID' || user.role==='HOUSEKEEPING') router.replace('/rooms/housekeeper');
      else if(user.role==='CASHIER') router.replace('/cashier');
      else if(user.role==='FRONT_OFFICE' || user.role==='RECEPTIONIST') router.replace('/front-desk');
      else if(user.role==='RESERVATIONS') router.replace('/reservations');
      else if(user.role==='KITCHEN' || user.role==='CHEF') router.replace('/kitchen');
      else if(user.role==='INVENTORY') router.replace('/inventory');
      else if(user.role==='MAINTENANCE') router.replace('/maintenance');
      else if(user.role==='AUDITOR') router.replace('/reports/audit');
      else router.replace('/');
    } catch(e) {
      setError(e instanceof Error ? e.message : 'Unable to authenticate. Please try again.');
    } finally { setLoading(false); }
  };

  return <main className="flex min-h-screen items-center justify-center bg-[#f4f7f7] p-4">
    <div className="w-full max-w-md overflow-hidden rounded-[28px] border border-[#e1eae8] bg-white shadow-[0_24px_70px_rgba(18,59,67,0.12)]">
      <header className="border-b border-[#1b5960] bg-[#123b43] p-8 text-center text-white">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1b7772]"><Building2 className="h-6 w-6"/></div>
        <h1 className="text-xl font-bold tracking-tight">ADK Hotel OS</h1>
        <p className="mt-1 text-xs text-[#b8d0cd]">Premium Hospitality Management</p>
      </header>
      <form onSubmit={handleLogin} className="space-y-5 p-7">
        <div><h2 className="text-base font-bold text-slate-900">Secure workstation login</h2><p className="mt-1 text-xs text-slate-500">Use the account issued by your hotel administrator.</p></div>
        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><span>{error}</span></div>}
        <label className="block text-xs font-semibold text-slate-700">Username or email
          <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-[#78b5ad]"><User className="h-4 w-4 text-slate-400"/><input required autoComplete="username" value={identifier} onChange={e=>setIdentifier(e.target.value)} className="min-w-0 flex-1 py-3 text-sm outline-none" placeholder="Your username or email"/></span>
        </label>
        <label className="block text-xs font-semibold text-slate-700">Password
          <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:ring-2 focus-within:ring-emerald-500"><Lock className="h-4 w-4 text-slate-400"/><input required autoComplete="current-password" type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} className="min-w-0 flex-1 py-3 text-sm outline-none" placeholder="Enter your password"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}</button></span>
        </label>
        <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#174b54] px-4 py-3 text-sm font-bold text-white hover:bg-[#123b43] disabled:opacity-50">{loading?'Authenticating…':'Sign in'}<ArrowRight className="h-4 w-4"/></button>
        <p className="text-center text-[11px] text-slate-400">Authentication is verified by the hotel server. Offline or demo credentials are not accepted.</p>
      </form>
    </div>
  </main>;
}