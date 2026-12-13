"use client";

import { useCallback, useEffect, useState } from "react";

const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001").replace(/\/$/, "");
type Row = { id: string; rating: number; category: string; title?: string; comment?: string; status: string; response?: string; createdAt: string };

export default function FeedbackPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState(5);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const r = await fetch(API + path, { ...init, headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("access_token") }, cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || "Request failed");
    return d;
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await request("/feedback");
      setRows(Array.isArray(d) ? d : []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load feedback");
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await request("/feedback", { method: "POST", body: JSON.stringify({ title: title.trim(), comment: comment.trim(), rating, category: "GENERAL" }) });
      setTitle(""); setComment(""); setRating(5);
      setNotice("Guest feedback saved.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save feedback");
    } finally { setSaving(false); }
  };

  const respond = async (id: string) => {
    const response = (replies[id] || "").trim();
    if (!response) return;
    setReplyingId(id); setError(""); setNotice("");
    try {
      await request("/feedback/" + id + "/respond", { method: "PATCH", body: JSON.stringify({ response }) });
      setReplies(v => ({ ...v, [id]: "" }));
      setNotice("Management response saved.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save response");
    } finally { setReplyingId(null); }
  };

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Guest feedback</h1>
        <p className="mt-1 text-sm text-slate-500">Capture guest comments and follow up with a clear management response.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
        <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Record guest feedback</h2>
            <p className="mt-1 text-xs text-slate-500">Add the guest's main comment and rating.</p>
          </div>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">Feedback title *
            <input required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Excellent service at reception" className="hotel-input" />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">Guest rating
            <select value={rating} onChange={e => setRating(Number(e.target.value))} className="hotel-input">{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} / 5 · {n === 5 ? "Excellent" : n === 4 ? "Good" : n === 3 ? "Average" : n === 2 ? "Poor" : "Very poor"}</option>)}</select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-700">Guest comment <span className="font-normal text-slate-400">(optional)</span>
            <textarea rows={4} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} placeholder="What did the guest say?" className="hotel-input min-h-[104px] resize-y" />
          </label>
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button disabled={saving || !title.trim()} className="hotel-button hotel-button-primary disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving…" : "Save feedback"}</button>
          </div>
        </form>

        <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-slate-900">Feedback at a glance</h2>
          <p className="mt-1 text-xs text-slate-500">A simple way to keep service quality visible.</p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Total records</p><p className="mt-1 text-2xl font-bold text-slate-900">{rows.length}</p></div>
            <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Awaiting reply</p><p className="mt-1 text-2xl font-bold text-slate-900">{rows.filter(x => !x.response).length}</p></div>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">Respond to feedback directly from the register below. Replies remain attached to the original guest record.</p>
        </aside>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div><h2 className="text-sm font-bold text-slate-900">Feedback register</h2><p className="mt-0.5 text-xs text-slate-500">{rows.length} record{rows.length === 1 ? "" : "s"}</p></div>
        </div>
        {rows.length === 0 ? <div className="p-10 text-center"><p className="text-sm font-semibold text-slate-700">No feedback recorded yet</p><p className="mt-1 text-xs text-slate-500">New guest feedback will appear here.</p></div> : rows.map(x => (
          <article key={x.id} className="space-y-3 border-b border-slate-100 p-5 last:border-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h3 className="text-sm font-semibold text-slate-900">{x.title || x.category}</h3><p className="mt-1 text-[11px] text-slate-400">{new Date(x.createdAt).toLocaleString()}</p></div>
              <div className="text-right"><p className="text-sm tracking-wide text-amber-500" aria-label={x.rating + " out of 5"}>{"★".repeat(Math.max(0, Math.min(5, x.rating))) + "☆".repeat(Math.max(0, 5 - x.rating))}</p><p className="text-[11px] text-slate-500">{x.status}</p></div>
            </div>
            {x.comment && <p className="text-sm leading-6 text-slate-600">{x.comment}</p>}
            {x.response ? <div className="rounded-xl bg-emerald-50 px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">Management response</p><p className="mt-1 text-sm text-emerald-900">{x.response}</p></div> : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input value={replies[x.id] || ""} onChange={e => setReplies(v => ({ ...v, [x.id]: e.target.value }))} maxLength={2000} placeholder="Write a response to this guest…" className="hotel-input min-w-0 flex-1" />
                <button type="button" onClick={() => void respond(x.id)} disabled={!replies[x.id]?.trim() || replyingId === x.id} className="hotel-button hotel-button-secondary disabled:opacity-50">{replyingId === x.id ? "Sending…" : "Send reply"}</button>
              </div>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}
