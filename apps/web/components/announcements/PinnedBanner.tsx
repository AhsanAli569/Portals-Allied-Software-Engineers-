"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { getSocket } from "@/lib/socket";

type Pinned = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
};

/**
 * Top-of-page banner that surfaces active pinned announcements for the current
 * user. Refreshes when a `notification:announcement` socket event arrives so a
 * CEO post lights up every connected dashboard immediately.
 */
export function PinnedBanner() {
  const [items, setItems] = useState<Pinned[]>([]);

  const load = async () => {
    try {
      setItems(await api<Pinned[]>("/announcements/pinned"));
    } catch {
      /* unauthenticated or feature unavailable — render nothing */
    }
  };

  useEffect(() => {
    void load();
    const s = getSocket();
    const refresh = () => void load();
    s.on("notification:new", refresh);
    s.on("notification:announcement", refresh);
    return () => {
      s.off("notification:new", refresh);
      s.off("notification:announcement", refresh);
    };
  }, []);

  const dismiss = async (id: string) => {
    try {
      await api(`/announcements/${id}/dismiss`, { method: "POST" });
      setItems((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      console.error("announcement_dismiss_failed", err);
    }
  };

  if (items.length === 0) return null;

  return (
    <div className="space-y-2 px-6 pt-4 max-w-6xl mx-auto">
      {items.map((a) => (
        <div
          key={a.id}
          className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-blue-50 to-white px-4 py-3 flex items-start gap-3"
        >
          <span className="mt-1 inline-flex items-center justify-center h-6 w-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold">!</span>
          <div className="flex-1 min-w-0">
            <Link href={`/announcements/${a.id}`} className="font-semibold text-[#0B1F4B] hover:underline">
              {a.title}
            </Link>
            <div className="text-sm text-slate-700 line-clamp-2 mt-0.5">{a.body}</div>
            <div className="text-[11px] text-slate-500 mt-1">{new Date(a.createdAt).toLocaleString()}</div>
          </div>
          <button
            onClick={() => dismiss(a.id)}
            className="text-slate-400 hover:text-slate-700 text-sm"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
