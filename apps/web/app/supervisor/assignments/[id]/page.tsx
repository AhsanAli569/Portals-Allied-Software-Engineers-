"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError, getAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

type Submission = {
  id: string;
  internId: string;
  status: string;
  submittedAt: string;
  fileName?: string | null;
  text?: string | null;
  marks?: string | number | null;
  feedback?: string | null;
  intern: { rollNumber: string; firstName: string; lastName: string; user: { email: string } };
};

type Detail = {
  id: string;
  title: string;
  description: string;
  status: string;
  dueAt: string;
  maxMarks: string | number;
  targets: { internId: string; intern: { rollNumber: string; firstName: string; lastName: string; user: { email: string } } }[];
  submissions: Submission[];
};

export default function SupervisorAssignmentDetail() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [a, setA] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [grading, setGrading] = useState<Record<string, { marks: string; feedback: string; status: "GRADED" | "RESUBMIT" }>>({});

  const load = async () => {
    try {
      const detail = await api<Detail>(`/assignments/${id}`);
      setA(detail);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);

  const publish = async () => {
    setError(null); setInfo(null);
    try {
      await api(`/assignments/${id}/publish`, { method: "POST" });
      setInfo("Published.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
  };
  const close = async () => {
    setError(null); setInfo(null);
    try {
      await api(`/assignments/${id}/close`, { method: "POST" });
      setInfo("Closed.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Failed"); }
  };

  const grade = async (sub: Submission) => {
    const g = grading[sub.id] ?? { marks: "", feedback: "", status: "GRADED" as const };
    setError(null); setInfo(null);
    try {
      await api(`/assignments/submissions/${sub.id}/grade`, {
        method: "POST",
        body: JSON.stringify({ marks: Number(g.marks), feedback: g.feedback || undefined, status: g.status }),
      });
      setInfo("Graded.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Grade failed");
    }
  };

  const openFile = async (sub: Submission) => {
    const token = getAccessToken();
    const r = await fetch(`${API}/assignments/submissions/${sub.id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!r.ok) { setError("Could not open file"); return; }
    const blob = await r.blob();
    window.open(URL.createObjectURL(blob), "_blank");
  };

  if (!a) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-4xl mx-auto px-6 py-8 text-slate-500">Loading…</div>
      </main>
    );
  }

  const subByIntern = new Map(a.submissions.map((s) => [s.internId, s]));

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-5">
        <div>
          <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">&larr; Back</button>
          <div className="flex items-center justify-between mt-1">
            <div>
              <h1 className="text-2xl font-bold text-[#0B1F4B]">{a.title}</h1>
              <p className="text-sm text-slate-500">
                Due {new Date(a.dueAt).toLocaleString()} · Max marks {String(a.maxMarks)} · Status <b>{a.status}</b>
              </p>
            </div>
            <div className="flex gap-2">
              {a.status === "DRAFT" && <Button onClick={publish} variant="gradient">Publish</Button>}
              {a.status !== "CLOSED" && <Button onClick={close} variant="outline">Close</Button>}
            </div>
          </div>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold mb-2 text-slate-800">Description</div>
          <div className="text-sm text-slate-700 whitespace-pre-wrap">{a.description}</div>
        </section>

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold mb-3 text-slate-800">Targets & Submissions ({a.targets.length})</div>
          <ul className="space-y-3">
            {a.targets.map((t) => {
              const sub = subByIntern.get(t.internId);
              const g = grading[sub?.id ?? ""] ?? { marks: "", feedback: "", status: "GRADED" as const };
              return (
                <li key={t.internId} className="border rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">{t.intern.firstName} {t.intern.lastName} <span className="text-xs text-slate-500 font-mono ml-1">{t.intern.rollNumber}</span></div>
                      <div className="text-xs text-slate-500">{t.intern.user.email}</div>
                    </div>
                    {sub ? <StatusBadge status={sub.status} /> : <span className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-full px-2 py-0.5">PENDING</span>}
                  </div>

                  {sub ? (
                    <div className="mt-3 space-y-2">
                      <div className="text-xs text-slate-500">Submitted {new Date(sub.submittedAt).toLocaleString()}</div>
                      {sub.text && <div className="text-sm bg-slate-50 border rounded-md p-2 whitespace-pre-wrap">{sub.text}</div>}
                      {sub.fileName && (
                        <Button size="sm" variant="outline" onClick={() => openFile(sub)}>Open file — {sub.fileName}</Button>
                      )}
                      {sub.marks != null && (
                        <div className="text-xs text-emerald-700">Current grade: <b>{String(sub.marks)}</b>{sub.feedback ? ` — ${sub.feedback}` : ""}</div>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <Field label={`Marks (0–${String(a.maxMarks)})`}>
                          <Input
                            type="number"
                            min={0}
                            max={Number(a.maxMarks)}
                            step="0.01"
                            value={g.marks}
                            onChange={(e) => setGrading({ ...grading, [sub.id]: { ...g, marks: e.target.value } })}
                          />
                        </Field>
                        <Field label="Status">
                          <select
                            value={g.status}
                            onChange={(e) => setGrading({ ...grading, [sub.id]: { ...g, status: e.target.value as any } })}
                            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="GRADED">Graded (final)</option>
                            <option value="RESUBMIT">Ask to resubmit</option>
                          </select>
                        </Field>
                      </div>
                      <Field label="Feedback (optional)">
                        <textarea
                          rows={2}
                          value={g.feedback}
                          onChange={(e) => setGrading({ ...grading, [sub.id]: { ...g, feedback: e.target.value } })}
                          className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </Field>
                      <div className="flex justify-end">
                        <Button size="sm" variant="gradient" disabled={!g.marks} onClick={() => grade(sub)}>Save grade</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 text-xs text-slate-500">No submission yet.</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    PENDING: "bg-slate-50 text-slate-700 border-slate-200",
    SUBMITTED: "bg-blue-50 text-blue-700 border-blue-200",
    LATE: "bg-amber-50 text-amber-700 border-amber-200",
    GRADED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    RESUBMIT: "bg-orange-50 text-orange-700 border-orange-200",
  };
  return (
    <span className={`text-[11px] border rounded-full px-2 py-0.5 ${cls[status] ?? ""}`}>{status}</span>
  );
}
