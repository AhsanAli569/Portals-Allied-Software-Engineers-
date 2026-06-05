"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError, setAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

const KINDS = [
  ["ASSIGNMENT_PUBLISHED", "New assignment published"],
  ["ASSIGNMENT_GRADED", "Assignment graded"],
  ["ASSIGNMENT_DUE_SOON", "Assignment due soon"],
  ["ATTENDANCE_MARKED", "Attendance marked (absent / late)"],
  ["PRESENTATION_RECORDED", "Presentation evaluated"],
  ["CERTIFICATE_ISSUED", "Certificate issued"],
  ["CERTIFICATE_REVOKED", "Certificate revoked"],
  ["LETTER_ISSUED", "Letter issued"],
  ["LETTER_REVOKED", "Letter revoked"],
  ["SUPERVISION_ASSIGNED", "Supervision changes"],
  ["RESULTS_PUBLISHED", "Results published"],
  ["RESULTS_UNPUBLISHED", "Results unpublished"],
  ["ANNOUNCEMENT", "Announcements"],
] as const;

type Prefs = {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  mutedKinds: string[];
};

export default function NotificationPreferencesPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ role: string; email: string } | null>(null);
  const [p, setP] = useState<Prefs | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ role: string; email: string }>("/auth/me"),
      api<Prefs>("/notifications/preferences"),
    ])
      .then(([u, prefs]) => {
        setMe(u);
        setP({
          inAppEnabled: prefs.inAppEnabled,
          emailEnabled: prefs.emailEnabled,
          mutedKinds: prefs.mutedKinds ?? [],
        });
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed");
      });
  }, [router]);

  const toggleKind = (kind: string) => {
    if (!p) return;
    setP({
      ...p,
      mutedKinds: p.mutedKinds.includes(kind)
        ? p.mutedKinds.filter((k) => k !== kind)
        : [...p.mutedKinds, kind],
    });
  };

  const save = async () => {
    if (!p) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await api("/notifications/preferences", { method: "PATCH", body: JSON.stringify(p) });
      setInfo("Saved.");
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

  if (error && !p) return <main className="p-8 text-red-600">{error}</main>;
  if (!me || !p) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Notification preferences</h1>
            <p className="text-sm text-slate-500">Choose how and what you get notified about.</p>
          </div>
          <Link href="/inbox" className="text-sm text-[#1E3A8A] underline">Back to inbox</Link>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <section className="bg-white border rounded-xl p-5 space-y-4">
          <div className="font-semibold text-slate-800">Channels</div>
          <Toggle
            label="In-app inbox + bell"
            description="Notifications appear inside the portal in real-time."
            checked={p.inAppEnabled}
            onChange={(v) => setP({ ...p, inAppEnabled: v })}
          />
          <Toggle
            label="Email"
            description={`Sent to ${me.email}.`}
            checked={p.emailEnabled}
            onChange={(v) => setP({ ...p, emailEnabled: v })}
          />
        </section>

        <section className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">What to notify me about</div>
          <p className="text-xs text-slate-500">Uncheck a category to mute both channels for that kind of notification.</p>
          <ul className="divide-y">
            {KINDS.map(([kind, label]) => {
              const enabled = !p.mutedKinds.includes(kind);
              return (
                <li key={kind} className="flex items-center justify-between py-2">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{label}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{kind}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => toggleKind(kind)}
                    className="h-5 w-5"
                  />
                </li>
              );
            })}
          </ul>
        </section>

        <div className="flex justify-end">
          <Button onClick={save} variant="gradient" disabled={busy}>
            {busy ? "Saving…" : "Save preferences"}
          </Button>
        </div>
      </div>
    </main>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 cursor-pointer">
      <div>
        <div className="text-sm font-medium text-slate-900">{label}</div>
        <div className="text-[11px] text-slate-500">{description}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5"
      />
    </label>
  );
}
