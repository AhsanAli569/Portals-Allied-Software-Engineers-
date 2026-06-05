"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError, getAccessToken } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Doc = { id: string; kind: string; fileName: string; size: number; mimeType: string };
type Detail = {
  id: string;
  type: "INTERN" | "EMPLOYEE";
  position: string;
  status: string;
  coverLetter?: string | null;
  interviewAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  applicant: {
    id: string;
    name: string;
    email: string;
    mobile: string;
    cnic: string;
    fatherName: string;
    dob: string;
    address?: string | null;
    city?: string | null;
    country?: string | null;
    education?: string | null;
    skills?: string | null;
    bio?: string | null;
    documents: Doc[];
  };
};

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export default function ApplicantDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [app, setApp] = useState<Detail | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hire, setHire] = useState({
    programTrack: "",
    startDate: "",
    endDate: "",
    designation: "",
    department: "",
    joinedAt: "",
  });
  const [hireResult, setHireResult] = useState<any | null>(null);
  const [interviewAt, setInterviewAt] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const load = async () => {
    try {
      setApp(await api<Detail>(`/admin/applicants/${id}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setError(e instanceof Error ? e.message : "Failed");
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const updateStatus = async (status: "UNDER_REVIEW" | "SHORTLISTED" | "REJECTED") => {
    setBusy(true); setError(null); setInfo(null);
    try {
      await api(`/admin/applicants/${id}`, { method: "PATCH", body: JSON.stringify({ status, reviewNote: reviewNote || undefined }) });
      setInfo(`Status set to ${status.replace(/_/g, " ")}.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally { setBusy(false); }
  };

  const scheduleInterview = async () => {
    if (!interviewAt) return;
    setBusy(true); setError(null); setInfo(null);
    try {
      await api(`/admin/applicants/${id}/schedule-interview`, {
        method: "POST",
        body: JSON.stringify({ interviewAt, reviewNote: reviewNote || undefined }),
      });
      setInfo("Interview scheduled and emailed to applicant.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally { setBusy(false); }
  };

  const doHire = async () => {
    setBusy(true); setError(null); setInfo(null); setHireResult(null);
    try {
      const body =
        app!.type === "INTERN"
          ? {
              programTrack: hire.programTrack,
              startDate: hire.startDate,
              endDate: hire.endDate || undefined,
            }
          : {
              designation: hire.designation,
              department: hire.department,
              joinedAt: hire.joinedAt,
            };
      const res = await api(`/admin/applicants/${id}/hire`, { method: "POST", body: JSON.stringify(body) });
      setHireResult(res);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally { setBusy(false); }
  };

  const openCv = (doc: Doc) => {
    const token = getAccessToken();
    // Embed token via temporary fetch + blob URL (Authorization header isn't possible on simple anchor)
    fetch(`${API}/admin/applicants/${id}/documents/${doc.id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("Failed to load document");
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        window.open(url, "_blank");
      })
      .catch((e) => setError(e.message));
  };

  if (!app) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PortalHeader />
        <div className="max-w-4xl mx-auto px-6 py-8 text-slate-500">Loading…</div>
      </main>
    );
  }

  const a = app.applicant;

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <div>
          <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">&larr; Back</button>
          <h1 className="text-2xl font-bold text-[#0B1F4B] mt-1">{a.name}</h1>
          <p className="text-sm text-slate-500">{app.type} · Applied for <b>{app.position}</b> · {new Date(app.createdAt).toLocaleString()}</p>
        </div>

        {info && <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>}
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold mb-3 text-slate-800">Applicant Information</div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <KV k="Email" v={a.email} />
            <KV k="Mobile" v={a.mobile} />
            <KV k="Father Name" v={a.fatherName} />
            <KV k="CNIC" v={a.cnic} />
            <KV k="DOB" v={new Date(a.dob).toLocaleDateString()} />
            <KV k="City" v={`${a.city ?? "—"}${a.country ? `, ${a.country}` : ""}`} />
          </div>
          {a.bio && <div className="mt-3 text-sm"><div className="font-semibold text-slate-700">Bio</div><div className="text-slate-600 whitespace-pre-wrap">{a.bio}</div></div>}
          {a.education && <div className="mt-3 text-sm"><div className="font-semibold text-slate-700">Education</div><div className="text-slate-600 whitespace-pre-wrap">{a.education}</div></div>}
          {a.skills && <div className="mt-3 text-sm"><div className="font-semibold text-slate-700">Skills</div><div className="text-slate-600 whitespace-pre-wrap">{a.skills}</div></div>}
          {app.coverLetter && <div className="mt-3 text-sm"><div className="font-semibold text-slate-700">Cover Letter</div><div className="text-slate-600 whitespace-pre-wrap">{app.coverLetter}</div></div>}
        </section>

        <section className="bg-white border rounded-xl p-5">
          <div className="font-semibold mb-3 text-slate-800">Documents</div>
          {a.documents.length === 0 ? (
            <p className="text-sm text-slate-500">No documents uploaded.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {a.documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between border rounded-md px-3 py-2">
                  <div>
                    <div className="font-medium">{d.kind} — {d.fileName}</div>
                    <div className="text-xs text-slate-500">{(d.size / 1024).toFixed(1)} KB · {d.mimeType}</div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openCv(d)}>Open</Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {app.status !== "HIRED" && (
          <>
            <section className="bg-white border rounded-xl p-5 space-y-3">
              <div className="font-semibold text-slate-800">Review</div>
              <Field label="Review note (optional)">
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  rows={2}
                  className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => updateStatus("UNDER_REVIEW")} variant="outline" disabled={busy}>Mark Under Review</Button>
                <Button onClick={() => updateStatus("SHORTLISTED")} variant="outline" disabled={busy}>Shortlist</Button>
                <Button onClick={() => updateStatus("REJECTED")} variant="destructive" disabled={busy}>Reject</Button>
              </div>
            </section>

            <section className="bg-white border rounded-xl p-5 space-y-3">
              <div className="font-semibold text-slate-800">Schedule Interview</div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="When">
                  <Input type="datetime-local" value={interviewAt} onChange={(e) => setInterviewAt(e.target.value)} />
                </Field>
              </div>
              <Button onClick={scheduleInterview} variant="gradient" disabled={busy || !interviewAt}>Schedule & Email</Button>
              {app.interviewAt && <p className="text-xs text-slate-500">Currently scheduled: {new Date(app.interviewAt).toLocaleString()}</p>}
            </section>

            <section className="bg-white border rounded-xl p-5 space-y-3">
              <div className="font-semibold text-slate-800">Hire ({app.type})</div>
              {app.type === "INTERN" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Program / Track">
                    <Input value={hire.programTrack} onChange={(e) => setHire({ ...hire, programTrack: e.target.value })} />
                  </Field>
                  <Field label="Start date">
                    <Input type="date" value={hire.startDate} onChange={(e) => setHire({ ...hire, startDate: e.target.value })} />
                  </Field>
                  <Field label="End date (optional)">
                    <Input type="date" value={hire.endDate} onChange={(e) => setHire({ ...hire, endDate: e.target.value })} />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Designation">
                    <Input value={hire.designation} onChange={(e) => setHire({ ...hire, designation: e.target.value })} />
                  </Field>
                  <Field label="Department">
                    <Input value={hire.department} onChange={(e) => setHire({ ...hire, department: e.target.value })} />
                  </Field>
                  <Field label="Joined at">
                    <Input type="date" value={hire.joinedAt} onChange={(e) => setHire({ ...hire, joinedAt: e.target.value })} />
                  </Field>
                </div>
              )}
              <Button onClick={doHire} variant="gradient" disabled={busy}>Hire & Create Account</Button>
              {hireResult && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-md p-3 text-sm mt-2">
                  <div className="font-semibold text-emerald-900">Account created</div>
                  <div className="text-emerald-900">Email: <b>{hireResult.user.email}</b></div>
                  <div className="text-emerald-900">Role: <b>{hireResult.user.role}</b></div>
                  {hireResult.internProfile?.rollNumber && <div className="text-emerald-900">Roll #: <b>{hireResult.internProfile.rollNumber}</b></div>}
                  {hireResult.employeeProfile?.employeeId && <div className="text-emerald-900">Employee ID: <b>{hireResult.employeeProfile.employeeId}</b></div>}
                  <div className="mt-1 text-emerald-900">Temp password: <code className="bg-white px-2 py-0.5 rounded border">{hireResult.tempPassword}</code></div>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{k}</div>
      <div className="text-slate-800">{v}</div>
    </div>
  );
}
