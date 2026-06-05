"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";

type Sup = { id: string; employeeId: string; firstName: string; lastName: string; email: string; role: string; activeInterns: number };
type Intern = { id: string; rollNumber: string; firstName: string; lastName: string; email: string; programTrack: string };
type Active = {
  id: string;
  startedAt: string;
  supervisor: { id: string; firstName: string; lastName: string; user: { email: string }; employeeId: string };
  intern: { id: string; firstName: string; lastName: string; rollNumber: string; user: { email: string } };
};

export default function SupervisionsAdminPage() {
  const router = useRouter();
  const [sups, setSups] = useState<Sup[]>([]);
  const [interns, setInterns] = useState<Intern[]>([]);
  const [active, setActive] = useState<Active[]>([]);
  const [supervisorId, setSupervisorId] = useState("");
  const [internId, setInternId] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError(null);
    try {
      const [s, i, a] = await Promise.all([
        api<Sup[]>("/supervisions/_supervisors/all"),
        api<Intern[]>("/supervisions/_interns/all"),
        api<Active[]>("/supervisions"),
      ]);
      setSups(s);
      setInterns(i);
      setActive(a);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const assign = async () => {
    setInfo(null); setError(null); setBusy(true);
    try {
      await api("/supervisions", { method: "POST", body: JSON.stringify({ supervisorId, internId }) });
      setInfo("Assigned.");
      setInternId("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    if (!confirm("Revoke this supervision?")) return;
    setInfo(null); setError(null);
    try {
      await api(`/supervisions/${id}`, { method: "DELETE" });
      setInfo("Revoked.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    }
  };

  const internsWithoutSupervisor = interns.filter((i) => !active.some((a) => a.intern.id === i.id));

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Supervisor Assignments</h1>
          <p className="text-sm text-slate-500">Each supervisor may have up to 50 active interns.</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <section className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">Assign new</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Supervisor">
              <select
                value={supervisorId}
                onChange={(e) => setSupervisorId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select…</option>
                {sups.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.activeInterns >= 50}>
                    {s.firstName} {s.lastName} · {s.employeeId} · {s.activeInterns}/50
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Intern (unassigned only)">
              <select
                value={internId}
                onChange={(e) => setInternId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select…</option>
                {internsWithoutSupervisor.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.firstName} {i.lastName} · {i.rollNumber} · {i.programTrack}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Button variant="gradient" disabled={!supervisorId || !internId || busy} onClick={assign}>
            {busy ? "Assigning..." : "Assign"}
          </Button>
        </section>

        <section className="bg-white border rounded-xl overflow-hidden">
          <div className="px-5 py-3 font-semibold text-slate-800 border-b">Active assignments ({active.length})</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Supervisor</th>
                <th className="text-left px-4 py-2 font-semibold">Intern</th>
                <th className="text-left px-4 py-2 font-semibold">Since</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {active.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-slate-500">No active assignments.</td></tr>}
              {active.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.supervisor.firstName} {r.supervisor.lastName}</div>
                    <div className="text-xs text-slate-500 font-mono">{r.supervisor.employeeId}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.intern.firstName} {r.intern.lastName}</div>
                    <div className="text-xs text-slate-500 font-mono">{r.intern.rollNumber}</div>
                  </td>
                  <td className="px-4 py-3">{new Date(r.startedAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="destructive" onClick={() => revoke(r.id)}>Revoke</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}
