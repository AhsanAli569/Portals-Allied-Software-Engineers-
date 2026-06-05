"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { careerApi, CareerApiError, setApplicantToken } from "@/lib/career-client";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { Upload, FileText, CheckCircle2, Briefcase } from "lucide-react";

type Doc = { id: string; kind: string; fileName: string; size: number; createdAt: string };
type App = { id: string; type: string; position: string; status: string; createdAt: string };
type Me = {
  id: string;
  email: string;
  name: string;
  profileCompleted: boolean;
  address?: string;
  city?: string;
  country?: string;
  education?: string;
  skills?: string;
  bio?: string;
  documents: Doc[];
  applications: App[];
};

export default function CareerProfilePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = async () => {
    try {
      setMe(await careerApi<Me>("/career/me"));
    } catch (e) {
      if (e instanceof CareerApiError && e.status === 401) router.replace("/career/login");
      else setServerError(e instanceof Error ? e.message : "Failed to load");
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = async () => {
    try { await careerApi("/career/logout", { method: "POST" }); } finally {
      setApplicantToken(null);
      router.replace("/career");
    }
  };

  const saveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServerError(null);
    setInfo(null);
    setSaving(true);
    const form = new FormData(e.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      await careerApi("/career/profile", { method: "PATCH", body: JSON.stringify(body) });
      setInfo("Profile saved.");
      await load();
    } catch (err) {
      setServerError(err instanceof CareerApiError ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const uploadDoc = async (kind: "CV" | "CERTIFICATE", file: File) => {
    setUploading(true);
    setServerError(null);
    setInfo(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      await careerApi("/career/documents", { method: "POST", body: fd });
      setInfo(`${kind} uploaded.`);
      await load();
    } catch (err) {
      setServerError(err instanceof CareerApiError ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  if (!me) return <main className="p-8 text-slate-500">Loading…</main>;

  const hasCv = me.documents.some((d) => d.kind === "CV");

  return (
    <AuthShell hero={{ title: `Welcome, ${me.name}`, subtitle: me.email }}>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-[#0B1F4B]">Your Profile</h2>
          <Button variant="outline" size="sm" onClick={logout}>Logout</Button>
        </div>

        {info && (
          <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">{info}</div>
        )}
        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{serverError}</div>
        )}

        {/* Documents */}
        <section className="border rounded-xl p-4">
          <div className="font-semibold text-slate-800 flex items-center gap-2 mb-3">
            <FileText className="h-4 w-4" /> Documents
          </div>
          <div className="space-y-2 text-sm">
            <DocRow label="CV (required)" file={me.documents.find((d) => d.kind === "CV")} onUpload={(f) => uploadDoc("CV", f)} busy={uploading} required />
            <DocRow label="Certificate (optional)" file={me.documents.find((d) => d.kind === "CERTIFICATE")} onUpload={(f) => uploadDoc("CERTIFICATE", f)} busy={uploading} />
          </div>
        </section>

        {/* Profile fields */}
        <form onSubmit={saveProfile} className="border rounded-xl p-4 space-y-3">
          <div className="font-semibold text-slate-800 mb-1">Profile details</div>
          <Field label="Address"><Input name="address" defaultValue={me.address ?? ""} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City"><Input name="city" defaultValue={me.city ?? ""} /></Field>
            <Field label="Country"><Input name="country" defaultValue={me.country ?? ""} /></Field>
          </div>
          <Field label="Education">
            <textarea
              name="education"
              defaultValue={me.education ?? ""}
              rows={3}
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </Field>
          <Field label="Skills">
            <textarea
              name="skills"
              defaultValue={me.skills ?? ""}
              rows={2}
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </Field>
          <Field label="Bio">
            <textarea
              name="bio"
              defaultValue={me.bio ?? ""}
              rows={3}
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </Field>
          <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={saving}>
            {saving ? "Saving..." : "Save profile"}
          </Button>
        </form>

        {/* Apply */}
        <section className="border rounded-xl p-4">
          <div className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
            <Briefcase className="h-4 w-4" /> Apply for a position
          </div>
          {!hasCv ? (
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              Please upload your CV before applying.
            </p>
          ) : (
            <div className="flex gap-2">
              <Link href="/career/apply/INTERN" className="flex-1">
                <Button variant="outline" className="w-full">Apply as Intern</Button>
              </Link>
              <Link href="/career/apply/EMPLOYEE" className="flex-1">
                <Button variant="outline" className="w-full">Apply as Employee</Button>
              </Link>
            </div>
          )}
        </section>

        {/* Applications */}
        <section className="border rounded-xl p-4">
          <div className="font-semibold text-slate-800 mb-2">Your applications</div>
          {me.applications.length === 0 ? (
            <p className="text-sm text-slate-500">No applications yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {me.applications.map((a) => (
                <li key={a.id} className="border rounded-md px-3 py-2 flex items-center justify-between">
                  <div>
                    <div className="font-medium">{a.position}</div>
                    <div className="text-xs text-slate-500">{a.type} · {new Date(a.createdAt).toLocaleDateString()}</div>
                  </div>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AuthShell>
  );
}

function DocRow({
  label, file, onUpload, busy, required,
}: {
  label: string;
  file?: Doc;
  onUpload: (f: File) => void;
  busy: boolean;
  required?: boolean;
}) {
  return (
    <div className="flex items-center justify-between border rounded-md px-3 py-2">
      <div className="flex items-center gap-2">
        {file ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Upload className="h-4 w-4 text-slate-400" />}
        <div>
          <div className="font-medium text-slate-800">{label}</div>
          <div className="text-xs text-slate-500">
            {file ? `${file.fileName} · ${(file.size / 1024).toFixed(1)} KB` : required ? "Not uploaded yet" : "Optional"}
          </div>
        </div>
      </div>
      <label className="cursor-pointer text-sm text-blue-600 hover:underline">
        {file ? "Replace" : "Upload"}
        <input
          type="file"
          className="hidden"
          accept=".pdf,.png,.jpg,.jpeg"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUpload(f);
            e.currentTarget.value = "";
          }}
        />
      </label>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    SUBMITTED: "bg-blue-50 text-blue-700 border-blue-200",
    UNDER_REVIEW: "bg-amber-50 text-amber-700 border-amber-200",
    SHORTLISTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    INTERVIEW_SCHEDULED: "bg-violet-50 text-violet-700 border-violet-200",
    REJECTED: "bg-red-50 text-red-700 border-red-200",
    HIRED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  return (
    <span className={`text-[11px] border rounded-full px-2 py-0.5 ${cls[status] ?? "bg-slate-50 text-slate-700 border-slate-200"}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
