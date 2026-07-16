"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Intern = { id: string; rollNumber: string; firstName: string; lastName: string };
type Pres = {
  internId: string;
  score: number | string;
  contentScore: number | string | null;
  deliveryScore: number | string | null;
  qaScore: number | string | null;
  notes: string | null;
  evaluatedAt: string;
};

export default function PresentationsPage() {
  const router = useRouter();
  const [interns, setInterns] = useState<Intern[]>([]);
  const [internId, setInternId] = useState("");
  const [current, setCurrent] = useState<Pres | null>(null);
  const [score, setScore] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [delivery, setDelivery] = useState<string>("");
  const [qa, setQa] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<any[]>("/supervisions/_interns/all")
      .then((list) => setInterns(list.map((i) => ({
        id: i.id, rollNumber: i.rollNumber, firstName: i.firstName, lastName: i.lastName,
      }))))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed to load interns");
      });
  }, [router]);

  useEffect(() => {
    if (!internId) { setCurrent(null); return; }
    api<Pres | null>(`/presentations/${internId}`).then((r) => {
      setCurrent(r);
      if (r) {
        setScore(String(r.score));
        setContent(r.contentScore != null ? String(r.contentScore) : "");
        setDelivery(r.deliveryScore != null ? String(r.deliveryScore) : "");
        setQa(r.qaScore != null ? String(r.qaScore) : "");
        setNotes(r.notes ?? "");
      } else {
        setScore(""); setContent(""); setDelivery(""); setQa(""); setNotes("");
      }
    }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed to load presentation");
    });
  }, [internId, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    try {
      const body: any = { internId, score: Number(score) };
      if (content) body.contentScore = Number(content);
      if (delivery) body.deliveryScore = Number(delivery);
      if (qa) body.qaScore = Number(qa);
      if (notes) body.notes = notes;
      await api("/presentations", { method: "POST", body: JSON.stringify(body) });
      setInfo("Saved.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Presentation Evaluation</h1>
          <p className="text-sm text-slate-500">Score is on a 0–10 scale and contributes the 10-point presentation component to the final evaluation.</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <form onSubmit={submit} className="bg-white border rounded-xl p-5 space-y-3">
          <Field label="Intern">
            <select
              value={internId}
              onChange={(e) => setInternId(e.target.value)}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select intern…</option>
              {interns.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.firstName} {i.lastName} · {i.rollNumber}
                </option>
              ))}
            </select>
          </Field>

          {internId && (
            <>
              <Field label="Score (0–10)">
                <Input type="number" min={0} max={10} step="0.1" value={score} onChange={(e) => setScore(e.target.value)} required />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Content (opt)"><Input type="number" min={0} max={10} step="0.1" value={content} onChange={(e) => setContent(e.target.value)} /></Field>
                <Field label="Delivery (opt)"><Input type="number" min={0} max={10} step="0.1" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></Field>
                <Field label="Q&amp;A (opt)"><Input type="number" min={0} max={10} step="0.1" value={qa} onChange={(e) => setQa(e.target.value)} /></Field>
              </div>
              <Field label="Notes (optional)">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </Field>
              <Button type="submit" variant="gradient" disabled={busy}>
                {busy ? "Saving…" : current ? "Update score" : "Record score"}
              </Button>
              {current && (
                <div className="text-xs text-slate-500">Last recorded {new Date(current.evaluatedAt).toLocaleString()}.</div>
              )}
            </>
          )}
        </form>
      </div>
    </main>
  );
}
