"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Item = {
  id: string;
  title: string;
  body: string;
  audience: "EVERYONE" | "ROLES" | "USERS";
  pinned: boolean;
  createdAt: string;
  expiresAt: string | null;
  authorUserId: string;
  readAt: string | null;
  dismissedAt: string | null;
};

const ROLES = ["CEO", "DIRECTOR", "ADMIN_HR", "AUTOMATION", "SUPERVISOR", "INTERN", "APPLICANT"] as const;

export default function AnnouncementsPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ role: string; email: string; permissions: string[] } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Composer state
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"EVERYONE" | "ROLES" | "USERS">("EVERYONE");
  const [audienceRoles, setAudienceRoles] = useState<string[]>([]);
  const [audienceUserIds, setAudienceUserIds] = useState("");
  const [pinned, setPinned] = useState(false);
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setItems(await api<Item[]>("/announcements"));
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
  }, [router]);

  const canCompose =
    !!me &&
    (me.permissions.includes("announcement:create_public") ||
      me.permissions.includes("announcement:create_role") ||
      me.permissions.includes("announcement:create_private"));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const payload: any = {
        title,
        body,
        audience,
        pinned,
        audienceRoles: audience === "ROLES" ? audienceRoles : [],
        audienceUserIds:
          audience === "USERS"
            ? audienceUserIds.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
            : [],
      };
      if (expiresAt) payload.expiresAt = new Date(expiresAt);
      await api("/announcements", { method: "POST", body: JSON.stringify(payload) });
      setInfo("Announcement posted.");
      setTitle("");
      setBody("");
      setPinned(false);
      setExpiresAt("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const archive = async (id: string) => {
    if (!window.confirm("Archive this announcement?")) return;
    try {
      await api(`/announcements/${id}/archive`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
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

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Announcements</h1>
          <p className="text-sm text-slate-500">Org-wide and role-scoped messages.</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        {canCompose && (
          <form onSubmit={submit} className="bg-white border rounded-xl p-5 space-y-3">
            <div className="font-semibold text-slate-800">New announcement</div>
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} />
            </Field>
            <Field label="Body (markdown supported)">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={5}
                required
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Audience">
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as any)}
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {me.permissions.includes("announcement:create_public") && <option value="EVERYONE">Everyone</option>}
                  {me.permissions.includes("announcement:create_role") && <option value="ROLES">Specific roles</option>}
                  {me.permissions.includes("announcement:create_private") && <option value="USERS">Specific users</option>}
                </select>
              </Field>
              <Field label="Expires (optional)">
                <Input type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </Field>
            </div>
            {audience === "ROLES" && (
              <Field label="Roles">
                <div className="flex flex-wrap gap-2">
                  {ROLES.map((r) => (
                    <label key={r} className="text-xs flex items-center gap-1 border rounded-full px-2 py-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={audienceRoles.includes(r)}
                        onChange={(e) =>
                          setAudienceRoles((prev) =>
                            e.target.checked ? [...prev, r] : prev.filter((x) => x !== r),
                          )
                        }
                      />
                      {r}
                    </label>
                  ))}
                </div>
              </Field>
            )}
            {audience === "USERS" && (
              <Field label="User IDs (comma- or newline-separated)">
                <textarea
                  value={audienceUserIds}
                  onChange={(e) => setAudienceUserIds(e.target.value)}
                  rows={2}
                  className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                  placeholder="uuid, uuid, …"
                />
              </Field>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
              Pin as banner above the dashboard
            </label>
            <Button type="submit" variant="gradient" disabled={busy}>
              {busy ? "Posting…" : "Post announcement"}
            </Button>
          </form>
        )}

        <section className="bg-white border rounded-xl divide-y overflow-hidden">
          {items.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">No announcements yet.</div>
          )}
          {items.map((a) => (
            <div key={a.id} className="p-4">
              <div className="flex items-start gap-3">
                {a.pinned && (
                  <span className="text-[10px] uppercase font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 rounded-full px-2 py-0.5">
                    Pinned
                  </span>
                )}
                <span className="text-[10px] uppercase font-semibold text-slate-600 bg-slate-100 border rounded-full px-2 py-0.5">
                  {a.audience}
                </span>
                <span className="text-xs text-slate-400 ml-auto">{new Date(a.createdAt).toLocaleString()}</span>
              </div>
              <Link href={`/announcements/${a.id}`} className="block font-semibold text-slate-900 mt-2 hover:underline">
                {a.title}
              </Link>
              <div className="text-sm text-slate-700 mt-1 whitespace-pre-wrap line-clamp-3">{a.body}</div>
              <div className="flex items-center gap-3 mt-2">
                {!a.readAt && <span className="text-[11px] text-blue-600 font-medium">UNREAD</span>}
                {(me.role === "CEO" || me.role === "DIRECTOR" || a.authorUserId === (me as any).id) && (
                  <button onClick={() => archive(a.id)} className="text-xs text-rose-700 hover:underline ml-auto">
                    Archive
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
