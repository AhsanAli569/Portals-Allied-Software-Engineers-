"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Calculator, Plus, RefreshCw, ClipboardList } from "lucide-react";

type Cell = {
  assignmentId: string;
  submissionId: string | null;
  marks: number | null;
  status: string;
  maxMarks: number;
  feedback: string | null;
  gradedAt: string | null;
};

type AssignmentCol = {
  id: string;
  title: string;
  maxMarks: number;
  status: string;
  publishedAt: string | null;
  dueAt: string;
};

type Row = {
  supervisionId: string;
  intern: {
    id: string;
    rollNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    programTrack: string;
  };
  attendanceScore: number;
  assignmentsScore: number;
  presentationScore: number | null;
  totalMarks: number;
  status: string;
  attendanceBreakdown?: { presentDays: number; totalDays: number };
  cells: Cell[];
};

type Matrix = { assignments: AssignmentCol[]; interns: Row[] };

type CellKey = `${string}|${string}`; // `${internId}|${assignmentId}`

const cellKey = (internId: string, assignmentId: string): CellKey =>
  `${internId}|${assignmentId}` as CellKey;

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function SupervisorEvaluationsPage() {
  const router = useRouter();
  const [data, setData] = useState<Matrix | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // cell key -> raw input
  const [presDrafts, setPresDrafts] = useState<Record<string, string>>({}); // internId -> raw
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const m = await api<Matrix>("/supervisions/mine/matrix");
      setData(m);
      // Seed drafts from server values so inputs aren't empty after save.
      const cellSeed: Record<string, string> = {};
      const presSeed: Record<string, string> = {};
      for (const r of m.interns) {
        for (const c of r.cells) {
          cellSeed[cellKey(r.intern.id, c.assignmentId)] = c.marks == null ? "" : String(c.marks);
        }
        presSeed[r.intern.id] =
          r.presentationScore == null ? "" : String(r.presentationScore);
      }
      setDrafts(cellSeed);
      setPresDrafts(presSeed);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed to load matrix");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompute the locally-derived totals for one row so the grid updates in
  // < 1 ms after a save instead of waiting for a full /matrix re-fetch.
  const recomputeRow = (row: Row, assignments: AssignmentCol[]): Row => {
    let earned = 0;
    let total = 0;
    for (const c of row.cells) {
      if (c.marks != null) {
        earned += c.marks;
        total += c.maxMarks;
      } else {
        // Unfilled task still counts toward the denominator if it has been
        // graded by anyone (we only have GRADED submissions in the cells).
      }
    }
    // Use full /70 weight: the denominator is the sum of maxMarks across all
    // assignments (so 7 × 10 = 70). Mirrors EvaluationService server-side.
    const fullDenom = assignments.reduce((s, a) => s + a.maxMarks, 0);
    const assignmentsScore = fullDenom > 0 ? (earned / fullDenom) * 70 : 0;
    const presentationScore = row.presentationScore ?? 0;
    const totalMarks = row.attendanceScore + assignmentsScore + presentationScore;
    return {
      ...row,
      assignmentsScore: round2(assignmentsScore),
      totalMarks: round2(totalMarks),
    };
  };

  const saveCell = async (internId: string, col: AssignmentCol) => {
    const key = cellKey(internId, col.id);
    const raw = drafts[key] ?? "";
    if (raw === "") return;
    const marks = Number(raw);
    if (!Number.isFinite(marks) || marks < 0 || marks > col.maxMarks) {
      setError(`Marks must be between 0 and ${col.maxMarks} for "${col.title}".`);
      return;
    }
    setSavingKey(key);
    setError(null);
    setInfo(null);
    // Optimistic local update — instant feedback, server reconciles.
    setData((prev) => {
      if (!prev) return prev;
      const interns = prev.interns.map((r) => {
        if (r.intern.id !== internId) return r;
        const cells = r.cells.map((c) =>
          c.assignmentId === col.id ? { ...c, marks, status: "GRADED" } : c,
        );
        return recomputeRow({ ...r, cells }, prev.assignments);
      });
      return { ...prev, interns };
    });
    try {
      await api(`/assignments/${col.id}/interns/${internId}/grade`, {
        method: "POST",
        body: JSON.stringify({ marks }),
      });
      setInfo(`Saved ${marks}/${col.maxMarks} for ${col.title}.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to save");
      // Roll back by re-loading authoritative state.
      void load();
    } finally {
      setSavingKey(null);
    }
  };

  const savePresentation = async (internId: string) => {
    const raw = presDrafts[internId] ?? "";
    if (raw === "") return;
    const score = Number(raw);
    if (!Number.isFinite(score) || score < 0 || score > 10) {
      setError("Presentation score must be between 0 and 10.");
      return;
    }
    const key = `pres|${internId}`;
    setSavingKey(key);
    setError(null);
    setInfo(null);
    setData((prev) => {
      if (!prev) return prev;
      const interns = prev.interns.map((r) =>
        r.intern.id === internId
          ? recomputeRow({ ...r, presentationScore: score }, prev.assignments)
          : r,
      );
      return { ...prev, interns };
    });
    try {
      await api("/presentations", {
        method: "POST",
        body: JSON.stringify({ internId, score }),
      });
      setInfo(`Saved presentation ${score}/10.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to save presentation");
      void load();
    } finally {
      setSavingKey(null);
    }
  };

  const totals = useMemo(() => {
    if (!data || data.interns.length === 0) return null;
    const n = data.interns.length;
    const avg = (k: (r: Row) => number) =>
      data.interns.reduce((s, r) => s + (Number.isFinite(k(r)) ? k(r) : 0), 0) / n;
    return {
      attendance: avg((r) => r.attendanceScore),
      assignments: avg((r) => r.assignmentsScore),
      presentation: avg((r) => r.presentationScore ?? 0),
      total: avg((r) => r.totalMarks),
    };
  }, [data]);

  if (!data) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-5xl mx-auto px-6 py-8 text-slate-500">
          {error ? (
            <span className="text-red-600">{error}</span>
          ) : (
            "Loading evaluation matrix…"
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
      <PortalHeader />
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B] flex items-center gap-2">
              <Calculator className="h-6 w-6 text-[#1E73E8]" />
              Evaluation Matrix
            </h1>
            <p className="text-sm text-slate-500 mt-1 max-w-3xl">
              Spreadsheet view of every intern assigned to you. Each task you've created
              becomes a column — type marks into a cell and press <b>Save</b>. Attendance
              auto-calculates from the daily attendance form; presentation is editable
              per row. Total = (Attendance / 20) + (Assignments / 70) + (Presentation / 10).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void load()} className="gap-1">
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link href="/supervisor/assignments/new">
              <Button variant="gradient" size="sm" className="gap-1">
                <Plus className="h-4 w-4" /> New Task
              </Button>
            </Link>
            <Link href="/supervisor/interns">
              <Button variant="outline" size="sm" className="gap-1">
                <ClipboardList className="h-4 w-4" /> Roster view
              </Button>
            </Link>
          </div>
        </div>

        {totals && (
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Interns" value={String(data.interns.length)} />
            <Stat label="Tasks" value={String(data.assignments.length)} accent="emerald" />
            <Stat
              label="Avg attendance"
              value={`${totals.attendance.toFixed(1)} / 20`}
              accent="cyan"
            />
            <Stat
              label="Avg total"
              value={`${totals.total.toFixed(1)} / 100`}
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

        {data.assignments.length === 0 ? (
          <section className="bg-white border rounded-xl px-6 py-10 text-center">
            <ClipboardList className="h-10 w-10 mx-auto mb-3 text-slate-300" />
            <div className="text-slate-700 font-medium">No tasks yet</div>
            <div className="text-sm text-slate-500 mt-1">
              Create at least one assignment to start filling in marks. Each new task
              you publish appears here as a column.
            </div>
            <Link href="/supervisor/assignments/new" className="inline-block mt-4">
              <Button variant="gradient" size="sm" className="gap-1">
                <Plus className="h-4 w-4" /> Create first task
              </Button>
            </Link>
          </section>
        ) : data.interns.length === 0 ? (
          <section className="bg-white border rounded-xl px-6 py-10 text-center text-slate-500">
            No interns assigned to you yet.
          </section>
        ) : (
          <section className="bg-white border rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th
                      className="sticky left-0 z-20 bg-slate-50 text-left px-3 py-2 font-semibold border-b border-r whitespace-nowrap"
                      style={{ minWidth: 200 }}
                    >
                      Name
                    </th>
                    <th className="text-left px-3 py-2 font-semibold border-b whitespace-nowrap">
                      ID
                    </th>
                    <th className="text-left px-3 py-2 font-semibold border-b whitespace-nowrap">
                      Department
                    </th>
                    {data.assignments.map((a) => (
                      <th
                        key={a.id}
                        className="text-center px-2 py-2 font-semibold border-b border-l whitespace-nowrap"
                        title={a.title}
                      >
                        <div className="max-w-[140px] truncate mx-auto">{a.title}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          / {a.maxMarks}
                        </div>
                      </th>
                    ))}
                    <th className="text-center px-2 py-2 font-semibold border-b border-l whitespace-nowrap bg-cyan-50">
                      Attendance
                      <div className="text-[10px] font-normal text-slate-500">
                        / 20 · auto
                      </div>
                    </th>
                    <th className="text-center px-2 py-2 font-semibold border-b border-l whitespace-nowrap bg-violet-50">
                      Presentation
                      <div className="text-[10px] font-normal text-slate-500">/ 10</div>
                    </th>
                    <th className="text-center px-2 py-2 font-semibold border-b border-l whitespace-nowrap bg-blue-50">
                      Total
                      <div className="text-[10px] font-normal text-slate-500">/ 100</div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.interns.map((r) => {
                    const presKey = `pres|${r.intern.id}`;
                    const presRaw = presDrafts[r.intern.id] ?? "";
                    const presDirty =
                      String(r.presentationScore ?? "") !== presRaw && presRaw !== "";
                    return (
                      <tr key={r.intern.id} className="border-b last:border-b-0 hover:bg-slate-50/50">
                        <td
                          className="sticky left-0 z-10 bg-white px-3 py-2 border-r whitespace-nowrap"
                          style={{ minWidth: 200 }}
                        >
                          <div className="font-medium text-slate-900">
                            {r.intern.firstName} {r.intern.lastName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            {r.intern.email}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{r.intern.rollNumber}</td>
                        <td className="px-3 py-2 text-xs">{r.intern.programTrack}</td>
                        {data.assignments.map((a) => {
                          const cell = r.cells.find((c) => c.assignmentId === a.id);
                          const k = cellKey(r.intern.id, a.id);
                          const raw = drafts[k] ?? "";
                          const dirty =
                            String(cell?.marks ?? "") !== raw && raw !== "";
                          return (
                            <td
                              key={a.id}
                              className="border-l px-1.5 py-1.5 align-middle text-center"
                            >
                              <div className="flex items-center justify-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={a.maxMarks}
                                  step={0.5}
                                  value={raw}
                                  placeholder="—"
                                  onChange={(e) =>
                                    setDrafts((p) => ({ ...p, [k]: e.target.value }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") void saveCell(r.intern.id, a);
                                  }}
                                  className={`w-16 h-8 rounded border px-1.5 text-sm text-center ${
                                    dirty
                                      ? "border-amber-400 bg-amber-50"
                                      : cell?.marks != null
                                        ? "border-emerald-300 bg-emerald-50/40"
                                        : "border-slate-300 bg-white"
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => void saveCell(r.intern.id, a)}
                                  disabled={!dirty || savingKey === k || raw === ""}
                                  className="text-[11px] px-1.5 h-8 rounded border bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                                  title="Save (Enter)"
                                >
                                  {savingKey === k ? "…" : "✓"}
                                </button>
                              </div>
                            </td>
                          );
                        })}
                        <td className="border-l px-2 py-2 text-center bg-cyan-50/40">
                          <div className="font-semibold">{r.attendanceScore.toFixed(2)}</div>
                          {r.attendanceBreakdown && (
                            <div className="text-[10px] text-slate-500">
                              {r.attendanceBreakdown.presentDays}/
                              {r.attendanceBreakdown.totalDays}d
                            </div>
                          )}
                        </td>
                        <td className="border-l px-1.5 py-1.5 text-center bg-violet-50/40">
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={10}
                              step={0.5}
                              value={presRaw}
                              placeholder="—"
                              onChange={(e) =>
                                setPresDrafts((p) => ({
                                  ...p,
                                  [r.intern.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") void savePresentation(r.intern.id);
                              }}
                              className={`w-14 h-8 rounded border px-1.5 text-sm text-center ${
                                presDirty
                                  ? "border-amber-400 bg-amber-50"
                                  : r.presentationScore != null
                                    ? "border-emerald-300 bg-emerald-50/40"
                                    : "border-slate-300 bg-white"
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => void savePresentation(r.intern.id)}
                              disabled={
                                !presDirty || savingKey === presKey || presRaw === ""
                              }
                              className="text-[11px] px-1.5 h-8 rounded border bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-30"
                              title="Save (Enter)"
                            >
                              {savingKey === presKey ? "…" : "✓"}
                            </button>
                          </div>
                        </td>
                        <td className="border-l px-2 py-2 text-center bg-blue-50/60">
                          <div className="font-extrabold text-[#0B1F4B]">
                            {r.totalMarks.toFixed(2)}
                          </div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">
                            {r.status}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="text-xs text-slate-500">
          Tip: enter marks in any cell, press <kbd className="border rounded px-1">Enter</kbd> or
          click <b>✓</b> to save. Empty cells stay un-graded. Marks already saved show a
          green tint; unsaved edits show amber.
        </div>
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  accent = "blue",
}: {
  label: string;
  value: string;
  accent?: "blue" | "cyan" | "emerald" | "violet";
}) {
  const a: Record<string, string> = {
    blue: "from-blue-50 to-blue-100/40 text-blue-900",
    cyan: "from-cyan-50 to-cyan-100/40 text-cyan-900",
    emerald: "from-emerald-50 to-emerald-100/40 text-emerald-900",
    violet: "from-violet-50 to-violet-100/40 text-violet-900",
  };
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-gradient-to-br ${a[accent]} px-4 py-3`}
    >
      <div className="text-[11px] uppercase tracking-wider opacity-70">{label}</div>
      <div className="text-xl font-extrabold mt-0.5">{value}</div>
    </div>
  );
}
