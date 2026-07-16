"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Task = {
  id: string;
  title: string;
  description: string | null;
  status: "TODO" | "IN_PROGRESS" | "BLOCKED" | "IN_REVIEW" | "DONE" | "CANCELLED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  tag: string | null;
  dueAt: string | null;
  createdAt: string;
  createdByUserId: string;
  assignments: { userId: string; isWatcher: boolean }[];
  _count: { comments: number };
};

const COLUMNS: { key: Task["status"]; label: string; color: string }[] = [
  { key: "TODO", label: "To do", color: "bg-slate-100 text-slate-700" },
  { key: "IN_PROGRESS", label: "In progress", color: "bg-blue-100 text-blue-700" },
  { key: "BLOCKED", label: "Blocked", color: "bg-rose-100 text-rose-700" },
  { key: "IN_REVIEW", label: "In review", color: "bg-amber-100 text-amber-800" },
  { key: "DONE", label: "Done", color: "bg-emerald-100 text-emerald-700" },
];

const PRIORITY_COLOR: Record<Task["priority"], string> = {
  LOW: "border-slate-300 text-slate-600",
  MEDIUM: "border-blue-300 text-blue-700",
  HIGH: "border-amber-400 text-amber-800",
  URGENT: "border-rose-400 text-rose-700",
};

export default function TasksPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; role: string; email: string; permissions: string[] } | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [error, setError] = useState<string | null>(null);

  // Composer
  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("MEDIUM");
  const [tag, setTag] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [assignees, setAssignees] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setTasks(await api<Task[]>(`/tasks?scope=${scope}`));
  };

  useEffect(() => {
    api<typeof me>("/auth/me")
      .then((u) => {
        setMe(u);
        return load();
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (me) {
      load().catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, me]);

  const grouped = useMemo(() => {
    const g: Record<string, Task[]> = { TODO: [], IN_PROGRESS: [], BLOCKED: [], IN_REVIEW: [], DONE: [] };
    for (const t of tasks) { const col = g[t.status]; if (col) col.push(t); }
    return g;
  }, [tasks]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: any = {
        title,
        description: description || undefined,
        priority,
        tag: tag || undefined,
        assigneeUserIds: assignees.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean),
      };
      if (dueAt) payload.dueAt = new Date(dueAt);
      await api("/tasks", { method: "POST", body: JSON.stringify(payload) });
      setTitle("");
      setDescription("");
      setTag("");
      setDueAt("");
      setAssignees("");
      setShowComposer(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally {
      setAccessToken(null);
      router.replace("/login");
    }
  };

  if (error && !me) return <main className="p-8 text-red-600">{error}</main>;
  if (!me) return <main className="p-8 text-slate-500">Loading…</main>;

  const isAdmin = ["CEO", "DIRECTOR", "ADMIN_HR"].includes(me.role);
  const canCreate = me.permissions.includes("task:create");

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Tasks</h1>
            <p className="text-sm text-slate-500">Cross-team task board.</p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <div className="flex items-center gap-1 border rounded-md p-0.5">
                <button
                  onClick={() => setScope("mine")}
                  className={`px-3 py-1 text-sm rounded ${scope === "mine" ? "bg-[#0B1F4B] text-white" : "text-slate-600"}`}
                >
                  Mine
                </button>
                <button
                  onClick={() => setScope("all")}
                  className={`px-3 py-1 text-sm rounded ${scope === "all" ? "bg-[#0B1F4B] text-white" : "text-slate-600"}`}
                >
                  All
                </button>
              </div>
            )}
            {canCreate && (
              <Button variant="gradient" onClick={() => setShowComposer((s) => !s)}>
                {showComposer ? "Close" : "+ New task"}
              </Button>
            )}
          </div>
        </div>

        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        {showComposer && canCreate && (
          <form onSubmit={create} className="bg-white border rounded-xl p-5 space-y-3">
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} />
            </Field>
            <Field label="Description">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Priority">
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as any)}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </Field>
              <Field label="Tag (optional)">
                <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Onboarding" />
              </Field>
              <Field label="Due">
                <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
              </Field>
            </div>
            <Field label="Assignee user IDs (comma-separated UUIDs)">
              <Input value={assignees} onChange={(e) => setAssignees(e.target.value)} placeholder="uuid, uuid" />
            </Field>
            <Button type="submit" variant="gradient" disabled={busy}>
              {busy ? "Creating…" : "Create task"}
            </Button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {COLUMNS.map((col) => (
            <div key={col.key} className="bg-white border rounded-xl p-3 min-h-[300px]">
              <div className="flex items-center justify-between mb-2">
                <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${col.color}`}>
                  {col.label}
                </span>
                <span className="text-xs text-slate-500">{grouped[col.key]?.length ?? 0}</span>
              </div>
              <div className="space-y-2">
                {(grouped[col.key] ?? []).map((t) => (
                  <Link
                    key={t.id}
                    href={`/tasks/${t.id}`}
                    className="block bg-slate-50 hover:bg-slate-100 transition-colors border rounded-lg p-3"
                  >
                    <div className="text-sm font-semibold text-slate-900 line-clamp-2">{t.title}</div>
                    {t.tag && (
                      <div className="text-[10px] text-slate-500 mt-1">#{t.tag}</div>
                    )}
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <span className={`text-[10px] uppercase border rounded-full px-1.5 py-0.5 font-semibold ${PRIORITY_COLOR[t.priority]}`}>
                        {t.priority}
                      </span>
                      {t.dueAt && (
                        <span className="text-[10px] text-slate-600">
                          due {new Date(t.dueAt).toLocaleDateString()}
                        </span>
                      )}
                      {t._count.comments > 0 && (
                        <span className="text-[10px] text-slate-500">💬 {t._count.comments}</span>
                      )}
                      {t.assignments.length > 0 && (
                        <span className="text-[10px] text-slate-500 ml-auto">{t.assignments.length} 👤</span>
                      )}
                    </div>
                  </Link>
                ))}
                {(grouped[col.key]?.length ?? 0) === 0 && (
                  <div className="text-xs text-slate-400 text-center py-6">No tasks</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
