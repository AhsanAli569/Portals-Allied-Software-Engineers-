"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";

type Mark = "PRESENT" | "ABSENT" | "LEAVE";
type Status = "PENDING" | "MARKED" | "LOCKED";

type Cell = {
  date: string;
  status: Status;
  mark: Mark | null;
  source: string | null;
  markedAt: string | null;
  note: string | null;
};

type Summary = {
  workingDays: number;
  markedDays: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  pendingDays: number;
  lockedDays: number;
  attendancePct: number;
};

function StatusPill({ status }: { status: Status }) {
  const map: Record<Status, string> = {
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    MARKED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    LOCKED: "bg-red-50 text-red-700 border-red-200",
  };
  return <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${map[status]}`}>{status}</span>;
}
function MarkPill({ mark }: { mark: Mark | null }) {
  if (!mark) return <span className="text-slate-400">—</span>;
  const map: Record<Mark, string> = {
    PRESENT: "bg-emerald-50 text-emerald-700 border-emerald-200",
    ABSENT: "bg-rose-50 text-rose-700 border-rose-200",
    LEAVE: "bg-amber-50 text-amber-700 border-amber-200",
  };
  return <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${map[mark]}`}>{mark}</span>;
}

export default function InternAttendancePage() {
  const router = useRouter();
  const [data, setData] = useState<{ summary: Summary; cells: Cell[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ summary: Summary; cells: Cell[] }>("/attendance/me")
      .then(setData)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
  }, [router]);

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!data) return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-4xl mx-auto px-6 py-8 text-slate-500">Loading…</div>
    </main>
  );

  const s = data.summary;
  const passing = s.attendancePct >= 70;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">My Attendance</h1>
          <p className="text-sm text-slate-500">Threshold to qualify for certificate is <b>70%</b>.</p>
        </div>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat label="Attendance %" value={`${s.attendancePct.toFixed(2)}%`} highlight tone={passing ? "good" : "bad"} />
          <Stat label="Present / Working" value={`${s.presentDays} / ${s.workingDays}`} />
          <Stat label="Absent" value={String(s.absentDays)} />
          <Stat label="Leave" value={String(s.leaveDays)} />
          <Stat label="Pending" value={String(s.pendingDays)} tone="warn" />
          <Stat label="Locked" value={String(s.lockedDays)} tone="bad" />
          <Stat label="Marked days" value={String(s.markedDays)} />
        </section>

        <section className="bg-white border rounded-xl overflow-hidden">
          <div className="px-5 py-3 font-semibold text-slate-800 border-b">History ({data.cells.length})</div>
          {data.cells.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">No attendance records yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="text-left px-4 py-2">Date</th>
                  <th className="text-left px-4 py-2">Status</th>
                  <th className="text-left px-4 py-2">Mark</th>
                  <th className="text-left px-4 py-2">Source</th>
                  <th className="text-left px-4 py-2">Marked at</th>
                  <th className="text-left px-4 py-2">Note</th>
                </tr>
              </thead>
              <tbody>
                {data.cells.map((c) => (
                  <tr key={c.date} className="border-t">
                    <td className="px-4 py-2 font-mono">{c.date}</td>
                    <td className="px-4 py-2"><StatusPill status={c.status} /></td>
                    <td className="px-4 py-2"><MarkPill mark={c.mark} /></td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.source ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.markedAt ? new Date(c.markedAt).toLocaleString() : "—"}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, tone, highlight }: { label: string; value: string; tone?: "good" | "bad" | "warn"; highlight?: boolean }) {
  const baseTone = tone === "good"
    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
    : tone === "bad"
      ? "bg-rose-50 border-rose-200 text-rose-800"
      : tone === "warn"
        ? "bg-amber-50 border-amber-200 text-amber-800"
        : "bg-slate-50 border-slate-200 text-slate-800";
  const cls = highlight
    ? "bg-gradient-to-br from-[#3B5BDB] via-[#4F46E5] to-[#6366F1] text-white border-transparent"
    : baseTone;
  return (
    <div className={`rounded-lg border px-3 py-3 ${cls}`}>
      <div className={`text-[11px] ${highlight ? "text-blue-100" : "opacity-80"}`}>{label}</div>
      <div className="text-xl font-bold">{value}</div>
    </div>
  );
}
