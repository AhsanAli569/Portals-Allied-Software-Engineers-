"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type Row = {
  id: string;
  type: string;
  position: string;
  status: string;
  createdAt: string;
  applicant: { id: string; name: string; email: string; mobile: string };
};

const STATUSES = ["", "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW_SCHEDULED", "REJECTED", "HIRED"];

export default function ApplicantsListPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (status) qs.set("status", status);
      const res = await api<{ data: Row[] }>(`/admin/applicants?${qs.toString()}`);
      setRows(res.data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Applicants</h1>
            <p className="text-sm text-slate-500">Career portal application pipeline</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s || "All statuses"}</option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">
            {error}
          </div>
        )}

        <div className="bg-white border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Applicant</th>
                <th className="text-left px-4 py-2 font-semibold">Position</th>
                <th className="text-left px-4 py-2 font-semibold">Type</th>
                <th className="text-left px-4 py-2 font-semibold">Status</th>
                <th className="text-left px-4 py-2 font-semibold">Applied</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {!rows && (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>Loading…</td></tr>
              )}
              {rows && rows.length === 0 && (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>No applications.</td></tr>
              )}
              {rows?.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{r.applicant.name}</div>
                    <div className="text-xs text-slate-500">{r.applicant.email}</div>
                  </td>
                  <td className="px-4 py-3">{r.position}</td>
                  <td className="px-4 py-3">{r.type}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3">{new Date(r.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/applicants/${r.id}`}>
                      <Button size="sm" variant="outline">View</Button>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    SUBMITTED: "bg-blue-50 text-blue-700 border-blue-200",
    UNDER_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
    SHORTLISTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    INTERVIEW_SCHEDULED: "bg-violet-50 text-violet-700 border-violet-200",
    REJECTED: "bg-red-50 text-red-700 border-red-200",
    HIRED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  return (
    <span className={`text-[11px] border rounded-full px-2 py-0.5 ${cls[status] ?? "bg-slate-50 text-slate-700 border-slate-200"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
