"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Users as UsersIcon, Save, ClipboardList, GraduationCap } from "lucide-react";

type EvalSnapshot = {
  attendanceScore: number;
  assignmentsScore: number;
  presentationScore: number | null;
  totalMarks: number;
  status: string;
  certificateEligible?: boolean;
  resultsPublished?: boolean;
  breakdown: {
    assignments: { earned: number; total: number };
    attendance?: { presentDays: number; totalDays: number };
  };
};

type Row = {
  supervisionId: string;
  startedAt: string;
  intern: {
    id: string;
    rollNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    programTrack: string;
  };
  evaluation: EvalSnapshot;
};

type Draft = {
  /** local-only edit value for presentation score (0–10). Empty string = unsaved blank. */
  presentation: string;
};

export default function MyInternsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await api<Row[]>("/supervisions/mine");
      setRows(data);
      // Seed drafts from server values so the input shows existing scores.
      setDrafts((prev) => {
        const next = { ...prev };
        for (const r of data) {
          if (next[r.intern.id] === undefined) {
            next[r.intern.id] = {
              presentation:
                r.evaluation.presentationScore == null
                  ? ""
                  : String(r.evaluation.presentationScore),
            };
          }
        }
        return next;
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else if (e instanceof ApiError && e.status === 403)
        setError("Only supervisors can view this page.");
      else setError(e instanceof Error ? e.message : "Failed to load");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const setDraft = (internId: string, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [internId]: { ...(prev[internId] ?? { presentation: "" }), ...patch } }));

  const savePresentation = async (r: Row) => {
    const raw = drafts[r.intern.id]?.presentation ?? "";
    if (raw === "") return;
    const score = Number(raw);
    if (!Number.isFinite(score) || score < 0 || score > 10) {
      setError("Presentation score must be a number between 0 and 10.");
      return;
    }
    setSavingId(r.intern.id);
    setError(null);
    setInfo(null);
    try {
      await api("/presentations", {
        method: "POST",
        body: JSON.stringify({ internId: r.intern.id, score }),
      });
      setInfo(`Saved presentation score ${score}/10 for ${r.intern.firstName} ${r.intern.lastName}.`);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to save score");
    } finally {
      setSavingId(null);
    }
  };

  const totals = useMemo(() => {
    if (!rows) return null;
    const n = rows.length || 1;
    const avg = (k: (r: Row) => number) =>
      rows.reduce((s, r) => s + (Number.isFinite(k(r)) ? k(r) : 0), 0) / n;
    return {
      attendance: avg((r) => r.evaluation.attendanceScore),
      assignments: avg((r) => r.evaluation.assignmentsScore),
      presentation: avg((r) => r.evaluation.presentationScore ?? 0),
      total: avg((r) => r.evaluation.totalMarks),
      withPresentation: rows.filter((r) => r.evaluation.presentationScore != null).length,
    };
  }, [rows]);

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
      <PortalHeader />
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B] flex items-center gap-2">
              <UsersIcon className="h-6 w-6 text-[#1E73E8]" />
              My Interns &amp; Evaluations
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              All assigned interns in one screen. Enter the presentation score per row
              and save. Assignment marks come from your gradings; attendance from the daily
              attendance form.
            </p>
            <p className="text-xs text-slate-400">Max 50 active interns per supervisor.</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/supervisor/assignments">
              <Button variant="outline" size="sm" className="gap-1">
                <ClipboardList className="h-4 w-4" /> Assignments
              </Button>
            </Link>
            <Link href="/supervisor/assignments/new">
              <Button variant="gradient" size="sm">+ New Assignment</Button>
            </Link>
          </div>
        </div>

        {/* Cohort summary strip */}
        {totals && rows && rows.length > 0 && (
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Interns" value={String(rows.length)} icon={<GraduationCap className="h-4 w-4" />} />
            <Stat label="Avg attendance" value={`${totals.attendance.toFixed(1)} / 20`} accent="cyan" />
            <Stat label="Avg assignments" value={`${totals.assignments.toFixed(1)} / 70`} accent="emerald" />
            <Stat
              label="Avg presentation"
              value={`${totals.presentation.toFixed(1)} / 10`}
              hint={`${totals.withPresentation}/${rows.length} graded`}
              accent="violet"
            />
          </section>
        )}

        {info && (
          <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {info}
          </div>
        )}
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </div>
        )}

        <div className="bg-white border rounded-xl overflow-x-auto">
          <table className="w-full text-sm min-w-[920px]">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Roll #</th>
                <th className="text-left px-4 py-2 font-semibold">Name</th>
                <th className="text-left px-4 py-2 font-semibold">Track</th>
                <th className="text-left px-4 py-2 font-semibold">
                  Attendance
                  <span className="block text-[10px] font-normal text-slate-500">/ 20 — auto</span>
                </th>
                <th className="text-left px-4 py-2 font-semibold">
                  Assignments
                  <span className="block text-[10px] font-normal text-slate-500">/ 70 — from grading</span>
                </th>
                <th className="text-left px-4 py-2 font-semibold">
                  Presentation
                  <span className="block text-[10px] font-normal text-slate-500">/ 10 — enter here</span>
                </th>
                <th className="text-left px-4 py-2 font-semibold">
                  Total
                  <span className="block text-[10px] font-normal text-slate-500">/ 100</span>
                </th>
                <th className="text-right px-4 py-2 font-semibold"></th>
              </tr>
            </thead>
            <tbody>
              {!rows && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-slate-500">
                    Loading…
                  </td>
                </tr>
              )}
              {rows && rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No interns assigned to you yet.
                  </td>
                </tr>
              )}
              {rows?.map((r) => {
                const pres = r.evaluation.presentationScore;
                const attBd = r.evaluation.breakdown.attendance;
                const draft = drafts[r.intern.id]?.presentation ?? "";
                const dirty = String(pres ?? "") !== draft;
                return (
                  <tr key={r.supervisionId} className="border-t hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-mono text-xs">{r.intern.rollNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {r.intern.firstName} {r.intern.lastName}
                      </div>
                      <div className="text-xs text-slate-500">{r.intern.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.intern.programTrack}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.evaluation.attendanceScore.toFixed(2)}</div>
                      {attBd && (
                        <div className="text-[11px] text-slate-500">
                          {attBd.presentDays}/{attBd.totalDays} days
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.evaluation.assignmentsScore.toFixed(2)}</div>
                      <div className="text-[11px] text-slate-500">
                        raw: {r.evaluation.breakdown.assignments.earned}/{r.evaluation.breakdown.assignments.total}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.5}
                          value={draft}
                          placeholder="—"
                          onChange={(e) =>
                            setDraft(r.intern.id, { presentation: e.target.value })
                          }
                          className={`w-20 h-9 rounded-md border px-2 text-sm text-center ${
                            dirty
                              ? "border-amber-400 bg-amber-50"
                              : "border-slate-300 bg-white"
                          }`}
                        />
                        <span className="text-xs text-slate-400">/ 10</span>
                      </div>
                      {pres != null && !dirty && (
                        <div className="text-[11px] text-emerald-700 mt-1">saved</div>
                      )}
                      {dirty && (
                        <div className="text-[11px] text-amber-700 mt-1">unsaved</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0B1F4B] text-base">
                        {r.evaluation.totalMarks.toFixed(2)}
                      </div>
                      <span className="text-[10px] uppercase tracking-wider text-slate-500">
                        {r.evaluation.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex gap-2">
                        <Button
                          size="sm"
                          variant={dirty ? "gradient" : "outline"}
                          disabled={savingId === r.intern.id || !dirty || draft === ""}
                          onClick={() => savePresentation(r)}
                          className="gap-1"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingId === r.intern.id ? "Saving…" : "Save"}
                        </Button>
                        <Link href={`/supervisor/interns/${r.intern.id}`}>
                          <Button size="sm" variant="outline">
                            History
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="text-xs text-slate-500">
          Need to grade individual assignment submissions? Open the
          <Link href="/supervisor/assignments" className="text-blue-600 underline mx-1">
            Assignments
          </Link>
          page — grades there feed the Assignments column above automatically.
        </div>
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  hint,
  icon,
  accent = "blue",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  accent?: "blue" | "cyan" | "emerald" | "violet";
}) {
  const a: Record<string, string> = {
    blue: "from-blue-50 to-blue-100/40 text-blue-900",
    cyan: "from-cyan-50 to-cyan-100/40 text-cyan-900",
    emerald: "from-emerald-50 to-emerald-100/40 text-emerald-900",
    violet: "from-violet-50 to-violet-100/40 text-violet-900",
  };
  return (
    <div className={`rounded-xl border border-slate-200 bg-gradient-to-br ${a[accent]} px-4 py-3`}>
      <div className="text-[11px] uppercase tracking-wider opacity-70 flex items-center gap-1">
        {icon}
        {label}
      </div>
      <div className="text-xl font-extrabold mt-0.5">{value}</div>
      {hint && <div className="text-[10px] opacity-70">{hint}</div>}
    </div>
  );
}
