"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type Me = {
  id: string;
  role: string;
  email: string;
  internProfile?: { id: string; rollNumber: string; firstName: string; lastName: string; programTrack: string } | null;
};

type Assignment = {
  id: string;
  title: string;
  dueAt: string;
  maxMarks: string | number;
  status: string;
  mySubmission: { id: string; status: string; marks?: string | number | null; feedback?: string | null } | null;
};

type Eval = {
  attendanceScore: number;
  assignmentsScore: number;
  presentationScore: number | null;
  totalMarks: number | null;
  status: string;
  certificateEligible: boolean;
  resultsPublished: boolean;
  announcement: { publishedAt: string; message: string } | null;
  breakdown: { assignments: { earned: number; total: number } };
};

type Cert = { id: string; certificateId: string; type: string; status: string; issuedAt: string };

export default function InternHome() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [evalData, setEval] = useState<Eval | null>(null);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Me>("/auth/me").then(async (u) => {
      setMe(u);
      const [a, e, c] = await Promise.all([
        api<Assignment[]>("/assignments"),
        api<Eval>("/evaluations/me/snapshot"),
        api<Cert[]>("/certificates/me/list").catch(() => []),
      ]);
      setAssignments(a);
      setEval(e);
      setCerts(c);
    }).catch((e) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    });
  }, [router]);

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally {
      setAccessToken(null);
      router.replace("/login");
    }
  };

  if (!me) return <main className="p-8 text-slate-500">Loading…</main>;
  if (error) return <main className="p-8 text-red-600">{error}</main>;
  const p = me.internProfile;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        {p && (
          <section className="bg-white border rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4">
            <KV k="Roll #" v={p.rollNumber} />
            <KV k="Name" v={`${p.firstName} ${p.lastName}`} />
            <KV k="Email" v={me.email} />
            <KV k="Track" v={p.programTrack} />
          </section>
        )}

        {evalData?.resultsPublished && evalData.announcement && (
          <section className="bg-gradient-to-br from-[#0B1F4B] via-[#1E3A8A] to-[#3B5BDB] text-white rounded-xl p-5 shadow">
            <div className="text-xs uppercase tracking-wider text-blue-100">CEO Announcement · {new Date(evalData.announcement.publishedAt).toLocaleString()}</div>
            <div className="text-base mt-2 whitespace-pre-wrap">{evalData.announcement.message}</div>
            <div className="mt-4 inline-flex items-center gap-2 bg-white/15 rounded-full px-3 py-1 text-sm">
              <b>Status:</b>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                evalData.status === "PASS" ? "bg-emerald-400 text-emerald-900" :
                evalData.status === "FAIL" ? "bg-rose-400 text-rose-900" :
                "bg-amber-300 text-amber-900"
              }`}>{evalData.status}</span>
              {evalData.totalMarks != null && <span className="text-sm">· Total <b>{evalData.totalMarks.toFixed(2)}</b>/100</span>}
            </div>
          </section>
        )}

        {evalData && (
          <section className="bg-white border rounded-xl p-5">
            <div className="font-semibold text-slate-800 mb-3">
              {evalData.resultsPublished ? "Your final result" : "Evaluation in progress"}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <Stat label="Attendance (/20)" value={evalData.attendanceScore.toFixed(2)} />
              <Stat label="Assignments (/70)" value={evalData.assignmentsScore.toFixed(2)} hint={`Raw ${evalData.breakdown.assignments.earned}/${evalData.breakdown.assignments.total}`} />
              <Stat label="Presentation (/10)" value={evalData.presentationScore == null ? "—" : evalData.presentationScore.toFixed(2)} />
              <Stat label="Total (/100)" value={evalData.totalMarks == null ? "—" : evalData.totalMarks.toFixed(2)} highlight />
            </div>
            {!evalData.resultsPublished && (
              <p className="text-xs text-slate-500 mt-3">Your final total and PASS/FAIL status will be revealed once the CEO publishes results.</p>
            )}
          </section>
        )}

        {certs.length > 0 && (
          <section className="bg-white border rounded-xl p-5">
            <div className="font-semibold text-slate-800 mb-3">Your certificates</div>
            <ul className="divide-y">
              {certs.map((c) => (
                <li key={c.id} className="py-2 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-slate-900">{c.type}</div>
                    <div className="text-xs text-slate-500 font-mono">{c.certificateId} · issued {new Date(c.issuedAt).toLocaleDateString()}</div>
                  </div>
                  <Link href={`/cert/${c.id}`} className="text-sm text-[#1E3A8A] underline">View / Print</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="bg-white border rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold text-slate-800">Your assignments</div>
          </div>
          {!assignments && <div className="text-sm text-slate-500">Loading…</div>}
          {assignments && assignments.length === 0 && <div className="text-sm text-slate-500">No assignments yet.</div>}
          <ul className="divide-y">
            {assignments?.map((a) => {
              const s = a.mySubmission;
              return (
                <li key={a.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-slate-900">{a.title}</div>
                    <div className="text-xs text-slate-500">Due {new Date(a.dueAt).toLocaleString()} · Max {String(a.maxMarks)}</div>
                    {s?.marks != null && (
                      <div className="text-xs text-emerald-700 mt-0.5">Graded: <b>{String(s.marks)}</b>{s.feedback ? ` — ${s.feedback}` : ""}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={s?.status ?? "PENDING"} />
                    <Link href={`/intern/assignments/${a.id}`}>
                      <Button size="sm" variant="outline">Open</Button>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </main>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{k}</div>
      <div className="text-slate-900 font-medium">{v}</div>
    </div>
  );
}
function Stat({ label, value, hint, highlight }: { label: string; value: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg border px-3 py-3 ${highlight ? "bg-gradient-to-br from-[#3B5BDB] via-[#4F46E5] to-[#6366F1] text-white" : "bg-slate-50"}`}>
      <div className={`text-[11px] ${highlight ? "text-blue-100" : "text-slate-500"}`}>{label}</div>
      <div className="text-xl font-bold">{value}</div>
      {hint && <div className={`text-[10px] ${highlight ? "text-blue-100" : "text-slate-500"}`}>{hint}</div>}
    </div>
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
  return <span className={`text-[11px] border rounded-full px-2 py-0.5 ${cls[status] ?? ""}`}>{status}</span>;
}
