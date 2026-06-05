"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Calendar, ChevronDown, ChevronRight, FolderOpen, Check, X, Clock } from "lucide-react";

type Mark = "PRESENT" | "ABSENT" | "LEAVE";
type Status = "PENDING" | "MARKED" | "LOCKED";

type Cell = {
  internId: string;
  date: string;
  status: Status;
  mark: Mark | null;
  source: string | null;
  markedAt: string | null;
  note: string | null;
  supervisorCanEdit: boolean;
};

type InternBlock = {
  internId: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  programTrack: string;
  today: Cell | null;
  pending: Cell[];
};

type Board = {
  today: string;
  pendingWindowDays: number;
  interns: InternBlock[];
};

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDate(iso: string) {
  const d = new Date(iso + "T00:00:00Z");
  return `${DOW[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
}

function StatusPill({ status }: { status: Status }) {
  const map: Record<Status, string> = {
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    MARKED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    LOCKED: "bg-red-50 text-red-700 border-red-200",
  };
  return <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${map[status]}`}>{status}</span>;
}

function MarkButtons({
  value,
  disabled,
  onChange,
}: {
  value: Mark | null;
  disabled?: boolean;
  onChange: (m: Mark) => void;
}) {
  const opts: { v: Mark; label: string; cls: string }[] = [
    { v: "PRESENT", label: "Present", cls: "bg-emerald-600 hover:bg-emerald-700 text-white" },
    { v: "ABSENT", label: "Absent", cls: "bg-rose-600 hover:bg-rose-700 text-white" },
    { v: "LEAVE", label: "Leave", cls: "bg-amber-500 hover:bg-amber-600 text-white" },
  ];
  return (
    <div className="flex gap-1.5">
      {opts.map((o) => {
        const active = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.v)}
            className={`text-xs font-medium px-2.5 py-1 rounded-md border transition ${
              active ? o.cls : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Build the date → [interns waiting] map across the board so the supervisor
 * sees one folder per pending day (today + any back-fill days). Each folder
 * lists every assigned intern that still needs marking on that date.
 */
function buildDateFolders(board: Board): Array<{
  date: string;
  isToday: boolean;
  rows: Array<{ intern: InternBlock; cell: Cell }>;
}> {
  const byDate = new Map<string, Array<{ intern: InternBlock; cell: Cell }>>();
  for (const intern of board.interns) {
    if (intern.today) {
      const arr = byDate.get(intern.today.date) ?? [];
      arr.push({ intern, cell: intern.today });
      byDate.set(intern.today.date, arr);
    }
    for (const c of intern.pending) {
      const arr = byDate.get(c.date) ?? [];
      arr.push({ intern, cell: c });
      byDate.set(c.date, arr);
    }
  }
  return Array.from(byDate.entries())
    .sort((a, b) => (a[0] < b[0] ? 1 : -1)) // newest first
    .map(([date, rows]) => ({
      date,
      isToday: date === board.today,
      rows: rows.sort((a, b) =>
        a.intern.rollNumber.localeCompare(b.intern.rollNumber),
      ),
    }));
}

export default function SupervisorAttendancePage() {
  const router = useRouter();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  // Per-folder selection state: internId -> Mark.
  // Default is PRESENT ("checked"); supervisor unchecks for absentees.
  const [marks, setMarks] = useState<Record<string, Record<string, Mark>>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const b = await api<Board>("/attendance/board");
      setBoard(b);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed to load");
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const folders = useMemo(() => (board ? buildDateFolders(board) : []), [board]);
  const totalPending = useMemo(
    () => folders.reduce((s, f) => s + f.rows.length, 0),
    [folders],
  );

  // When a folder opens, default every intern in it to PRESENT (= ticked).
  const openFolderHandler = (date: string, rows: Array<{ intern: InternBlock; cell: Cell }>) => {
    if (openFolder === date) {
      setOpenFolder(null);
      return;
    }
    setOpenFolder(date);
    setMarks((prev) => {
      if (prev[date]) return prev; // keep existing edits if already opened
      const seed: Record<string, Mark> = {};
      for (const r of rows) seed[r.intern.internId] = "PRESENT";
      return { ...prev, [date]: seed };
    });
  };

  const setMarkFor = (date: string, internId: string, m: Mark) => {
    setMarks((prev) => ({
      ...prev,
      [date]: { ...(prev[date] ?? {}), [internId]: m },
    }));
  };

  const submitFolder = async (
    date: string,
    rows: Array<{ intern: InternBlock; cell: Cell }>,
  ) => {
    setSubmitting(date);
    setError(null);
    setInfo(null);
    try {
      const folderMarks = marks[date] ?? {};
      const editable = rows.filter((r) => r.cell.supervisorCanEdit);
      if (editable.length === 0) {
        setError("Nothing editable in this folder.");
        return;
      }
      const entries = editable.map((r) => ({
        internId: r.intern.internId,
        mark: folderMarks[r.intern.internId] ?? "PRESENT",
      }));
      await api("/attendance/mark/bulk", {
        method: "POST",
        body: JSON.stringify({ date, entries }),
      });
      const absent = entries.filter((e) => e.mark === "ABSENT").length;
      const leave = entries.filter((e) => e.mark === "LEAVE").length;
      const present = entries.length - absent - leave;
      setInfo(
        `Saved ${entries.length} record${entries.length === 1 ? "" : "s"} for ${formatDate(date)}: ${present} present, ${absent} absent, ${leave} leave.`,
      );
      setOpenFolder(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to save attendance");
    } finally {
      setSubmitting(null);
    }
  };

  if (!board) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-5xl mx-auto px-6 py-8 text-slate-500">Loading attendance…</div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
      <PortalHeader />
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B] flex items-center gap-2">
              <Calendar className="h-6 w-6 text-[#1E73E8]" />
              Attendance
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Today is <b>{formatDate(board.today)}</b>. Each card below is a date folder —
              open it to see all assigned interns and submit attendance in one go.
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Already-marked days are not shown. Pending window: last <b>{board.pendingWindowDays} days</b>.
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-xs text-slate-500">Pending records</div>
            <div className="text-3xl font-extrabold text-[#1E73E8]">{totalPending}</div>
          </div>
        </div>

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

        {folders.length === 0 && (
          <section className="bg-white border rounded-xl px-6 py-12 text-center text-slate-500">
            <FolderOpen className="h-10 w-10 mx-auto mb-3 text-slate-300" />
            No attendance to mark right now — you're all caught up.
          </section>
        )}

        <div className="space-y-3">
          {folders.map((f) => {
            const isOpen = openFolder === f.date;
            const folderMarks = marks[f.date] ?? {};
            const presentCount = f.rows.filter(
              (r) => (folderMarks[r.intern.internId] ?? "PRESENT") === "PRESENT",
            ).length;
            const absentCount = f.rows.filter(
              (r) => folderMarks[r.intern.internId] === "ABSENT",
            ).length;
            const leaveCount = f.rows.filter(
              (r) => folderMarks[r.intern.internId] === "LEAVE",
            ).length;
            return (
              <section
                key={f.date}
                className={`bg-white border rounded-xl overflow-hidden transition-shadow ${
                  isOpen ? "shadow-md ring-2 ring-blue-100" : "hover:shadow-sm"
                }`}
              >
                <button
                  type="button"
                  onClick={() => openFolderHandler(f.date, f.rows)}
                  className={`w-full px-5 py-4 flex items-center justify-between gap-3 text-left ${
                    f.isToday
                      ? "bg-gradient-to-r from-[#0B1F4B] via-[#1E3A8A] to-[#3B5BDB] text-white"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isOpen ? (
                      <ChevronDown className="h-5 w-5" />
                    ) : (
                      <ChevronRight className="h-5 w-5" />
                    )}
                    <FolderOpen className="h-5 w-5" />
                    <div>
                      <div className="font-semibold">
                        {formatDate(f.date)}
                        {f.isToday && (
                          <span className="ml-2 text-[10px] uppercase tracking-wider bg-white/20 rounded px-2 py-0.5">
                            Today
                          </span>
                        )}
                      </div>
                      <div className={`text-xs ${f.isToday ? "text-blue-100" : "text-slate-500"}`}>
                        {f.rows.length} intern{f.rows.length === 1 ? "" : "s"} pending
                      </div>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-2 py-0.5 ${f.isToday ? "bg-emerald-400/30" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}
                    >
                      {presentCount} present
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 ${f.isToday ? "bg-rose-400/30" : "bg-rose-50 text-rose-700 border border-rose-200"}`}
                    >
                      {absentCount} absent
                    </span>
                    {leaveCount > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 ${f.isToday ? "bg-amber-400/30" : "bg-amber-50 text-amber-700 border border-amber-200"}`}
                      >
                        {leaveCount} leave
                      </span>
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="divide-y">
                    <div className="px-5 py-2 bg-blue-50/50 text-xs text-blue-900 flex items-center justify-between">
                      <span>
                        Tick = <b>Present</b> (default). Untick to mark <b>Absent</b>. Use the
                        <span className="px-1"><Clock className="inline h-3 w-3" /></span>
                        button for <b>Leave</b>.
                      </span>
                    </div>
                    <ul className="divide-y">
                      {f.rows.map(({ intern, cell }) => {
                        const current = folderMarks[intern.internId] ?? "PRESENT";
                        const editable = cell.supervisorCanEdit;
                        return (
                          <li
                            key={intern.internId}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={current === "PRESENT"}
                                disabled={!editable}
                                onChange={(e) =>
                                  setMarkFor(
                                    f.date,
                                    intern.internId,
                                    e.target.checked ? "PRESENT" : "ABSENT",
                                  )
                                }
                                className="h-5 w-5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate">
                                  {intern.firstName} {intern.lastName}
                                  <span className="ml-2 text-xs text-slate-500 font-mono">
                                    {intern.rollNumber}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500 truncate">
                                  {intern.programTrack}
                                </div>
                              </div>
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[11px] font-semibold rounded-full px-2 py-0.5 border ${
                                  current === "PRESENT"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : current === "ABSENT"
                                      ? "bg-rose-50 text-rose-700 border-rose-200"
                                      : "bg-amber-50 text-amber-700 border-amber-200"
                                }`}
                              >
                                {current === "PRESENT" && (
                                  <span className="inline-flex items-center gap-1">
                                    <Check className="h-3 w-3" /> Present
                                  </span>
                                )}
                                {current === "ABSENT" && (
                                  <span className="inline-flex items-center gap-1">
                                    <X className="h-3 w-3" /> Absent
                                  </span>
                                )}
                                {current === "LEAVE" && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3" /> Leave
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={!editable}
                                onClick={() =>
                                  setMarkFor(
                                    f.date,
                                    intern.internId,
                                    current === "LEAVE" ? "PRESENT" : "LEAVE",
                                  )
                                }
                                className={`text-xs px-2 py-1 rounded border transition ${
                                  current === "LEAVE"
                                    ? "bg-amber-500 text-white border-amber-500"
                                    : "bg-white text-amber-700 border-amber-300 hover:bg-amber-50"
                                } ${!editable ? "opacity-50 cursor-not-allowed" : ""}`}
                                title="Toggle Leave"
                              >
                                <Clock className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="px-5 py-3 bg-slate-50 flex items-center justify-between gap-3">
                      <div className="text-xs text-slate-600">
                        Submitting will save attendance for all <b>{f.rows.length}</b> intern{f.rows.length === 1 ? "" : "s"} above.
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOpenFolder(null)}
                          disabled={submitting === f.date}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="gradient"
                          size="sm"
                          onClick={() => submitFolder(f.date, f.rows)}
                          disabled={submitting === f.date}
                        >
                          {submitting === f.date ? "Saving…" : `Submit attendance (${f.rows.length})`}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <div className="text-xs text-slate-500">
          Need to fix an already-marked day or one older than {board.pendingWindowDays} days?
          Contact the CEO or Automation team — only they can override locked or marked attendance.
        </div>
      </div>
    </main>
  );
}
