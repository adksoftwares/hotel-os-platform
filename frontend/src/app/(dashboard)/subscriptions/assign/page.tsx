"use client";

import { useEffect, useState } from "react";

const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001").replace(/\/$/, "");
type Plan = { id: string; name: string; code: string };

export default function AssignSubscriptionPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [planId, setPlanId] = useState("");
  const [billingCycle, setBillingCycle] = useState("MONTHLY");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const request = async (path: string, body?: any) => {
    const r = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("access_token") }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || "Request failed");
    return d;
  };

  useEffect(() => {
    request("/subscriptions/plans").then((d) => setPlans(Array.isArray(d) ? d : [])).catch((e) => setError(e.message || "Unable to load plans")).finally(() => setLoading(false));
  }, []);

  const selectedPlan = plans.find(p => p.id === planId);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setMessage("");
    if (!propertyId.trim() || !planId) return;
    setSaving(true);
    try {
      const d = await request("/subscriptions/assign", { propertyId: propertyId.trim(), planId, billingCycle });
      setMessage("Subscription created with status " + d.status + ". A platform invoice has been issued; collect payment before activation.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to assign plan");
    } finally { setSaving(false); }
  };

  return (
    <main className="max-w-3xl space-y-6">
      <header><h1 className="text-2xl font-bold text-slate-900">Assign subscription plan</h1><p className="mt-1 text-sm text-slate-500">Choose a hotel, select its plan and create the billing invoice.</p></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      <form onSubmit={submit} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="space-y-5 p-5 sm:p-6">
          <section className="space-y-3">
            <div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">1</span><div><h2 className="text-sm font-bold text-slate-900">Select hotel property</h2><p className="text-xs text-slate-500">Enter the property ID provided in Super Admin.</p></div></div>
            <label className="grid gap-1.5 text-xs font-semibold text-slate-700">Property ID *
              <input required value={propertyId} onChange={e => setPropertyId(e.target.value)} className="hotel-input font-mono" placeholder="Paste property UUID" autoComplete="off" />
            </label>
          </section>
          <div className="border-t border-slate-100" />
          <section className="space-y-3">
            <div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">2</span><div><h2 className="text-sm font-bold text-slate-900">Choose subscription plan</h2><p className="text-xs text-slate-500">Select the service package for this property.</p></div></div>
            {loading ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Loading available plans…</p> : plans.length === 0 ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">No subscription plans are available. Create a plan before assigning a subscription.</p> : (
              <div className="grid gap-2 sm:grid-cols-2">
                {plans.map(p => <label key={p.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${planId === p.id ? "border-slate-800 bg-slate-50 ring-1 ring-slate-800" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="subscription-plan" value={p.id} checked={planId === p.id} onChange={() => setPlanId(p.id)} className="mt-0.5 h-4 w-4 accent-slate-800" />
                  <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{p.name}</span><span className="mt-1 block text-[11px] text-slate-500">Plan code: {p.code}</span></span>
                </label>)}
              </div>
            )}
          </section>
          <div className="border-t border-slate-100" />
          <section className="space-y-3">
            <div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">3</span><div><h2 className="text-sm font-bold text-slate-900">Set billing cycle</h2><p className="text-xs text-slate-500">Choose how often the subscription is billed.</p></div></div>
            <div className="grid grid-cols-2 gap-2">
              {[{ value: "MONTHLY", title: "Monthly", note: "Billed every month" }, { value: "ANNUAL", title: "Annual", note: "Billed once a year" }].map(c => <button key={c.value} type="button" onClick={() => setBillingCycle(c.value)} className={`rounded-xl border p-3 text-left transition-colors ${billingCycle === c.value ? "border-slate-800 bg-slate-50 ring-1 ring-slate-800" : "border-slate-200 hover:border-slate-300"}`}><span className="block text-sm font-semibold text-slate-900">{c.title}</span><span className="mt-1 block text-[11px] text-slate-500">{c.note}</span></button>)}
            </div>
          </section>
          {selectedPlan && <div className="rounded-xl bg-slate-50 px-4 py-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Assignment summary</p><p className="mt-1 text-sm font-semibold text-slate-900">{selectedPlan.name} · {billingCycle === "MONTHLY" ? "Monthly billing" : "Annual billing"}</p></div>}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 p-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => { setPropertyId(""); setPlanId(""); setBillingCycle("MONTHLY"); setError(""); setMessage(""); }} className="hotel-button hotel-button-secondary">Clear form</button>
          <button disabled={saving || loading || !propertyId.trim() || !planId || plans.length === 0} className="hotel-button hotel-button-primary disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Creating invoice…" : "Create subscription invoice"}</button>
        </div>
      </form>
    </main>
  );
}
