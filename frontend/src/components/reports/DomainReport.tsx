"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, RefreshCw, CalendarDays, Building2 } from 'lucide-react';

type PropertyOption = { id:string; name:string; isActive:boolean };
type ReportResponse = {
  reportKey:string;
  property?:{name:string;currency:string;timezone:string};
  period:{from:string;to:string};
  columns:string[];
  rows:Record<string,unknown>[];
  notice?:string;
  generatedAt:string;
};
const dateValue=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const apiBase=(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/,'');

export function DomainReport({reportKey,title,description}:{reportKey:string;title:string;description:string}) {
  const today=useMemo(()=>dateValue(new Date()),[]);
  const [from,setFrom]=useState(today);
  const [to,setTo]=useState(today);
  const [data,setData]=useState<ReportResponse|null>(null);
  const [properties,setProperties]=useState<PropertyOption[]>([]);
  const [propertyId,setPropertyId]=useState('');
  const [isSuperAdmin,setIsSuperAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    const user=JSON.parse(localStorage.getItem('user') || '{}');
    const superAdmin=user.role==='SUPER_ADMIN';
    setIsSuperAdmin(superAdmin);
    if(superAdmin){
      const token=localStorage.getItem('access_token');
      fetch(`${apiBase}/super-admin/properties`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'})
        .then(async response=>{if(!response.ok)throw new Error('Unable to load hotel properties');return response.json();})
        .then((items:PropertyOption[])=>{const active=items.filter(item=>item.isActive);setProperties(active);setPropertyId(current=>current || active[0]?.id || '');if(active.length===0){setError('No active hotel properties are available.');setLoading(false);}})
        .catch(e=>{setError(e instanceof Error?e.message:'Unable to load hotel properties.');setLoading(false);});
    }
  },[]);

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const token=localStorage.getItem('access_token');
      if(!token)throw new Error('Session expired. Please sign in again.');
      if(isSuperAdmin && !propertyId)throw new Error('Select a hotel property to view this report.');
      const params=new URLSearchParams({from,to});
      if(isSuperAdmin)params.set('propertyId',propertyId);
      const response=await fetch(`${apiBase}/analytics/reports/${encodeURIComponent(reportKey)}?${params}`,{
        headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},cache:'no-store',
      });
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.message || 'Unable to load report data.');
      setData(body);
    }catch(e){setData(null);setError(e instanceof Error?e.message:'Unable to load report.');}
    finally{setLoading(false);}
  },[from,to,reportKey,isSuperAdmin,propertyId]);

  useEffect(()=>{if(!isSuperAdmin || propertyId)void load();},[load,isSuperAdmin,propertyId]);

  const exportCsv=()=>{
    if(!data)return;
    const rows=[data.columns,...data.rows.map(row=>data.columns.map(column=>row[column]??''))];
    const csv=rows.map(row=>row.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=`${reportKey}-${from}-to-${to}.csv`;anchor.click();URL.revokeObjectURL(url);
  };

  return <section className="space-y-5">
    <header className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">ADK Hotel OS · Management reports</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p>{data?.property && <p className="mt-1 text-xs text-slate-400">{data.property.name} · {data.property.currency} · {data.property.timezone}</p>}</div>
      <div className="flex gap-2"><button onClick={()=>void load()} disabled={loading || (isSuperAdmin&&!propertyId)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Refresh</button><button onClick={exportCsv} disabled={!data || data.rows.length===0} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"><Download className="h-4 w-4"/>Export CSV</button></div>
    </header>

    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
      {isSuperAdmin && <label className="grid min-w-56 gap-1 text-xs font-semibold text-slate-600"><span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5"/>Property</span><select value={propertyId} onChange={e=>setPropertyId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{properties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label className="grid gap-1 text-xs font-semibold text-slate-600">From<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">To<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
      <span className="inline-flex items-center gap-2 pb-2 text-xs text-slate-500"><CalendarDays className="h-4 w-4"/>Maximum 366 days</span>
    </div>

    {error&&<div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>{error}</div>}
    {loading&&<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading report data…</div>}
    {!loading&&data&&<>
      {data.notice&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{data.notice}</div>}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3"><div><p className="text-sm font-semibold text-slate-900">{data.rows.length.toLocaleString()} records</p><p className="text-xs text-slate-500">Source: live property database</p></div><p className="text-xs text-slate-400">Generated {new Date(data.generatedAt).toLocaleString()}</p></div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{data.columns.map(column=><th key={column} className="whitespace-nowrap px-4 py-3 font-bold">{column.replace(/([A-Z])/g,' $1')}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{data.rows.map((row,index)=><tr key={index} className="hover:bg-slate-50/70">{data.columns.map(column=><td key={column} className="max-w-[320px] px-4 py-3 text-slate-700">{row[column]===null||row[column]===undefined?'—':typeof row[column]==='object'?JSON.stringify(row[column]):String(row[column])}</td>)}</tr>)}</tbody></table></div>{data.rows.length===0&&<p className="p-10 text-center text-sm text-slate-500">No records found for this period.</p>}</div>
    </>}
  </section>;
}
