"use client";

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, CheckCircle2, Clock3, Crown, Eye, EyeOff, KeyRound, Plus, Power, RefreshCw, ShieldCheck, Sparkles, UserPlus, X } from 'lucide-react';

type PropertyOwner = { id:string; firstName:string; lastName:string; username:string|null; email:string; isActive:boolean };
type Property = { id:string; name:string; propertyCode:string; city?:string|null; country?:string|null; timezone:string; currency:string; isActive:boolean; _count?:{users:number;rooms:number}; users?:PropertyOwner[] };
type SupportSession = { id:string; sessionReference:string; propertyId:string; reason:string; status:string; scope:string; startedAt:string; expiresAt:string; property?:{name:string} };
type StaffAccount = { id:string; firstName:string; lastName:string; email:string; username:string; role:string; propertyId?:string|null; isActive:boolean };

const ROLE_LABELS:Record<string,string>={
  SUPER_ADMIN:'Super Admin',
  ADMIN:'Hotel Owner',
  MANAGER:'Hotel Manager',
  WAITER:'Waiter (POS)',
  KITCHEN:'KOS Maintainer',
  CHEF:'KOS Maintainer',
  MAID:'Maids',
  HOUSEKEEPING:'Maids',
};

const base=(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/,'');

export default function SuperAdminPage() {
  const [properties,setProperties]=useState<Property[]>([]);
  const [sessions,setSessions]=useState<SupportSession[]>([]);
  const [staffAccounts,setStaffAccounts]=useState<StaffAccount[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');
  const [saving,setSaving]=useState(false);
  const [form,setForm]=useState({
    name:'',propertyCode:'',city:'',country:'Sri Lanka',timezone:'Asia/Colombo',currency:'LKR',
    ownerFirstName:'',ownerLastName:'',ownerUsername:'',ownerEmail:'',ownerPassword:'',
  });
  const [support,setSupport]=useState({propertyId:'',reason:'',durationHours:'1'});
  const [terminationReason,setTerminationReason]=useState('Support session completed');

  // Assign Hotel Owner Modal state
  const [ownerModalProperty,setOwnerModalProperty]=useState<Property|null>(null);
  const [ownerForm,setOwnerForm]=useState({firstName:'',lastName:'',username:'',email:'',password:''});
  const [ownerError,setOwnerError]=useState('');
  const [ownerSaving,setOwnerSaving]=useState(false);

  // Password Reset Modal state
  const [resetTargetProperty,setResetTargetProperty]=useState<Property|null>(null);
  const [resetModalOpen,setResetModalOpen]=useState(false);
  const [resetCandidates,setResetCandidates]=useState<StaffAccount[]>([]);
  const [selectedUserId,setSelectedUserId]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [resetError,setResetError]=useState('');
  const [resetSaving,setResetSaving]=useState(false);

  const request=useCallback(async(path:string,init:RequestInit={})=>{
    const token=localStorage.getItem('access_token');
    if(!token) throw new Error('Please sign in again.');
    const response=await fetch(`${base}${path}`,{...init,headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:`Bearer ${token}`,...((init.headers || {}) as Record<string,string>)},cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message || 'The request could not be completed.');
    return data;
  },[]);

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const [p,s,u]=await Promise.all([request('/super-admin/properties'),request('/super-admin/support-sessions'),request('/auth/staff')]);
      setProperties(Array.isArray(p)?p:[]);setSessions(Array.isArray(s)?s:[]);setStaffAccounts(Array.isArray(u)?u:[]);
      setSupport(v=>({...v,propertyId:v.propertyId || p?.[0]?.id || ''}));
    }catch(e){setError(e instanceof Error?e.message:'Unable to load platform data.');}
    finally{setLoading(false);}
  },[request]);
  useEffect(()=>{void load();},[load]);

  const openPasswordResetModal=(property:Property|null)=>{
    setResetError('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setResetTargetProperty(property);
    const roleOrder:Record<string,number>={ADMIN:0,MANAGER:1,FRONT_OFFICE:2,CASHIER:3,WAITER:4,MAID:5,SUPER_ADMIN:6};
    let candidates=property
      ? staffAccounts.filter(u=>u.propertyId===property.id)
      : staffAccounts.filter(u=>u.role==='SUPER_ADMIN');
    if(!property && candidates.length===0) candidates=staffAccounts;
    const sorted=[...candidates].sort((a,b)=>(roleOrder[a.role]??99)-(roleOrder[b.role]??99));
    setResetCandidates(sorted);
    setSelectedUserId(sorted[0]?.id || '');
    setResetModalOpen(true);
  };

  const generateStrongPassword=()=>{
    const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
    let generated='Hotel@';
    for(let i=0;i<10;i++) generated+=chars.charAt(Math.floor(Math.random()*chars.length));
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
  };

  const submitPasswordReset=async(e:FormEvent)=>{
    e.preventDefault();
    setResetError('');
    const trimmed=newPassword.trim();
    if(!selectedUserId){setResetError('Select an account to reset.');return;}
    if(trimmed.length<4){setResetError('Password must contain at least 4 characters.');return;}
    if(newPassword!==confirmPassword){setResetError('Passwords do not match.');return;}
    setResetSaving(true);
    try{
      const updated=await request(`/auth/staff/${encodeURIComponent(selectedUserId)}`,{
        method:'PATCH',
        body:JSON.stringify({password:trimmed}),
      });
      setResetModalOpen(false);
      setSuccess(`Password reset successfully for ${updated.firstName} ${updated.lastName} (@${updated.username}).`);
    }catch(err){
      setResetError(err instanceof Error?err.message:'Password could not be reset.');
    }finally{
      setResetSaving(false);
    }
  };

  const createProperty=async(e:FormEvent)=>{
    e.preventDefault();setSaving(true);setError('');setSuccess('');
    try{
      const created=await request('/super-admin/properties',{method:'POST',body:JSON.stringify(form)});
      setForm({
        name:'',propertyCode:'',city:'',country:'Sri Lanka',timezone:'Asia/Colombo',currency:'LKR',
        ownerFirstName:'',ownerLastName:'',ownerUsername:'',ownerEmail:'',ownerPassword:'',
      });
      await load();
      setSuccess(created?.owner
        ? `Property ${created.name} created with Hotel Owner @${created.owner.username}.`
        : `Property ${created.name || ''} created.`);
    }catch(e){setError(e instanceof Error?e.message:'Property could not be created.');}
    finally{setSaving(false);}
  };

  const openAssignOwnerModal=(property:Property)=>{
    setOwnerError('');
    setOwnerForm({firstName:property.name,lastName:'Owner',username:'',email:'',password:''});
    setOwnerModalProperty(property);
  };

  const submitAssignOwner=async(e:FormEvent)=>{
    e.preventDefault();
    if(!ownerModalProperty) return;
    setOwnerError('');
    if(ownerForm.password.trim().length<4){setOwnerError('Password must contain at least 4 characters.');return;}
    setOwnerSaving(true);
    try{
      const created=await request('/auth/staff',{
        method:'POST',
        body:JSON.stringify({
          firstName:ownerForm.firstName.trim(),
          lastName:ownerForm.lastName.trim(),
          username:ownerForm.username.trim().toLowerCase(),
          email:ownerForm.email.trim().toLowerCase(),
          password:ownerForm.password.trim(),
          role:'ADMIN',
          propertyId:ownerModalProperty.id,
        }),
      });
      setOwnerModalProperty(null);
      await load();
      setSuccess(`Hotel Owner @${created.username} created for ${ownerModalProperty.name}.`);
    }catch(err){
      setOwnerError(err instanceof Error?err.message:'Hotel Owner could not be created.');
    }finally{
      setOwnerSaving(false);
    }
  };

  const toggleProperty=async(property:Property)=>{
    setSaving(true);setError('');
    try{await request(`/super-admin/properties/${property.id}`,{method:'PATCH',body:JSON.stringify({isActive:!property.isActive})});await load();}
    catch(e){setError(e instanceof Error?e.message:'Property status could not be changed.');}
    finally{setSaving(false);}
  };

  const createSupport=async(e:FormEvent)=>{
    e.preventDefault();setSaving(true);setError('');
    try{await request('/super-admin/support-sessions',{method:'POST',body:JSON.stringify({...support,durationHours:Number(support.durationHours)})});setSupport(v=>({...v,reason:''}));await load();}
    catch(e){setError(e instanceof Error?e.message:'Support session could not be created.');}
    finally{setSaving(false);}
  };

  const terminate=async(session:SupportSession)=>{
    setSaving(true);setError('');
    try{await request(`/super-admin/properties/${session.propertyId}/support-sessions/${session.id}/terminate`,{method:'PATCH',body:JSON.stringify({reason:terminationReason})});await load();}
    catch(e){setError(e instanceof Error?e.message:'Support session could not be terminated.');}
    finally{setSaving(false);}
  };

  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-950 p-6 text-white sm:flex-row sm:items-center">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-600 p-3"><Crown className="h-6 w-6"/></div><div><p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">Platform governance</p><h1 className="text-2xl font-bold">Super Admin Control Centre</h1><p className="mt-1 text-sm text-slate-300">Manage hotel properties and time-limited read-only support access.</p></div></div>
      <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
        <button type="button" onClick={()=>openPasswordResetModal(null)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-3 py-2 text-sm font-semibold text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-50"><KeyRound className="h-4 w-4"/>Reset Super Admin Password</button>
        <button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Refresh</button>
      </div>
    </header>

    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
    {success && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><span className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0"/>{success}</span><button type="button" onClick={()=>setSuccess('')} className="text-emerald-700 hover:text-emerald-900" aria-label="Dismiss"><X className="h-4 w-4"/></button></div>}

    <div className="grid gap-3 sm:grid-cols-3">
      {[['Total properties',properties.length],['Active properties',properties.filter(p=>p.isActive).length],['Active support sessions',sessions.filter(s=>s.status==='ACTIVE' && new Date(s.expiresAt)>new Date()).length]].map(([label,value])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{value}</p></article>)}
    </div>

    <section className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 p-4"><Building2 className="h-5 w-5 text-emerald-700"/><div><h2 className="font-bold text-slate-900">Hotel properties</h2><p className="text-xs text-slate-500">Each property has its own tenant data boundary.</p></div></div>
        {loading?<p className="p-8 text-center text-sm text-slate-500">Loading properties…</p>:properties.length===0?<p className="p-8 text-center text-sm text-slate-500">No hotel properties have been registered.</p>:<div className="divide-y divide-slate-100">{properties.map(p=>{
          const owners = (p.users && p.users.length > 0) ? p.users : staffAccounts.filter(u => u.propertyId === p.id && u.role === 'ADMIN');
          return <div key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><strong className="text-sm text-slate-900">{p.name}</strong><span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">{p.propertyCode}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.isActive?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-500'}`}>{p.isActive?'ACTIVE':'SUSPENDED'}</span></div><p className="mt-1 text-xs text-slate-500">{[p.city,p.country].filter(Boolean).join(', ') || 'Location not set'} · {p.currency} · {p.timezone}</p><div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">{owners.length > 0 ? owners.map(o => <span key={o.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700"><Crown className="h-3 w-3 text-amber-500"/>Owner: @{o.username || o.email.split('@')[0]}</span>) : <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200/70">No Hotel Owner assigned</span>}<span className="text-slate-400">· {p._count?.users ?? 0} staff accounts · {p._count?.rooms ?? 0} rooms</span></div></div><div className="flex flex-wrap items-center gap-2 self-start sm:self-center"><button type="button" disabled={saving} onClick={()=>openAssignOwnerModal(p)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/80 disabled:opacity-50"><UserPlus className="h-3.5 w-3.5"/>{owners.length > 0 ? 'Add Owner' : 'Assign Owner'}</button><button type="button" disabled={saving} onClick={()=>openPasswordResetModal(p)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100/80 disabled:opacity-50"><KeyRound className="h-3.5 w-3.5"/>Reset Password</button><button type="button" disabled={saving} onClick={()=>void toggleProperty(p)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Power className="h-3.5 w-3.5"/>{p.isActive?'Suspend':'Activate'}</button></div></div>;
        })}</div>}
      </div>

      <form onSubmit={createProperty} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2"><Plus className="h-5 w-5 text-emerald-700"/><h2 className="font-bold text-slate-900">Register a hotel</h2></div>
        <label className="block text-xs font-semibold text-slate-600">Property name<input required value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
        <label className="block text-xs font-semibold text-slate-600">Property code<input required minLength={3} maxLength={20} value={form.propertyCode} onChange={e=>setForm(v=>({...v,propertyCode:e.target.value.toUpperCase()}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"/></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600">City<input value={form.city} onChange={e=>setForm(v=>({...v,city:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
          <label className="text-xs font-semibold text-slate-600">Country<input value={form.country} onChange={e=>setForm(v=>({...v,country:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600">Timezone<input required value={form.timezone} onChange={e=>setForm(v=>({...v,timezone:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
          <label className="text-xs font-semibold text-slate-600">Currency<input required minLength={3} maxLength={3} value={form.currency} onChange={e=>setForm(v=>({...v,currency:e.target.value.toUpperCase()}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"/></label>
        </div>
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5"><Crown className="h-3.5 w-3.5 text-amber-500"/>Hotel Owner Account *</p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs font-semibold text-slate-600">First name<input required value={form.ownerFirstName} onChange={e=>setForm(v=>({...v,ownerFirstName:e.target.value}))} placeholder="e.g. Kamal" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
            <label className="text-xs font-semibold text-slate-600">Last name<input required value={form.ownerLastName} onChange={e=>setForm(v=>({...v,ownerLastName:e.target.value}))} placeholder="e.g. Owner" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs font-semibold text-slate-600">Owner username *<input required value={form.ownerUsername} onChange={e=>setForm(v=>({...v,ownerUsername:e.target.value.toLowerCase()}))} placeholder="e.g. owner002" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"/></label>
            <label className="text-xs font-semibold text-slate-600">Owner password *<input required minLength={4} value={form.ownerPassword} onChange={e=>setForm(v=>({...v,ownerPassword:e.target.value}))} placeholder="Min 4 chars" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">Owner email *<input required type="email" value={form.ownerEmail} onChange={e=>setForm(v=>({...v,ownerEmail:e.target.value}))} placeholder="e.g. owner@hotel.com" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
        </div>
        <button disabled={saving} className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{saving?'Saving…':'Create property & Hotel Owner'}</button>
      </form>
    </section>

    <section className="grid gap-5 xl:grid-cols-2">
      <form onSubmit={createSupport} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-700"/><h2 className="font-bold text-slate-900">Start support session</h2></div>
        <p className="text-xs text-slate-500">Creates a read-only, time-limited support record. It does not impersonate a hotel user.</p>
        <label className="block text-xs font-semibold text-slate-600">Hotel property<select required value={support.propertyId} onChange={e=>setSupport(v=>({...v,propertyId:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">{properties.filter(p=>p.isActive).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="block text-xs font-semibold text-slate-600">Support reason<textarea required maxLength={1000} value={support.reason} onChange={e=>setSupport(v=>({...v,reason:e.target.value}))} className="mt-1 min-h-20 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Describe the support request and scope."/></label>
        <label className="block text-xs font-semibold text-slate-600">Duration<select value={support.durationHours} onChange={e=>setSupport(v=>({...v,durationHours:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="1">1 hour</option><option value="2">2 hours</option><option value="4">4 hours</option></select></label>
        <button disabled={saving || !properties.some(p=>p.isActive)} className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">Create read-only support session</button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 p-4"><Clock3 className="h-5 w-5 text-emerald-700"/><div><h2 className="font-bold text-slate-900">Support session history</h2><p className="text-xs text-slate-500">Latest 100 sessions, with expiry and termination state.</p></div></div>
        <div className="max-h-[440px] divide-y divide-slate-100 overflow-y-auto">{sessions.length===0?<p className="p-8 text-center text-sm text-slate-500">No support sessions recorded.</p>:sessions.map(s=><div key={s.id} className="space-y-2 p-4"><div className="flex items-start justify-between gap-3"><div><strong className="font-mono text-xs text-slate-800">{s.sessionReference}</strong><p className="text-xs text-slate-600">{s.property?.name || 'Property'} · {s.scope}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">{new Date(s.expiresAt)<=new Date()?'EXPIRED':s.status}</span></div><p className="text-xs text-slate-500">{s.reason}</p>{s.status==='ACTIVE' && new Date(s.expiresAt)>new Date() && <button disabled={saving} onClick={()=>void terminate(s)} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Terminate session</button>}</div>)}</div>
      </div>
    </section>

    {resetModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={()=>!resetSaving && setResetModalOpen(false)}/>
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-amber-50 p-2 text-amber-700 border border-amber-200/70">
                <KeyRound className="h-4 w-4"/>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Reset Account Password</h3>
                <p className="text-xs text-slate-500">
                  {resetTargetProperty ? `${resetTargetProperty.name} (${resetTargetProperty.propertyCode})` : 'Platform Super Admin Account'}
                </p>
              </div>
            </div>
            <button type="button" onClick={()=>!resetSaving && setResetModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
              <X className="h-4 w-4"/>
            </button>
          </div>

          {resetCandidates.length === 0 ? (
            <div className="space-y-4 py-2 text-sm text-slate-600">
              <p>No Hotel Owner or staff accounts are linked to this property yet.</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={()=>setResetModalOpen(false)} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">Close</button>
                {resetTargetProperty ? (
                  <button
                    type="button"
                    onClick={()=>{
                      const target=resetTargetProperty;
                      setResetModalOpen(false);
                      openAssignOwnerModal(target);
                    }}
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Assign Hotel Owner
                  </button>
                ) : (
                  <Link href="/settings/staff" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">Go to Staff Hub</Link>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={submitPasswordReset} className="space-y-4">
              {resetError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{resetError}</div>}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Account</label>
                <select
                  value={selectedUserId}
                  onChange={e=>setSelectedUserId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  required
                >
                  {resetCandidates.map(u=>(
                    <option key={u.id} value={u.id}>
                      {u.firstName} {u.lastName} (@{u.username}) · {ROLE_LABELS[u.role] || u.role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">New Password (min 4 characters)</label>
                  <button type="button" onClick={generateStrongPassword} className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800">
                    <Sparkles className="h-3 w-3"/>Generate
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={newPassword}
                    onChange={e=>setNewPassword(e.target.value)}
                    placeholder="Enter at least 4 characters"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={()=>setShowPassword(v=>!v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmPassword}
                  onChange={e=>setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" disabled={resetSaving} onClick={()=>setResetModalOpen(false)} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={resetSaving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                  {resetSaving ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    )}
    {ownerModalProperty && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={()=>!ownerSaving && setOwnerModalProperty(null)}/>
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700 border border-emerald-200/70">
                <Crown className="h-4 w-4 text-amber-500"/>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Assign Hotel Owner</h3>
                <p className="text-xs text-slate-500">{ownerModalProperty.name} ({ownerModalProperty.propertyCode})</p>
              </div>
            </div>
            <button type="button" onClick={()=>!ownerSaving && setOwnerModalProperty(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
              <X className="h-4 w-4"/>
            </button>
          </div>
          <form onSubmit={submitAssignOwner} className="space-y-3">
            {ownerError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{ownerError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700">First name *<input required value={ownerForm.firstName} onChange={e=>setOwnerForm(v=>({...v,firstName:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
              <label className="text-xs font-semibold text-slate-700">Last name *<input required value={ownerForm.lastName} onChange={e=>setOwnerForm(v=>({...v,lastName:e.target.value}))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">Owner username *<input required value={ownerForm.username} onChange={e=>setOwnerForm(v=>({...v,username:e.target.value.toLowerCase()}))} placeholder="e.g. owner_kvj" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"/></label>
            <label className="block text-xs font-semibold text-slate-700">Owner email *<input required type="email" value={ownerForm.email} onChange={e=>setOwnerForm(v=>({...v,email:e.target.value}))} placeholder="e.g. owner@hotel.com" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
            <label className="block text-xs font-semibold text-slate-700">Password (min 4 chars) *<input required minLength={4} type="password" value={ownerForm.password} onChange={e=>setOwnerForm(v=>({...v,password:e.target.value}))} placeholder="Enter password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" disabled={ownerSaving} onClick={()=>setOwnerModalProperty(null)} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200">Cancel</button>
              <button type="submit" disabled={ownerSaving} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{ownerSaving ? 'Creating…' : 'Create Hotel Owner'}</button>
            </div>
          </form>
        </div>
      </div>
    )}
  </div>;
}