"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { getSocket } from "@/lib/socket";

/**
 * Header bell with live unread count + recent dropdown.
 *
 *  - Initial unread + recent list are fetched via REST (`/notifications`).
 *  - Subsequent updates are pushed by Socket.IO (`notification:new` event).
 *  - Opening the dropdown does NOT auto-mark read; user must click an item
 *    or hit "Mark all read" to clear the badge.
 */

export type InboxItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  data: any;
  readAt: string | null;
  createdAt: string;
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement | null>(null);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [list, count] = await Promise.all([
          api<InboxItem[]>("/notifications?take=15"),
          api<{ count: number }>("/notifications/unread-count"),
        ]);
        if (!mounted) return;
        setItems(list);
        setUnread(count.count);
      } catch {
        /* silent — likely unauthenticated; bell will mount empty */
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Live subscription
  useEffect(() => {
    const s = getSocket();
    const onNew = (payload: any) => {
      // The server may send a partial (no id) for fan-out events; in that case
      // we just bump the counter and re-fetch the top of the list lazily.
      setUnread((u) => u + 1);
      if (payload?.id) {
        setItems((prev) => [
          {
            id: payload.id,
            kind: payload.kind,
            title: payload.title,
            body: payload.body,
            href: payload.href ?? null,
            data: payload.data ?? null,
            readAt: null,
            createdAt: payload.createdAt ?? new Date().toISOString(),
          },
          ...prev.slice(0, 14),
        ]);
      } else {
        // Background fetch on next tick.
        api<InboxItem[]>("/notifications?take=15")
          .then(setItems)
          .catch((err) => console.error("notification_refetch_failed", err));
      }
    };
    s.on("notification:new", onNew);
    return () => {
      s.off("notification:new", onNew);
    };
  }, []);

  // Click-outside to close dropdown
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const markRead = async (id: string) => {
    try {
      await api(`/notifications/${id}/read`, { method: "POST" });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      setUnread((u) => Math.max(0, u - 1));
    } catch (err) {
      console.error("notification_mark_read_failed", err);
    }
  };

  const markAll = async () => {
    try {
      await api("/notifications/read-all", { method: "POST" });
      setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
      setUnread(0);
    } catch (err) {
      console.error("notification_mark_all_read_failed", err);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700"
        aria-label="Notifications"
      >
        {/* bell icon (no external dep) */}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[360px] bg-white border rounded-xl shadow-lg overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-2 border-b">
            <div className="font-semibold text-slate-800 text-sm">Notifications</div>
            <button
              onClick={markAll}
              disabled={unread === 0}
              className="text-xs text-[#1E3A8A] disabled:text-slate-400 hover:underline"
            >
              Mark all read
            </button>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {items.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-slate-500">No notifications yet.</div>
            )}
            {items.map((n) => (
              <NotificationItem key={n.id} item={n} onClick={() => markRead(n.id)} />
            ))}
          </div>
          <Link
            href="/inbox"
            onClick={() => setOpen(false)}
            className="block text-center py-2 text-xs text-[#1E3A8A] hover:underline border-t"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

function NotificationItem({ item, onClick }: { item: InboxItem; onClick: () => void }) {
  const unread = !item.readAt;
  const content = (
    <div className={`px-4 py-3 border-b last:border-b-0 hover:bg-slate-50 transition-colors ${unread ? "bg-blue-50/40" : ""}`}>
      <div className="flex items-start gap-2">
        <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${unread ? "bg-blue-500" : "bg-transparent"}`} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-slate-900 truncate">{item.title}</div>
          <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">{item.body}</div>
          <div className="text-[10px] text-slate-400 mt-1">{new Date(item.createdAt).toLocaleString()}</div>
        </div>
      </div>
    </div>
  );
  if (item.href) {
    return (
      <Link href={item.href} onClick={onClick}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className="block w-full text-left">
      {content}
    </button>
  );
}
