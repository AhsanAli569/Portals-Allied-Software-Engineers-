"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";

type Overview = {
  usersByRole: Record<string, number>;
  openApplicants: number;
  activeInterns: number;
  certificatesIssued: number;
  tasksOpen: number;
  activeSupervisions: number;
};
type Throughput = { label: string; applicants: number; internsOnboarded: number; certificatesIssued: number }[];
type Heatmap = Record<string, Record<string, number>>;
type Distribution = { labels: string[]; counts: number[]; sample: number };
type CertVolume = Record<string, { ISSUED: number; REVOKED: number }>;
type TaskThroughput = Record<string, number>;

export default function AnalyticsPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ role: string; email: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [ov, setOv] = useState<Overview | null>(null);
  const [tp, setTp] = useState<Throughput | null>(null);
  const [hm, setHm] = useState<Heatmap | null>(null);
  const [dist, setDist] = useState<Distribution | null>(null);
  const [cv, setCv] = useState<CertVolume | null>(null);
  const [tt, setTt] = useState<TaskThroughput | null>(null);

  useEffect(() => {
    api<typeof me>("/auth/me")
      .then(async (u) => {
        setMe(u);
        const [a, b, c, d, e, f] = await Promise.all([
          api<Overview>("/analytics/overview"),
          api<Throughput>("/analytics/cohort-throughput"),
          api<Heatmap>("/analytics/attendance-heatmap"),
          api<Distribution>("/analytics/evaluation-distribution"),
          api<CertVolume>("/analytics/certificate-volume"),
          api<TaskThroughput>("/analytics/task-throughput"),
        ]);
        setOv(a); setTp(b); setHm(c); setDist(d); setCv(e); setTt(f);
      })
      .catch((e) => {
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

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!me) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Analytics</h1>
          <p className="text-sm text-slate-500">Org-wide rollups across the platform.</p>
        </div>

        {/* Overview KPIs */}
        {ov && (
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <KPI label="Active interns" value={ov.activeInterns} />
            <KPI label="Active supervisions" value={ov.activeSupervisions} />
            <KPI label="Open applicants" value={ov.openApplicants} />
            <KPI label="Open tasks" value={ov.tasksOpen} />
            <KPI label="Certificates issued" value={ov.certificatesIssued} />
            <KPI label="Total users" value={Object.values(ov.usersByRole).reduce((a, b) => a + b, 0)} />
          </section>
        )}

        {/* Users by role */}
        {ov && (
          <section className="bg-white border rounded-xl p-5">
            <div className="font-semibold text-slate-800 mb-3">Users by role</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ov.usersByRole).map(([role, count]) => (
                <div key={role} className="border rounded-full px-3 py-1 text-xs text-slate-700 bg-slate-50">
                  <span className="font-semibold">{role}</span> · {count}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Cohort throughput */}
        {tp && (
          <section className="bg-white border rounded-xl p-5">
            <div className="font-semibold text-slate-800 mb-4">Cohort throughput · last 12 months</div>
            <BarChartDouble data={tp} />
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Attendance heatmap */}
          {hm && (
            <section className="bg-white border rounded-xl p-5">
              <div className="font-semibold text-slate-800 mb-3">Attendance · last 30 days</div>
              <Heatmap data={hm} />
            </section>
          )}

          {/* Evaluation distribution */}
          {dist && (
            <section className="bg-white border rounded-xl p-5">
              <div className="font-semibold text-slate-800 mb-3">
                Evaluation distribution
                <span className="text-xs text-slate-500 font-normal"> · n = {dist.sample}</span>
              </div>
              <BarChartSingle labels={dist.labels} counts={dist.counts} />
            </section>
          )}

          {/* Certificate volume */}
          {cv && (
            <section className="bg-white border rounded-xl p-5">
              <div className="font-semibold text-slate-800 mb-3">Certificate volume</div>
              <table className="w-full text-sm">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="text-left px-3 py-2">Type</th>
                    <th className="text-right px-3 py-2">Issued</th>
                    <th className="text-right px-3 py-2">Revoked</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(cv).map(([type, counts]) => (
                    <tr key={type} className="border-t">
                      <td className="px-3 py-2 font-mono">{type}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">{counts.ISSUED}</td>
                      <td className="px-3 py-2 text-right text-rose-700">{counts.REVOKED}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Task throughput */}
          {tt && (
            <section className="bg-white border rounded-xl p-5">
              <div className="font-semibold text-slate-800 mb-3">Tasks by status</div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(tt).map(([status, count]) => (
                  <div key={status} className="border rounded-lg px-3 py-2 text-sm">
                    <div className="text-[10px] uppercase font-semibold text-slate-500">{status}</div>
                    <div className="text-xl font-bold text-slate-900">{count}</div>
                  </div>
                ))}
                {Object.keys(tt).length === 0 && <div className="text-sm text-slate-500">No tasks yet.</div>}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

function KPI({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white border rounded-xl p-4">
      <div className="text-[11px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-2xl font-bold text-[#0B1F4B] mt-1">{value}</div>
    </div>
  );
}

function BarChartDouble({ data }: { data: { label: string; applicants: number; internsOnboarded: number; certificatesIssued: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.applicants, d.internsOnboarded, d.certificatesIssued]));
  return (
    <div>
      <div className="flex items-end gap-2 h-40">
        {data.map((d) => (
          <div key={d.label} className="flex-1 flex items-end gap-0.5 h-full">
            <div className="flex-1 bg-blue-500/80 rounded-t" style={{ height: `${(d.applicants / max) * 100}%` }} title={`Applicants ${d.applicants}`} />
            <div className="flex-1 bg-indigo-600/90 rounded-t" style={{ height: `${(d.internsOnboarded / max) * 100}%` }} title={`Interns ${d.internsOnboarded}`} />
            <div className="flex-1 bg-emerald-500/90 rounded-t" style={{ height: `${(d.certificatesIssued / max) * 100}%` }} title={`Certs ${d.certificatesIssued}`} />
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-2 text-[10px] text-slate-500">
        {data.map((d) => (
          <div key={d.label} className="flex-1 text-center">{d.label}</div>
        ))}
      </div>
      <div className="flex gap-3 mt-2 text-[11px]">
        <Legend color="bg-blue-500/80" label="Applicants" />
        <Legend color="bg-indigo-600/90" label="Interns onboarded" />
        <Legend color="bg-emerald-500/90" label="Certificates" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-slate-600">
      <span className={`inline-block w-3 h-3 rounded ${color}`} /> {label}
    </span>
  );
}

function BarChartSingle({ labels, counts }: { labels: string[]; counts: number[] }) {
  const max = Math.max(1, ...counts);
  return (
    <div className="space-y-2">
      {labels.map((lab, i) => (
        <div key={lab} className="flex items-center gap-2 text-xs">
          <div className="w-16 text-slate-600 font-mono">{lab}</div>
          <div className="flex-1 bg-slate-100 rounded h-5 overflow-hidden">
            <div
              className="bg-gradient-to-r from-[#3B5BDB] to-[#6366F1] h-full"
              style={{ width: `${((counts[i] ?? 0) / max) * 100}%` }}
            />
          </div>
          <div className="w-8 text-right font-semibold">{counts[i]}</div>
        </div>
      ))}
    </div>
  );
}

function Heatmap({ data }: { data: Record<string, Record<string, number>> }) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const marks = ["PRESENT", "ABSENT", "LATE", "LEAVE"];
  const max = Math.max(1, ...days.flatMap((d) => marks.map((m) => data[d]?.[m] ?? 0)));
  const colorFor = (mark: string, ratio: number) => {
    const intensity = Math.min(1, ratio);
    if (mark === "PRESENT") return `rgba(16, 185, 129, ${0.15 + intensity * 0.65})`;
    if (mark === "ABSENT") return `rgba(244, 63, 94, ${0.15 + intensity * 0.65})`;
    if (mark === "LATE") return `rgba(245, 158, 11, ${0.15 + intensity * 0.65})`;
    return `rgba(100, 116, 139, ${0.15 + intensity * 0.65})`;
  };
  return (
    <table className="w-full text-xs">
      <thead>
        <tr>
          <th></th>
          {marks.map((m) => (
            <th key={m} className="text-left text-slate-500 font-medium px-2">{m}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {days.map((d) => (
          <tr key={d}>
            <td className="text-slate-600 font-medium pr-2">{d}</td>
            {marks.map((m) => {
              const v = data[d]?.[m] ?? 0;
              return (
                <td key={m} className="p-1">
                  <div
                    className="rounded h-8 flex items-center justify-center font-semibold text-slate-900"
                    style={{ background: colorFor(m, v / max) }}
                  >
                    {v}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
