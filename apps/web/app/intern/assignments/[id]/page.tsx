"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError, getAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

type Detail = {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  maxMarks: string | number;
  status: string;
  mySubmission: {
    id: string;
    status: string;
    submittedAt: string;
    text?: string | null;
    fileName?: string | null;
    marks?: string | number | null;
    feedback?: string | null;
  } | null;
};

export default function InternAssignmentDetail() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [a, setA] = useState<Detail | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const d = await api<Detail>(`/assignments/${id}`);
      setA(d);
      if (d.mySubmission?.text) setText(d.mySubmission.text);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const fd = new FormData();
      if (text) fd.append("text", text);
      if (file) fd.append("file", file);
      await api(`/assignments/${id}/submissions`, { method: "POST", body: fd });
      setInfo("Submitted!");
      setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Submission failed");
    } finally {
      setBusy(false);
    }
  };

  const openFile = async () => {
    if (!a?.mySubmission) return;
    const token = getAccessToken();
    const r = await fetch(`${API}/assignments/submissions/${a.mySubmission.id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!r.ok) return setError("Could not open file");
    const blob = await r.blob();
    window.open(URL.createObjectURL(blob), "_blank");
  };

  if (!a) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-3xl mx-auto px-6 py-8 text-slate-500">Loading…</div>
      </main>
    );
  }

  const closed = a.status === "CLOSED";
  const graded = a.mySubmission?.status === "GRADED";

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-5">
        <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">&larr; Back</button>
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">{a.title}</h1>
          <p className="text-sm text-slate-500">
            Due {new Date(a.dueAt).toLocaleString()} · Max marks {String(a.maxMarks)} · Status <b>{a.status}</b>
          </p>
        </div>

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold mb-2 text-slate-800">Brief</div>
          <div className="text-sm text-slate-700 whitespace-pre-wrap">{a.description}</div>
        </section>

        {a.mySubmission && (
          <section className="bg-white border rounded-xl p-5 space-y-2">
            <div className="font-semibold text-slate-800">Your current submission</div>
            <div className="text-xs text-slate-500">Submitted {new Date(a.mySubmission.submittedAt).toLocaleString()}</div>
            {a.mySubmission.text && (
              <div className="text-sm bg-slate-50 border rounded-md p-2 whitespace-pre-wrap">{a.mySubmission.text}</div>
            )}
            {a.mySubmission.fileName && (
              <Button size="sm" variant="outline" onClick={openFile}>Open file — {a.mySubmission.fileName}</Button>
            )}
            {a.mySubmission.marks != null && (
              <div className="text-sm text-emerald-700">Graded: <b>{String(a.mySubmission.marks)} / {String(a.maxMarks)}</b>{a.mySubmission.feedback ? ` — ${a.mySubmission.feedback}` : ""}</div>
            )}
          </section>
        )}

        {!closed && !graded && (
          <form onSubmit={submit} className="bg-white border rounded-xl p-5 space-y-3">
            <div className="font-semibold text-slate-800">{a.mySubmission ? "Update your submission" : "Submit"}</div>
            <Field label="Notes / answer (optional)">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </Field>
            <Field label="File (PDF, image, etc.) — optional">
              <input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block text-sm"
              />
            </Field>
            {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
            {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}
            <div className="flex justify-end">
              <Button type="submit" variant="gradient" disabled={busy || (!text && !file)}>
                {busy ? "Submitting..." : a.mySubmission ? "Re-submit" : "Submit"}
              </Button>
            </div>
          </form>
        )}

        {graded && (
          <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            This submission has been graded and is final.
          </div>
        )}
        {closed && !graded && (
          <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            This assignment is closed. No further submissions accepted.
          </div>
        )}
      </div>
    </main>
  );
}
