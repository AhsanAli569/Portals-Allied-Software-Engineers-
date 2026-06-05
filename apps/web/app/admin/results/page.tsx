"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";

type Status = { published: boolean; publishedAt: string | null; message: string | null };

export default function AdminResultsPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ role: string } | null>(null);
  const [s, setS] = useState<Status | null>(null);
  const [message, setMessage] = useState(
    "Dear interns, your final evaluation results are now live in your portal. Congratulations on completing the program! Certificates will be available for eligible candidates."
  );
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const m = await api<{ role: string }>("/auth/me");
      setMe(m);
      setS(await api<Status>("/results/status"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
    }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const publish = async () => {
    setBusy(true); setError(null); setInfo(null);
    try {
      await api("/results/publish", { method: "POST", body: JSON.stringify({ message }) });
      setInfo("Results published. All interns can now see their final marks.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async () => {
    const reason = window.prompt("Reason for unpublishing?");
    if (!reason || reason.trim().length < 3) return;
    setBusy(true); setError(null); setInfo(null);
    try {
      await api("/results/unpublish", { method: "POST", body: JSON.stringify({ reason }) });
      setInfo("Results unpublished. Intern dashboards reverted to in-progress.");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Results Day</h1>
          <p className="text-sm text-slate-500">
            CEO-only. While unpublished, interns see <b>IN_PROGRESS</b> only. Publishing reveals the final
            total + PASS/FAIL + certificate link to every intern simultaneously.
          </p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        {s && (
          <div className={`border rounded-xl p-5 ${s.published ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
            <div className="font-semibold text-slate-800">
              {s.published ? "✓ Results are LIVE" : "Results are not published yet"}
            </div>
            {s.published && (
              <>
                <div className="text-xs text-slate-600 mt-1">Published at {new Date(s.publishedAt!).toLocaleString()}</div>
                <div className="text-sm text-slate-700 mt-3 whitespace-pre-wrap">{s.message}</div>
              </>
            )}
          </div>
        )}

        <div className="bg-white border rounded-xl p-5 space-y-3">
          <div className="font-semibold text-slate-800">Announcement message</div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          {me?.role === "CEO" ? (
            <div className="flex gap-2">
              {!s?.published ? (
                <Button onClick={publish} variant="gradient" disabled={busy || message.trim().length < 5}>
                  {busy ? "Publishing…" : "Publish results to all interns"}
                </Button>
              ) : (
                <Button onClick={unpublish} variant="outline" disabled={busy}>
                  {busy ? "Working…" : "Unpublish"}
                </Button>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500">Only the CEO can publish or unpublish results.</div>
          )}
        </div>
      </div>
    </main>
  );
}
