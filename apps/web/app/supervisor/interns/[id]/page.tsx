"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  CalendarCheck2,
  GraduationCap,
  ClipboardList,
  Presentation,
  Mail,
  Phone,
  IdCard,
  Calendar,
} from "lucide-react";

type Cell = {
  internId: string;
  date: string;
  status: "PENDING" | "MARKED" | "LOCKED";
  mark: "PRESENT" | "ABSENT" | "LEAVE" | null;
  source: string | null;
  markedAt: string | null;
  note: string | null;
  supervisorCanEdit: boolean;
};

type AttendanceHistory = {
  intern: {
    id: string;
    rollNumber: string;
    firstName: string;
    lastName: string;
    startDate: string;
    endDate: string;
  };
  cells: Cell[];
};

type EvaluationDetail = {
  intern: { id: string; rollNumber: string; firstName: string; lastName: string };
  attendanceScore: number;
  assignmentsScore: number;
  presentationScore: number | null;
  totalMarks: number;
  status: string;
  certificateEligible?: boolean;
  resultsPublished?: boolean;
  breakdown: {
    assignments: { earned: number; total: number; items?: Array<{
      id: string;
      title: string;
      maxMarks: number;
      submission?: {
        status: string;
        marks?: number | null;
        feedback?: string | null;
        submittedAt?: string | null;
      } | null;
    }> };
    attendance?: { presentDays: number; totalDays: number; absentDays?: number; leaveDays?: number };
  };
};

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function fmtDate(iso: string) {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00Z" : ""));
  return `${DOW[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}-${String(
    d.getUTCMonth() + 1,
  ).padStart(2, "0")}-${d.getUTCFullYear()}`;
}

function MarkBadge({ mark, status }: { mark: Cell["mark"]; status: Cell["status"] }) {
  if (status === "PENDING") {
    return (
      <span className="text-[11px] rounded-full px-2 py-0.5 border bg-amber-50 text-amber-800 border-amber-200">
        Pending
      </span>
    );
  }
  if (status === "LOCKED" && !mark) {
    return (
      <span className="text-[11px] rounded-full px-2 py-0.5 border bg-rose-50 text-rose-700 border-rose-200">
        Locked
      </span>
    );
  }
  const m = mark ?? "PRESENT";
  const map = {
    PRESENT: "bg-emerald-50 text-emerald-700 border-emerald-200",
    ABSENT: "bg-rose-50 text-rose-700 border-rose-200",
    LEAVE: "bg-amber-50 text-amber-700 border-amber-200",
  } as const;
  return (
    <span className={`text-[11px] rounded-full px-2 py-0.5 border font-semibold ${map[m]}`}>
      {m}
    </span>
  );
}

export default function SupervisorInternDetailPage() {
  const params = useParams<{ id: string }>();
  const internId = params.id;
  const router = useRouter();
  const [attendance, setAttendance] = useState<AttendanceHistory | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [att, ev] = await Promise.all([
          api<AttendanceHistory>(`/attendance/intern/${internId}`),
          api<EvaluationDetail>(`/evaluations/${internId}`),
        ]);
        if (cancelled) return;
        setAttendance(att);
        setEvaluation(ev);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed to load intern detail");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [internId, router]);

  const summary = useMemo(() => {
    if (!attendance) return null;
    const counts = { PRESENT: 0, ABSENT: 0, LEAVE: 0, PENDING: 0, LOCKED: 0 };
    for (const c of attendance.cells) {
      if (c.status === "PENDING") counts.PENDING++;
      else if (c.status === "LOCKED" && !c.mark) counts.LOCKED++;
      else if (c.mark) counts[c.mark]++;
    }
    return counts;
  }, [attendance]);

  if (error) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-4xl mx-auto px-6 py-8">
          <Link href="/supervisor/interns" className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
            <ArrowLeft className="h-4 w-4" /> Back to My Interns
          </Link>
          <div className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </div>
        </div>
      </main>
    );
  }

  if (!attendance || !evaluation) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-4xl mx-auto px-6 py-8 text-slate-500">Loading intern record…</div>
      </main>
    );
  }

  const intern = attendance.intern;

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
      <PortalHeader />
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <Link
          href="/supervisor/interns"
          className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" /> Back to My Interns
        </Link>

        {/* Header card */}
        <section className="rounded-2xl bg-gradient-to-br from-[#1E73E8] via-[#3B5BDB] to-[#4F46E5] text-white p-6 shadow-lg">
          <div className="flex flex-wrap items-center gap-4">
            <div className="h-14 w-14 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-extrabold leading-tight truncate">
                {intern.firstName} {intern.lastName}
              </h1>
              <div className="text-sm text-blue-100/90 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <IdCard className="h-3.5 w-3.5" /> Roll&nbsp;#&nbsp;
                  <code className="font-mono">{intern.rollNumber}</code>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {fmtDate(String(intern.startDate).slice(0, 10))} →{" "}
                  {fmtDate(String(intern.endDate).slice(0, 10))}
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-blue-100/80">Total / 100</div>
              <div className="text-3xl font-extrabold">{evaluation.totalMarks.toFixed(2)}</div>
              <div className="text-xs text-blue-100/90 uppercase tracking-wider">
                {evaluation.status}
              </div>
            </div>
          </div>
        </section>

        {/* Score breakdown */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <ScoreCard
            label="Attendance"
            value={`${evaluation.attendanceScore.toFixed(2)} / 20`}
            hint={
              evaluation.breakdown.attendance
                ? `${evaluation.breakdown.attendance.presentDays}/${evaluation.breakdown.attendance.totalDays} days`
                : undefined
            }
            icon={<CalendarCheck2 className="h-4 w-4" />}
            accent="cyan"
          />
          <ScoreCard
            label="Assignments"
            value={`${evaluation.assignmentsScore.toFixed(2)} / 70`}
            hint={`raw ${evaluation.breakdown.assignments.earned}/${evaluation.breakdown.assignments.total}`}
            icon={<ClipboardList className="h-4 w-4" />}
            accent="emerald"
          />
          <ScoreCard
            label="Presentation"
            value={
              evaluation.presentationScore == null
                ? "— / 10"
                : `${evaluation.presentationScore.toFixed(2)} / 10`
            }
            icon={<Presentation className="h-4 w-4" />}
            accent="violet"
          />
          <ScoreCard
            label="Total"
            value={`${evaluation.totalMarks.toFixed(2)} / 100`}
            hint={evaluation.status}
            accent="blue"
            highlight
          />
        </section>

        {/* Attendance history */}
        <section className="bg-white border rounded-xl overflow-hidden">
          <header className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between">
            <div className="font-semibold text-slate-800 flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-cyan-600" />
              Attendance history
            </div>
            {summary && (
              <div className="text-xs text-slate-600 flex items-center gap-2 flex-wrap">
                <Pill cls="bg-emerald-50 text-emerald-700 border-emerald-200">
                  {summary.PRESENT} present
                </Pill>
                <Pill cls="bg-rose-50 text-rose-700 border-rose-200">
                  {summary.ABSENT} absent
                </Pill>
                <Pill cls="bg-amber-50 text-amber-700 border-amber-200">
                  {summary.LEAVE} leave
                </Pill>
                {summary.PENDING > 0 && (
                  <Pill cls="bg-amber-50 text-amber-800 border-amber-200">
                    {summary.PENDING} pending
                  </Pill>
                )}
                {summary.LOCKED > 0 && (
                  <Pill cls="bg-rose-50 text-rose-700 border-rose-200">{summary.LOCKED} locked</Pill>
                )}
              </div>
            )}
          </header>
          {attendance.cells.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">No attendance records yet.</div>
          ) : (
            <ul className="divide-y max-h-[480px] overflow-y-auto">
              {attendance.cells
                .slice()
                .sort((a, b) => (a.date < b.date ? 1 : -1))
                .map((c) => (
                  <li
                    key={c.date}
                    className="px-5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="text-sm font-medium text-slate-800">{fmtDate(c.date)}</div>
                    <div className="flex items-center gap-2">
                      {c.note && (
                        <span className="text-xs text-slate-500 italic truncate max-w-[280px]">
                          {c.note}
                        </span>
                      )}
                      {c.source && (
                        <span className="text-[10px] uppercase tracking-wider text-slate-400">
                          {c.source}
                        </span>
                      )}
                      <MarkBadge mark={c.mark} status={c.status} />
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </section>

        {/* Assignment history */}
        {evaluation.breakdown.assignments.items && evaluation.breakdown.assignments.items.length > 0 && (
          <section className="bg-white border rounded-xl overflow-hidden">
            <header className="px-5 py-3 border-b bg-slate-50 flex items-center justify-between">
              <div className="font-semibold text-slate-800 flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-emerald-600" />
                Assignment history
              </div>
              <Link href="/supervisor/assignments" className="text-xs text-blue-600 hover:underline">
                Open Assignments page
              </Link>
            </header>
            <ul className="divide-y">
              {evaluation.breakdown.assignments.items.map((a) => {
                const s = a.submission;
                return (
                  <li key={a.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{a.title}</div>
                      <div className="text-xs text-slate-500">
                        Max {a.maxMarks}{" "}
                        {s?.submittedAt && (
                          <>
                            · submitted {fmtDate(String(s.submittedAt).slice(0, 10))}
                          </>
                        )}
                      </div>
                      {s?.feedback && (
                        <div className="text-xs text-slate-600 italic mt-0.5">
                          “{s.feedback}”
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">{s?.status ?? "PENDING"}</div>
                      <div className="font-semibold text-slate-900">
                        {s?.marks != null ? `${s.marks} / ${a.maxMarks}` : "—"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function ScoreCard({
  label,
  value,
  hint,
  icon,
  accent = "blue",
  highlight,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  accent?: "blue" | "cyan" | "emerald" | "violet";
  highlight?: boolean;
}) {
  const a: Record<string, string> = {
    blue: "from-blue-50 to-blue-100/40 text-blue-900",
    cyan: "from-cyan-50 to-cyan-100/40 text-cyan-900",
    emerald: "from-emerald-50 to-emerald-100/40 text-emerald-900",
    violet: "from-violet-50 to-violet-100/40 text-violet-900",
  };
  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        highlight
          ? "bg-gradient-to-br from-[#1E73E8] via-[#3B5BDB] to-[#4F46E5] text-white border-transparent shadow"
          : `bg-gradient-to-br ${a[accent]} border-slate-200`
      }`}
    >
      <div
        className={`text-[11px] uppercase tracking-wider flex items-center gap-1 ${
          highlight ? "text-blue-100/90" : "opacity-70"
        }`}
      >
        {icon}
        {label}
      </div>
      <div className="text-xl font-extrabold mt-0.5">{value}</div>
      {hint && (
        <div className={`text-[10px] ${highlight ? "text-blue-100/80" : "opacity-70"}`}>{hint}</div>
      )}
    </div>
  );
}

function Pill({ cls, children }: { cls: string; children: React.ReactNode }) {
  return (
    <span className={`text-[11px] rounded-full px-2 py-0.5 border ${cls}`}>{children}</span>
  );
}
