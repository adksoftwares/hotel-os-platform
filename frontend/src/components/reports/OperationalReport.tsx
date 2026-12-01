"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, AlertCircle, CalendarDays } from 'lucide-react';

type Data = {
  property?: { currency?: string; name?: string; timezone?: string } | null;
  rooms: { total:number; occupied:number; vacant:number; reserved:number; outOfService:number; occupancyRate:number };
  frontOffice: { arrivals:number; departures:number; activeStays:number; reservationsCreated:number };
  housekeeping: { dirty:number; ready:number };
  maintenance: { openIssues:number };
  finance: { folioGross:number; folioPaid:number; folioOutstanding:number; capturedPayments:number; capturedPaymentCount:number };
  restaurant: { orders:number };
  generatedAt:string;
};
const dateValue = (d:Date) => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const formatMoney = (n:number, currency:string) => new Intl.NumberFormat(undefined,{style:'currency',currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',maximumFractionDigits:2}).format(n);

export function OperationalReport({ title, description }: { title:string; description:string }) {
  const today = useMemo(() => dateValue(new Date()), []);
  const [from,setFrom] = useState(today);
  const [to,setTo] = useState(today);
  const [data,setData] = useState<Data|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const token = localStorage.getItem('access_token');
      if (!token) throw new Error('Session expired. Please sign in again.');
      const params = new URLSearchParams({from,to});
      const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/,'');
      const res = await fetch(`${base}/analytics/operations?${params}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},cache:'no-store'});
      const body = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(body.message || 'Unable to load live report data.');
      setData(body);
    } catch(e) { setData(null); setError(e instanceof Error ? e.message : 'Unable to load report.'); }
    finally { setLoading(false); }
  },[from,to]);
  useEffect(()=>{ void load(); },[load]);

  const metrics = data ? [
    ['Occupancy rate',`${data.rooms.occupancyRate}%`],['Total rooms',data.rooms.total],['Occupied',data.rooms.occupied],['Vacant',data.rooms.vacant],
    ['Reserved',data.rooms.reserved],['Out of service',data.rooms.outOfService],['Arrivals',data.frontOffice.arrivals],
    ['Departures',data.frontOffice.departures],['Active stays',data.frontOffice.activeStays],['Reservations created',data.frontOffice.reservationsCreated],
    ['Dirty rooms',data.housekeeping.dirty],['Ready rooms',data.housekeeping.ready],['Open maintenance',data.maintenance.openIssues],
    ['Restaurant orders',data.restaurant.orders],['Captured payment count',data.finance.capturedPaymentCount],
  ] as [string,string|number][] : [];

  const exportCsv = () => {
    if (!data) return;
    const rows = [['Metric','Value'],...metrics,['Folio gross',data.finance.folioGross],['Folio paid',data.finance.folioPaid],['Outstanding',data.finance.folioOutstanding],['Captured payments',data.finance.capturedPayments]];
    const csv = rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a'); a.href=url; a.download=`${title.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${from}-${to}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return <section className="space-y-5">
    <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">ADK Hotel OS · Live reporting</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p></div>
      <div className="flex gap-2">
        <button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Refresh</button>
        <button onClick={exportCsv} disabled={!data} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"><Download className="h-4 w-4"/>Export CSV</button>
      </div>
    </header>
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <label className="grid gap-1 text-xs font-semibold text-slate-600">From<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
      <label className="grid gap-1 text-xs font-semibold text-slate-600">To<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
      <span className="inline-flex items-center gap-2 pb-2 text-xs text-slate-500"><CalendarDays className="h-4 w-4"/>Maximum 366 days</span>
    </div>
    {error && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="h-4 w-4 shrink-0"/>{error}</div>}
    {loading && <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading property data…</div>}
    {!loading && data && <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[['Occupancy',`${data.rooms.occupancyRate}%`,`${data.rooms.occupied} of ${data.rooms.total} rooms`],['Arrivals',data.frontOffice.arrivals,'Expected in selected period'],['Departures',data.frontOffice.departures,'Expected in selected period'],['Captured payments',formatMoney(data.finance.capturedPayments,data.property?.currency || 'USD'),`${data.finance.capturedPaymentCount} transactions`]].map(([label,value,note])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></article>)}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="border-b border-slate-100 p-4"><h2 className="font-semibold text-slate-900">Operational detail</h2><p className="text-xs text-slate-500">Live values scoped to {data.property?.name || 'the authenticated property'}. Currency: {data.property?.currency || 'USD'}.</p></div><div className="divide-y divide-slate-100 sm:grid sm:grid-cols-2 sm:divide-y-0">{metrics.map(([label,value])=><div key={label} className="flex justify-between gap-4 px-4 py-3 text-sm sm:border-b sm:border-slate-100"><span className="text-slate-600">{label}</span><strong className="tabular-nums text-slate-900">{value}</strong></div>)}</div></div>
      <div className="grid gap-3 sm:grid-cols-3">{[['Folio gross',formatMoney(data.finance.folioGross,data.property?.currency || 'USD')],['Folio paid',formatMoney(data.finance.folioPaid,data.property?.currency || 'USD')],['Outstanding balance',formatMoney(data.finance.folioOutstanding,data.property?.currency || 'USD')]].map(([label,value])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-xl font-bold text-slate-900">{value}</p></article>)}</div>
      <p className="text-right text-xs text-slate-400">Generated {new Date(data.generatedAt).toLocaleString()}</p>
    </>}
  </section>;
}