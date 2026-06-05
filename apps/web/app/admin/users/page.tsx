"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type UserRow = {
  id: string;
  email: string;
  fullName?: string | null;
  role: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
  rollNumber?: string | number | null;
  employeeId?: string | number | null;
};

type Listing = {
  data: UserRow[];
  meta: { page: number; pageSize: number; total: number };
};

const ROLES = ["", "CEO", "DIRECTOR", "ADMIN_HR", "AUTOMATION", "SUPERVISOR", "INTERN"];

type ResetResult = { tempPassword: string; user: { id: string; email: string; role: string } };

export default function UsersListPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; role: string; email: string; permissions: string[] } | null>(null);
  const [list, setList] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("");
  const [resetResult, setResetResult] = useState<ResetResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (role) qs.set("role", role);
    setList(await api<Listing>(`/admin/users?${qs.toString()}`));
  };

  useEffect(() => {
    api<typeof me>("/auth/me")
      .then(async (u) => {
        setMe(u);
        await load();
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (me) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, role]);

  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      router.replace("/login");
    }
  };

  if (error && !me) return <main className="p-8 text-red-600">{error}</main>;
  if (!me) return <main className="p-8 text-slate-500">Loading…</main>;

  const total = list?.meta.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / 20));
  const canCreate = me.permissions.includes("user:create");
  const isCEO = me.role === "CEO";

  const onResetPassword = async (u: UserRow) => {
    if (!confirm(`Reset password for ${u.email}?\n\nA new temporary password will be generated. Their existing sessions will be terminated.`)) return;
    try {
      setBusyId(u.id);
      setError(null);
      const res = await api<ResetResult>(`/admin/users/${u.id}/reset-password`, {
        method: "POST",
      });
      setResetResult(res);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to reset password");
    } finally {
      setBusyId(null);
    }
  };

  const onToggleActive = async (u: UserRow) => {
    const action = u.isActive ? "deactivate" : "reactivate";
    if (!confirm(`${u.isActive ? "Deactivate" : "Reactivate"} ${u.email}?`)) return;
    try {
      setBusyId(u.id);
      setError(null);
      await api(`/admin/users/${u.id}/${action}`, { method: "POST" });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : `Failed to ${action} user`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Users</h1>
            <p className="text-sm text-slate-500">Directory of internal accounts.</p>
          </div>
          {canCreate && (
            <Link href="/admin/users/new">
              <Button variant="gradient">+ New user</Button>
            </Link>
          )}
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs text-slate-600">
            Role
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
              className="ml-2 h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r || "All roles"}
                </option>
              ))}
            </select>
          </label>
          <div className="ml-auto text-xs text-slate-500">{total} total</div>
        </div>

        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>
        )}

        {resetResult && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-amber-900">
                  Temporary password generated for {resetResult.user.email}
                </div>
                <div className="text-xs text-amber-800 mt-1">
                  This is the only time this password is shown. Copy it and share it
                  securely with the user. They will be forced to change it on next login.
                </div>
                <div className="mt-3 inline-flex items-center gap-2 bg-white rounded-md border border-amber-300 px-3 py-2">
                  <code className="text-base font-mono font-bold text-slate-900">
                    {resetResult.tempPassword}
                  </code>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(resetResult.tempPassword)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Copy
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="text-amber-700 hover:text-amber-900 text-sm"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2">Name</th>
                <th className="text-left px-4 py-2">Email (username)</th>
                <th className="text-left px-4 py-2">Role</th>
                <th className="text-left px-4 py-2">Identifier</th>
                <th className="text-left px-4 py-2">Status</th>
                <th className="text-left px-4 py-2">Last login</th>
                {isCEO && <th className="text-right px-4 py-2">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {(list?.data ?? []).map((u) => (
                <tr key={u.id} className="border-t hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <div className="font-medium text-slate-900">{u.fullName ?? "—"}</div>
                    {u.mustChangePassword && (
                      <div className="text-[10px] text-amber-700 mt-0.5">must change password</div>
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{u.email}</td>
                  <td className="px-4 py-2">
                    <span className="text-[10px] uppercase font-semibold bg-slate-100 border rounded-full px-2 py-0.5">
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-slate-600">
                    {u.rollNumber ?? u.employeeId ?? "—"}
                  </td>
                  <td className="px-4 py-2">
                    {u.isActive ? (
                      <span className="text-emerald-700 text-xs font-semibold">Active</span>
                    ) : (
                      <span className="text-rose-700 text-xs font-semibold">Inactive</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500">
                    {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "never"}
                  </td>
                  {isCEO && (
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyId === u.id}
                          onClick={() => onResetPassword(u)}
                        >
                          Reset password
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyId === u.id || u.id === me.id}
                          onClick={() => onToggleActive(u)}
                          className={
                            u.isActive
                              ? "text-rose-700 border-rose-200 hover:bg-rose-50"
                              : "text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          }
                        >
                          {u.isActive ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {(list?.data?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={isCEO ? 7 : 6} className="px-4 py-10 text-center text-sm text-slate-500">
                    No users match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-center gap-2 pt-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ← Prev
          </Button>
          <span className="text-xs text-slate-600">
            Page {page} of {lastPage}
          </span>
          <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>
            Next →
          </Button>
        </div>
      </div>
    </main>
  );
}
