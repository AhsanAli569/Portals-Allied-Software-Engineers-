"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "IN_REVIEW" | "DONE" | "CANCELLED";

const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  TODO: ["IN_PROGRESS", "BLOCKED", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "IN_REVIEW", "DONE", "CANCELLED"],
  BLOCKED: ["TODO", "IN_PROGRESS", "CANCELLED"],
  IN_REVIEW: ["IN_PROGRESS", "DONE", "CANCELLED"],
  DONE: ["IN_PROGRESS"],
  CANCELLED: ["TODO"],
};

type Detail = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: string;
  tag: string | null;
  dueAt: string | null;
  createdByUserId: string;
  createdAt: string;
  completedAt: string | null;
  assignments: { userId: string; isWatcher: boolean }[];
  comments: { id: string; userId: string; body: string; createdAt: string }[];
  activities: { id: string; actorUserId: string; kind: string; payload: any; createdAt: string }[];
};

export default function TaskDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [me, setMe] = useState<{ id: string; role: string; email: string } | null>(null);
  const [t, setT] = useState<Detail | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => setT(await api<Detail>(`/tasks/${id}`));

  useEffect(() => {
    Promise.all([api<typeof me>("/auth/me"), api<Detail>(`/tasks/${id}`)])
      .then(([u, d]) => {
        setMe(u);
        setT(d);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
  }, [id, router]);

  const changeStatus = async (next: TaskStatus) => {
    setBusy(true);
    try {
      await api(`/tasks/${id}/status`, { method: "POST", body: JSON.stringify({ status: next }) });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    try {
      await api(`/tasks/${id}/comments`, { method: "POST", body: JSON.stringify({ body: comment }) });
      setComment("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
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

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!me || !t) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-4">
        <Link href="/tasks" className="text-sm text-[#1E3A8A] underline">← Back to board</Link>

        <header className="bg-white border rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase font-bold rounded-full px-2 py-0.5 bg-slate-100 text-slate-700">
              {t.status}
            </span>
            <span className="text-[10px] uppercase font-semibold border rounded-full px-2 py-0.5">
              {t.priority}
            </span>
            {t.tag && <span className="text-[11px] text-slate-500">#{t.tag}</span>}
            {t.dueAt && (
              <span className="text-[11px] text-slate-600 ml-auto">due {new Date(t.dueAt).toLocaleString()}</span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">{t.title}</h1>
          {t.description && <p className="text-sm text-slate-700 whitespace-pre-wrap">{t.description}</p>}
          <div className="text-xs text-slate-500">
            Created {new Date(t.createdAt).toLocaleString()} · {t.assignments.filter((a) => !a.isWatcher).length} assignees · {t.assignments.filter((a) => a.isWatcher).length} watchers
          </div>
        </header>

        <section className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">Change status</div>
          <div className="flex flex-wrap gap-2">
            {TRANSITIONS[t.status].map((s) => (
              <Button key={s} variant="outline" disabled={busy} onClick={() => changeStatus(s)}>
                → {s.replace("_", " ")}
              </Button>
            ))}
            {TRANSITIONS[t.status].length === 0 && (
              <div className="text-xs text-slate-500">No transitions available from this state.</div>
            )}
          </div>
        </section>

        <section className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">Comments ({t.comments.length})</div>
          <ul className="space-y-3">
            {t.comments.map((c) => (
              <li key={c.id} className="border-l-2 border-slate-200 pl-3">
                <div className="text-xs text-slate-500">{c.userId.slice(0, 8)} · {new Date(c.createdAt).toLocaleString()}</div>
                <div className="text-sm text-slate-800 mt-0.5 whitespace-pre-wrap">{c.body}</div>
              </li>
            ))}
            {t.comments.length === 0 && <li className="text-xs text-slate-500">No comments yet.</li>}
          </ul>
          <form onSubmit={submitComment} className="space-y-2">
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              required
              placeholder="Write a comment…"
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <Button type="submit" variant="gradient" disabled={busy || !comment.trim()}>
              Post comment
            </Button>
          </form>
        </section>

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold text-slate-800 mb-3">Activity</div>
          <ul className="space-y-1 text-xs text-slate-600">
            {t.activities.map((a) => (
              <li key={a.id}>
                <span className="text-slate-400">{new Date(a.createdAt).toLocaleString()}</span>{" "}
                <span className="font-medium text-slate-700">{a.kind.replace(/_/g, " ").toLowerCase()}</span>
                {a.payload?.from && a.payload?.to && (
                  <> — <span className="font-mono">{a.payload.from}</span> → <span className="font-mono">{a.payload.to}</span></>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
