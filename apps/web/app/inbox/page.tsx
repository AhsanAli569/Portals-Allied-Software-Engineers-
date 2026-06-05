"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { getSocket } from "@/lib/socket";

type Item = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  data: any;
  readAt: string | null;
  createdAt: string;
};

const KIND_COLORS: Record<string, string> = {
  ASSIGNMENT_PUBLISHED: "bg-blue-50 text-blue-700 border-blue-200",
  ASSIGNMENT_GRADED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ASSIGNMENT_DUE_SOON: "bg-amber-50 text-amber-700 border-amber-200",
  ATTENDANCE_MARKED: "bg-rose-50 text-rose-700 border-rose-200",
  PRESENTATION_RECORDED: "bg-violet-50 text-violet-700 border-violet-200",
  CERTIFICATE_ISSUED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  CERTIFICATE_REVOKED: "bg-rose-50 text-rose-700 border-rose-200",
  LETTER_ISSUED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  LETTER_REVOKED: "bg-rose-50 text-rose-700 border-rose-200",
  SUPERVISION_ASSIGNED: "bg-blue-50 text-blue-700 border-blue-200",
  RESULTS_PUBLISHED: "bg-gradient-to-r from-blue-50 to-indigo-50 text-indigo-700 border-indigo-200",
  RESULTS_UNPUBLISHED: "bg-amber-50 text-amber-700 border-amber-200",
  ANNOUNCEMENT: "bg-blue-50 text-blue-700 border-blue-200",
  SYSTEM: "bg-slate-50 text-slate-700 border-slate-200",
};

export default function InboxPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ role: string; email: string } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const url = filter === "unread" ? "/notifications?unread=1&take=200" : "/notifications?take=200";
    setItems(await api<Item[]>(url));
  };

  useEffect(() => {
    api<{ role: string; email: string }>("/auth/me")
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
    if (me) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, me]);

  useEffect(() => {
    if (!me) return;
    const s = getSocket();
    const onNew = () => void load();
    s.on("notification:new", onNew);
    return () => {
      s.off("notification:new", onNew);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, filter]);

  const markRead = async (id: string) => {
    await api(`/notifications/${id}/read`, { method: "POST" });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
  };
  const markAll = async () => {
    await api("/notifications/read-all", { method: "POST" });
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };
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
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Inbox</h1>
            <p className="text-sm text-slate-500">All your notifications — newest first.</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/inbox/preferences" className="text-sm text-[#1E3A8A] underline">Preferences</Link>
            <Button onClick={markAll} variant="outline" size="sm">Mark all read</Button>
          </div>
        </div>

        <div className="flex items-center gap-2 border-b">
          <button
            onClick={() => setFilter("all")}
            className={`px-4 py-2 text-sm font-medium ${filter === "all" ? "border-b-2 border-[#1E3A8A] text-[#0B1F4B]" : "text-slate-500"}`}
          >
            All
          </button>
          <button
            onClick={() => setFilter("unread")}
            className={`px-4 py-2 text-sm font-medium ${filter === "unread" ? "border-b-2 border-[#1E3A8A] text-[#0B1F4B]" : "text-slate-500"}`}
          >
            Unread
          </button>
        </div>

        <section className="bg-white border rounded-xl divide-y overflow-hidden">
          {items.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              {filter === "unread" ? "You're all caught up." : "No notifications yet."}
            </div>
          )}
          {items.map((n) => (
            <div key={n.id} className={`p-4 hover:bg-slate-50 ${!n.readAt ? "bg-blue-50/30" : ""}`}>
              <div className="flex items-start gap-3">
                <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${!n.readAt ? "bg-blue-500" : "bg-transparent"}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[10px] uppercase font-semibold border rounded-full px-2 py-0.5 ${KIND_COLORS[n.kind] ?? KIND_COLORS.SYSTEM}`}>
                      {n.kind.replace(/_/g, " ").toLowerCase()}
                    </span>
                    <span className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="font-semibold text-slate-900 mt-1">{n.title}</div>
                  <div className="text-sm text-slate-700 mt-0.5 whitespace-pre-wrap">{n.body}</div>
                  <div className="flex items-center gap-3 mt-2">
                    {n.href && (
                      <Link
                        href={n.href}
                        onClick={() => !n.readAt && markRead(n.id)}
                        className="text-xs text-[#1E3A8A] underline"
                      >
                        Open →
                      </Link>
                    )}
                    {!n.readAt && (
                      <button onClick={() => markRead(n.id)} className="text-xs text-slate-500 hover:underline">
                        Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
