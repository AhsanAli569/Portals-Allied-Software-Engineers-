"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { careerApi, CareerApiError } from "@/lib/career-client";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";

type Position = { code: string; title: string; type: "INTERN" | "EMPLOYEE" };

export default function ApplyPage() {
  const router = useRouter();
  const params = useParams<{ type: string }>();
  const type = params.type === "EMPLOYEE" ? "EMPLOYEE" : "INTERN";

  const [positions, setPositions] = useState<Position[]>([]);
  const [position, setPosition] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    careerApi<Position[]>("/career/positions")
      .then((all) => setPositions(all.filter((p) => p.type === type)))
      .catch((e) => {
        if (e instanceof CareerApiError && e.status === 401) router.replace("/career/login");
      });
  }, [router, type]);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setServerError(null);
    setSubmitting(true);
    try {
      await careerApi("/career/applications", {
        method: "POST",
        body: JSON.stringify({ type, position, coverLetter: coverLetter || undefined }),
      });
      setDone(true);
    } catch (err) {
      setServerError(err instanceof CareerApiError ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell hero={{ title: `Apply as ${type === "INTERN" ? "Intern" : "Employee"}` }}>
      {done ? (
        <div className="space-y-4 text-center">
          <h2 className="text-2xl font-extrabold text-emerald-700">Application Received</h2>
          <p className="text-sm text-slate-600">
            Thank you for applying at Allied Software Engineers. Your application has been received and is under review.
            A confirmation email has been sent.
          </p>
          <Button onClick={() => router.push("/career/profile")} variant="gradient" className="w-full">
            Back to profile
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Application</h2>
          <Field label="Position">
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select a position</option>
              {positions.map((p) => (
                <option key={p.code} value={p.title}>{p.title}</option>
              ))}
            </select>
          </Field>
          <Field label="Cover letter (optional)">
            <textarea
              value={coverLetter}
              onChange={(e) => setCoverLetter(e.target.value)}
              rows={6}
              className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              placeholder="Tell us why you're a great fit..."
            />
          </Field>
          {serverError && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {serverError}
            </div>
          )}
          <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={submitting || !position}>
            {submitting ? "Submitting..." : "Submit application"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
