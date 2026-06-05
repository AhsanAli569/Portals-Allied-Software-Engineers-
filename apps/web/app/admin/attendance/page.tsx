"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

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
};

type Intern = {
  id: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  startDate: string;
  endDate: string | null;
};

type LockedRow = {
  internId: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  dates: string[];
};

function StatusPill({ status }: { status: Status }) {
  const map: Record<Status, string> = {
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    MARKED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    LOCKED: "bg-red-50 text-red-700 border-red-200",
  };
  return <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${map[status]}`}>{status}</span>;
}

export default function AdminAttendancePage() {
  const router = useRouter();
  const [interns, setInterns] = useState<Intern[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [history, setHistory] = useState<Cell[]>([]);
  const [locked, setLocked] = useState<LockedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // override form
  const [date, setDate] = useState<string>("");
  const [mark, setMark] = useState<Mark>("PRESENT");
  const [note, setNote] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadInterns = async () => {
    try {
      const list = await api<any[]>("/supervisions/_interns/all");
      setInterns(list.map((i) => ({
        id: i.id,
        rollNumber: i.rollNumber,
        firstName: i.firstName,
        lastName: i.lastName,
        startDate: i.startDate ?? "",
        endDate: i.endDate ?? null,
      })));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
    }
  };

  const loadLocked = async () => {
    try {
      setLocked(await api<LockedRow[]>("/attendance/locked"));
    } catch (e) {
      // ignore — endpoint requires attendance:modify
    }
  };

  const loadHistory = async (internId: string) => {
    setHistory([]);
    if (!internId) return;
    try {
      const r = await api<{ cells: Cell[] }>(`/attendance/intern/${internId}`);
      setHistory(r.cells);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    }
  };

  useEffect(() => { loadInterns(); loadLocked(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { if (selected) loadHistory(selected); }, [selected]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await api("/attendance/override", {
        method: "POST",
        body: JSON.stringify({ internId: selected, date, mark, note }),
      });
      setInfo(`Override saved for ${date} (${mark}).`);
      setNote("");
      await Promise.all([loadHistory(selected), loadLocked()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Override failed");
    } finally {
      setBusy(false);
    }
  };

  const fillFromLocked = (internId: string, d: string) => {
    setSelected(internId);
    setDate(d);
    setMark("PRESENT");
    setNote("Override: backdated entry past 7-day window");
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Attendance Override</h1>
          <p className="text-sm text-slate-500">CEO &amp; Automation only — modify or fill any attendance record, including locked or already-marked days.</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <section className="bg-white border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b font-semibold text-slate-800 flex items-center justify-between">
            <span>Locked queue (&gt; 7 days unmarked)</span>
            <span className="text-xs text-slate-500">{locked.reduce((s, r) => s + r.dates.length, 0)} days · {locked.length} interns</span>
          </div>
          {locked.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">No locked working days.</div>
          ) : (
            <ul className="divide-y">
              {locked.map((r) => (
                <li key={r.internId} className="px-5 py-3">
                  <div className="font-medium text-slate-900">
                    {r.firstName} {r.lastName}{" "}
                    <span className="text-xs text-slate-500 font-mono ml-1">{r.rollNumber}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.dates.map((d) => (
                      <button
                        key={d}
                        onClick={() => fillFromLocked(r.internId, d)}
                        className="text-xs border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 rounded-md px-2 py-1 font-mono"
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">Override form</div>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <Field label="Intern">
              <select
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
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
            <Field label="Date">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field label="Mark">
              <select
                value={mark}
                onChange={(e) => setMark(e.target.value as Mark)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PRESENT">Present</option>
                <option value="ABSENT">Absent</option>
                <option value="LEAVE">Leave</option>
              </select>
            </Field>
            <Field label="Reason / note (required)">
              <Input value={note} onChange={(e) => setNote(e.target.value)} minLength={3} required />
            </Field>
            <div className="md:col-span-4">
              <Button type="submit" variant="gradient" disabled={busy}>
                {busy ? "Saving…" : "Save override"}
              </Button>
            </div>
          </form>
        </section>

        {selected && (
          <section className="bg-white border rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b font-semibold text-slate-800">Full history ({history.length})</div>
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
                {history.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-6 text-slate-500">No records.</td></tr>
                )}
                {history.map((c) => (
                  <tr key={c.date} className="border-t">
                    <td className="px-4 py-2 font-mono">{c.date}</td>
                    <td className="px-4 py-2"><StatusPill status={c.status} /></td>
                    <td className="px-4 py-2">{c.mark ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.source ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.markedAt ? new Date(c.markedAt).toLocaleString() : "—"}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{c.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  );
}
