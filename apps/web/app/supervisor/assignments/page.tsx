"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type Row = {
  id: string;
  title: string;
  status: string;
  dueAt: string;
  maxMarks: string | number;
  _count: { targets: number; submissions: number };
};

export default function AssignmentsListPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Row[]>("/assignments")
      .then(setRows)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
  }, [router]);

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Assignments</h1>
            <p className="text-sm text-slate-500">Create, publish and grade work</p>
          </div>
          <Link href="/supervisor/assignments/new">
            <Button variant="gradient">+ New Assignment</Button>
          </Link>
        </div>

        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2 mb-4">{error}</div>}

        <div className="bg-white border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Title</th>
                <th className="text-left px-4 py-2 font-semibold">Status</th>
                <th className="text-left px-4 py-2 font-semibold">Due</th>
                <th className="text-left px-4 py-2 font-semibold">Targets</th>
                <th className="text-left px-4 py-2 font-semibold">Submissions</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {!rows && <tr><td colSpan={6} className="px-4 py-6 text-slate-500">Loading…</td></tr>}
              {rows && rows.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-slate-500">No assignments yet.</td></tr>}
              {rows?.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{r.title}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3">{new Date(r.dueAt).toLocaleString()}</td>
                  <td className="px-4 py-3">{r._count.targets}</td>
                  <td className="px-4 py-3">{r._count.submissions}</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/supervisor/assignments/${r.id}`}>
                      <Button size="sm" variant="outline">Open</Button>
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
    DRAFT: "bg-slate-50 text-slate-700 border-slate-200",
    PUBLISHED: "bg-blue-50 text-blue-700 border-blue-200",
    CLOSED: "bg-amber-50 text-amber-700 border-amber-200",
  };
  return (
    <span className={`text-[11px] border rounded-full px-2 py-0.5 ${cls[status] ?? ""}`}>
      {status}
    </span>
  );
}
