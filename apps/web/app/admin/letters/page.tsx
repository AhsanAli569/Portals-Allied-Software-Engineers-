"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { LetterTemplate } from "@/components/cert/LetterTemplate";

type Letter = {
  id: string;
  refNo: string;
  subject: string;
  recipientName: string;
  designation: string | null;
  salary: string | null;
  body: string;
  bullets: string[] | null;
  dated: string;
  status: "ISSUED" | "REVOKED";
};

export default function AdminLettersPage() {
  const router = useRouter();
  const [list, setList] = useState<Letter[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // form
  const [subject, setSubject] = useState("Employment Confirmation Letter");
  const [recipientName, setRecipientName] = useState("");
  const [recipientCnic, setRecipientCnic] = useState("");
  const [designation, setDesignation] = useState("");
  const [salary, setSalary] = useState("");
  const [body, setBody] = useState(
    "This is to certify that Mr./Ms. ____ is currently employed with Allied Software Engineers as ____.\n\n" +
    "During his/her tenure, performance and conduct have been found satisfactory.\n\n" +
    "This letter is being issued upon request for official record purposes."
  );
  const [bullets, setBullets] = useState("");
  const [dated, setDated] = useState("");

  const reload = async () => {
    try { setList(await api<Letter[]>("/letters")); }
    catch (e) { if (e instanceof ApiError && e.status === 401) router.replace("/login"); }
  };
  useEffect(() => { reload(); /* eslint-disable-next-line */ }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    try {
      const payload: any = {
        subject,
        recipientName,
        recipientCnic: recipientCnic || undefined,
        designation: designation || undefined,
        salary: salary || undefined,
        body,
        dated: dated || undefined,
      };
      const blist = bullets.split("\n").map((s) => s.trim()).filter(Boolean);
      if (blist.length > 0) payload.bullets = blist;
      const created = await api<Letter>("/letters", { method: "POST", body: JSON.stringify(payload) });
      setInfo(`Issued ${created.refNo}.`);
      setRecipientName(""); setRecipientCnic(""); setDesignation(""); setSalary(""); setBullets("");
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
      await api(`/letters/${id}/revoke`, { method: "POST", body: JSON.stringify({ reason }) });
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    }
  };

  const preview = {
    refNo: "ASE-LTR-PREVIEW",
    dated: dated || new Date().toISOString().slice(0, 10),
    subject,
    recipientName: recipientName || "Recipient Name",
    recipientCnic: recipientCnic || null,
    designation: designation || null,
    salary: salary || null,
    body,
    bullets: bullets.split("\n").map((s) => s.trim()).filter(Boolean),
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F4B]">Offer / Employment Letters</h1>
          <p className="text-sm text-slate-500">Theme is fixed — Automation can only edit the labeled fields. Live preview on the right.</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-6 items-start">
          <form onSubmit={submit} className="bg-white border rounded-xl p-5 space-y-3">
            <Field label="Subject"><Input value={subject} onChange={(e) => setSubject(e.target.value)} required /></Field>
            <Field label="Recipient name"><Input value={recipientName} onChange={(e) => setRecipientName(e.target.value)} required /></Field>
            <Field label="CNIC (optional)"><Input value={recipientCnic} onChange={(e) => setRecipientCnic(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Designation"><Input value={designation} onChange={(e) => setDesignation(e.target.value)} /></Field>
              <Field label="Salary"><Input value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="Rs. 55,000/-" /></Field>
            </div>
            <Field label="Date">
              <Input type="date" value={dated} onChange={(e) => setDated(e.target.value)} />
            </Field>
            <Field label="Letter body (paragraphs separated by a blank line)">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={8}
                required
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </Field>
            <Field label="Bullet points (optional, one per line)">
              <textarea
                value={bullets}
                onChange={(e) => setBullets(e.target.value)}
                rows={4}
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </Field>
            <Button type="submit" variant="gradient" disabled={busy} className="w-full">
              {busy ? "Issuing…" : "Issue letter"}
            </Button>
          </form>

          <div className="bg-white border rounded-xl p-4 overflow-auto">
            <div className="text-xs text-slate-500 mb-2">Live preview (A4 portrait)</div>
            <div className="origin-top-left scale-[0.6] xl:scale-[0.75]" style={{ width: "210mm" }}>
              <LetterTemplate value={preview} />
            </div>
          </div>
        </div>

        <section className="bg-white border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b font-semibold text-slate-800">Issued letters ({list.length})</div>
          <table className="w-full text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="text-left px-4 py-2">Ref No</th>
                <th className="text-left px-4 py-2">Subject</th>
                <th className="text-left px-4 py-2">Recipient</th>
                <th className="text-left px-4 py-2">Dated</th>
                <th className="text-left px-4 py-2">Status</th>
                <th className="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-slate-500">No letters issued.</td></tr>}
              {list.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-4 py-2 font-mono">{l.refNo}</td>
                  <td className="px-4 py-2">{l.subject}</td>
                  <td className="px-4 py-2">{l.recipientName}</td>
                  <td className="px-4 py-2 text-xs text-slate-600">{new Date(l.dated).toLocaleDateString()}</td>
                  <td className="px-4 py-2">
                    <span className={`text-[11px] border rounded-full px-2 py-0.5 font-medium ${
                      l.status === "ISSUED" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}>{l.status}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Link href={`/letter/${l.id}`} className="text-xs text-[#1E3A8A] underline mr-3">View / Print</Link>
                    {l.status === "ISSUED" && <button onClick={() => revoke(l.id)} className="text-xs text-rose-700 underline">Revoke</button>}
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
