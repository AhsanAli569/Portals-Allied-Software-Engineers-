"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { CertificateTemplate, type CertificateType } from "@/components/cert/CertificateTemplate";

type Cert = {
  id: string;
  certificateId: string;
  type: CertificateType;
  status: "ISSUED" | "REVOKED";
  recipientName: string;
  field: string | null;
  role: string | null;
  fromDate: string | null;
  toDate: string | null;
  issuedAt: string;
};

export default function AdminCertificatesPage() {
  const router = useRouter();
  const [list, setList] = useState<Cert[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // form
  const [type, setType] = useState<CertificateType>("INTERNSHIP");
  const [subjectUserId, setSubjectUserId] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [field, setField] = useState("");
  const [role, setRole] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [force, setForce] = useState(false);

  const reload = async () => {
    try {
      setList(await api<Cert[]>("/certificates"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
    }
  };
  useEffect(() => { reload(); /* eslint-disable-next-line */ }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const created = await api<Cert>(`/certificates${force ? "?force=1" : ""}`, {
        method: "POST",
        body: JSON.stringify({
          type,
          subjectUserId: subjectUserId || undefined,
          recipientName,
          field: field || undefined,
          role: role || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        }),
      });
      setInfo(`Issued ${created.certificateId}.`);
      setRecipientName("");
      setField("");
      setRole("");
      setFromDate("");
      setToDate("");
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    const reason = window.prompt("Reason for revocation?");
    if (!reason || reason.trim().length < 3) return;
    try {
      await api(`/certificates/${id}/revoke`, { method: "POST", body: JSON.stringify({ reason }) });
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    }
  };

  const preview = {
    type,
    certificateId: "ASE-PREVIEW",
    recipientName: recipientName || "Recipient Name",
    field: field || null,
    role: role || null,
    fromDate: fromDate || null,
    toDate: toDate || null,
    issuedOn: new Date().toISOString(),
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0B1F4B]">Certificates</h1>
            <p className="text-sm text-slate-500">Theme is fixed — only the labeled fields below are editable. Live preview on the right.</p>
          </div>
          <Link href="/admin/results" className="text-sm text-[#1E3A8A] underline">Manage results publication →</Link>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-6 items-start">
          {/* Form */}
          <form onSubmit={submit} className="bg-white border rounded-xl p-5 space-y-3">
            <Field label="Type">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as CertificateType)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="INTERNSHIP">Internship</option>
                <option value="APPRECIATION">Appreciation</option>
                <option value="EMPLOYMENT">Employment</option>
                <option value="EXPERIENCE">Experience</option>
              </select>
            </Field>
            {type === "INTERNSHIP" && (
              <Field label="Subject user (intern) — optional UUID for eligibility check">
                <Input value={subjectUserId} onChange={(e) => setSubjectUserId(e.target.value)} placeholder="user uuid" />
              </Field>
            )}
            <Field label="Recipient name">
              <Input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} required minLength={2} />
            </Field>
            {(type === "INTERNSHIP" || type === "APPRECIATION") && (
              <Field label="Field of internship">
                <Input value={field} onChange={(e) => setField(e.target.value)} placeholder="e.g. Web Development" />
              </Field>
            )}
            {(type === "EMPLOYMENT" || type === "EXPERIENCE") && (
              <Field label="Designation / role">
                <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Web Developer" />
              </Field>
            )}
            {(type !== "APPRECIATION") && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                </Field>
                <Field label="To">
                  <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
                </Field>
              </div>
            )}
            {type === "INTERNSHIP" && (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
                Force-issue (CEO override eligibility threshold)
              </label>
            )}
            <Button type="submit" variant="gradient" disabled={busy} className="w-full">
              {busy ? "Issuing…" : "Issue certificate"}
            </Button>
          </form>

          {/* Preview */}
          <div className="bg-white border rounded-xl p-4 overflow-auto">
            <div className="text-xs text-slate-500 mb-2">Live preview (A4 landscape)</div>
            <div className="origin-top-left scale-[0.55] sm:scale-[0.7] xl:scale-[0.55] 2xl:scale-[0.7]" style={{ width: "297mm" }}>
              <CertificateTemplate value={preview} />
            </div>
          </div>
        </div>

        {/* List */}
        <section className="bg-white border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b font-semibold text-slate-800">Issued certificates ({list.length})</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2">Certificate ID</th>
                <th className="text-left px-4 py-2">Type</th>
                <th className="text-left px-4 py-2">Recipient</th>
                <th className="text-left px-4 py-2">Issued</th>
                <th className="text-left px-4 py-2">Status</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-slate-500">No certificates issued yet.</td></tr>
              )}
              {list.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="px-4 py-2 font-mono">{c.certificateId}</td>
                  <td className="px-4 py-2">{c.type}</td>
                  <td className="px-4 py-2">{c.recipientName}</td>
                  <td className="px-4 py-2 text-xs text-slate-600">{new Date(c.issuedAt).toLocaleString()}</td>
                  <td className="px-4 py-2">
                    <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${
                      c.status === "ISSUED" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}>{c.status}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Link href={`/cert/${c.id}`} className="text-xs text-[#1E3A8A] underline mr-3">View / Print</Link>
                    {c.status === "ISSUED" && (
                      <button onClick={() => revoke(c.id)} className="text-xs text-rose-700 underline">Revoke</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}
