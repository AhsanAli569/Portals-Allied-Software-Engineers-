"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";

type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: string;
  pinned: boolean;
  createdAt: string;
  expiresAt: string | null;
  authorUserId: string;
};

export default function AnnouncementDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [me, setMe] = useState<{ role: string; email: string } | null>(null);
  const [a, setA] = useState<Announcement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<typeof me>("/auth/me"),
      api<Announcement>(`/announcements/${id}`),
    ])
      .then(([u, ann]) => {
        setMe(u);
        setA(ann);
        // Mark read on view
        void api(`/announcements/${id}/read`, { method: "POST" }).catch((err) =>
          console.error("announcement_mark_read_failed", err),
        );
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
  }, [id, router]);

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } finally {
      setAccessToken(null);
      router.replace("/login");
    }
  };

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!me || !a) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <article className="max-w-3xl mx-auto px-6 py-8 space-y-3">
        <Link href="/announcements" className="text-sm text-[#1E3A8A] underline">← Back</Link>
        <div className="flex items-center gap-2">
          {a.pinned && (
            <span className="text-[10px] uppercase font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 rounded-full px-2 py-0.5">
              Pinned
            </span>
          )}
          <span className="text-[10px] uppercase font-semibold text-slate-600 bg-slate-100 border rounded-full px-2 py-0.5">
            {a.audience}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-[#0B1F4B]">{a.title}</h1>
        <div className="text-xs text-slate-500">
          Posted {new Date(a.createdAt).toLocaleString()}
          {a.expiresAt && <> · expires {new Date(a.expiresAt).toLocaleString()}</>}
        </div>
        <div className="prose prose-slate max-w-none whitespace-pre-wrap text-slate-800 mt-4">{a.body}</div>
      </article>
    </main>
  );
}
