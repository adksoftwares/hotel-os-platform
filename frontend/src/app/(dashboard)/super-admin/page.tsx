"use client";

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Building2, Crown, Plus, RefreshCw, ShieldCheck, Power, Clock3 } from 'lucide-react';

type Property = { id:string; name:string; propertyCode:string; city?:string|null; country?:string|null; timezone:string; currency:string; isActive:boolean; _count?:{users:number;rooms:number} };
type SupportSession = { id:string; sessionReference:string; propertyId:string; reason:string; status:string; scope:string; startedAt:string; expiresAt:string; property?:{name:string} };

const base=(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/,'');

export default function SuperAdminPage() {
  const [properties,setProperties]=useState<Property[]>([]);
  const [sessions,setSessions]=useState<SupportSession[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [form,setForm]=useState({name:'',propertyCode:'',city:'',country:'Sri Lanka',timezone:'Asia/Colombo',currency:'LKR'});
  const [support,setSupport]=useState({propertyId:'',reason:'',durationHours:'1'});
  const [terminationReason,setTerminationReason]=useState('Support session completed');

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
      const [p,s]=await Promise.all([request('/super-admin/properties'),request('/super-admin/support-sessions')]);
      setProperties(Array.isArray(p)?p:[]);setSessions(Array.isArray(s)?s:[]);
      setSupport(v=>({...v,propertyId:v.propertyId || p?.[0]?.id || ''}));
    }catch(e){setError(e instanceof Error?e.message:'Unable to load platform data.');}
    finally{setLoading(false);}
  },[request]);
  useEffect(()=>{void load();},[load]);

  const createProperty=async(e:FormEvent)=>{
    e.preventDefault();setSaving(true);setError('');
    try{
      await request('/super-admin/properties',{method:'POST',body:JSON.stringify(form)});
      setForm({name:'',propertyCode:'',city:'',country:'Sri Lanka',timezone:'Asia/Colombo',currency:'LKR'});
      await load();
    }catch(e){setError(e instanceof Error?e.message:'Property could not be created.');}
    finally{setSaving(false);}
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
      <button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Refresh</button>
    </header>

    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}

    <div className="grid gap-3 sm:grid-cols-3">
      {[['Total properties',properties.length],['Active properties',properties.filter(p=>p.isActive).length],['Active support sessions',sessions.filter(s=>s.status==='ACTIVE' && new Date(s.expiresAt)>new Date()).length]].map(([label,value])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{value}</p></article>)}
    </div>

    <section className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-100 p-4"><Building2 className="h-5 w-5 text-emerald-700"/><div><h2 className="font-bold text-slate-900">Hotel properties</h2><p className="text-xs text-slate-500">Each property has its own tenant data boundary.</p></div></div>
        {loading?<p className="p-8 text-center text-sm text-slate-500">Loading properties…</p>:properties.length===0?<p className="p-8 text-center text-sm text-slate-500">No hotel properties have been registered.</p>:<div className="divide-y divide-slate-100">{properties.map(p=><div key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><strong className="text-sm text-slate-900">{p.name}</strong><span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">{p.propertyCode}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.isActive?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-500'}`}>{p.isActive?'ACTIVE':'SUSPENDED'}</span></div><p className="mt-1 text-xs text-slate-500">{[p.city,p.country].filter(Boolean).join(', ') || 'Location not set'} · {p.currency} · {p.timezone}</p><p className="mt-1 text-xs text-slate-400">{p._count?.users ?? 0} staff accounts · {p._count?.rooms ?? 0} rooms</p></div><button disabled={saving} onClick={()=>void toggleProperty(p)} className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Power className="h-3.5 w-3.5"/>{p.isActive?'Suspend':'Activate'}</button></div>)}</div>}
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
        <button disabled={saving} className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{saving?'Saving…':'Create property'}</button>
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
  </div>;
}