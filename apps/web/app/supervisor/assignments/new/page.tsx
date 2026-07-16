"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Intern = {
  id: string;
  rollNumber: string;
  firstName: string;
  lastName: string;
  email: string;
};

export default function NewAssignmentPage() {
  const router = useRouter();
  const [interns, setInterns] = useState<Intern[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [audience, setAudience] = useState<"INTERN_INDIVIDUAL" | "INTERN_GROUP" | "ALL_INTERNS">("INTERN_GROUP");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [maxMarks, setMaxMarks] = useState(100);
  const [dueAt, setDueAt] = useState("");
  const [publishNow, setPublishNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ intern: Intern }[]>("/supervisions/mine")
      .then((rows) => setInterns(rows.map((r: any) => r.intern)))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Failed to load interns");
      });
  }, [router]);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body: any = {
        title,
        description,
        audience,
        maxMarks,
        dueAt,
        publishNow,
      };
      if (audience !== "ALL_INTERNS") body.internIds = Array.from(selected);
      await api("/assignments", { method: "POST", body: JSON.stringify(body) });
      router.push("/supervisor/assignments");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <form onSubmit={submit} className="max-w-3xl mx-auto px-6 py-8 space-y-4">
        <div>
          <button type="button" onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">&larr; Back</button>
          <h1 className="text-2xl font-bold text-[#0B1F4B] mt-1">New Assignment</h1>
        </div>

        <div className="bg-white border rounded-xl p-5 space-y-4">
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} /></Field>
          <Field label="Description">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              required
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Max marks">
              <Input type="number" min={1} step="0.01" value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} />
            </Field>
            <Field label="Due at">
              <Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} required />
            </Field>
          </div>
          <Field label="Audience">
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as any)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="INTERN_INDIVIDUAL">Single intern</option>
              <option value="INTERN_GROUP">Selected group</option>
              <option value="ALL_INTERNS">All my interns</option>
            </select>
          </Field>

          {audience !== "ALL_INTERNS" && (
            <Field label={`Select interns (${selected.size})`}>
              <div className="border rounded-md max-h-64 overflow-y-auto divide-y">
                {interns.length === 0 && <div className="p-3 text-sm text-slate-500">No interns assigned to you.</div>}
                {interns.map((i) => (
                  <label key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={selected.has(i.id)}
                      onChange={() => toggle(i.id)}
                      disabled={audience === "INTERN_INDIVIDUAL" && selected.size >= 1 && !selected.has(i.id)}
                    />
                    <div>
                      <div className="font-medium">{i.firstName} {i.lastName} <span className="text-xs text-slate-500 ml-1">{i.rollNumber}</span></div>
                      <div className="text-xs text-slate-500">{i.email}</div>
                    </div>
                  </label>
                ))}
              </div>
            </Field>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
            Publish immediately (otherwise saved as DRAFT)
          </label>

          {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
            <Button type="submit" variant="gradient" disabled={busy}>{busy ? "Creating..." : "Create"}</Button>
          </div>
        </div>
      </form>
    </main>
  );
}
