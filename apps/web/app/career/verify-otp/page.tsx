"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { careerApi, CareerApiError } from "@/lib/career-client";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={null}>
      <VerifyOtpInner />
    </Suspense>
  );
}

function VerifyOtpInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const email = sp.get("email") ?? "";
  const type = sp.get("type") === "EMPLOYEE" ? "EMPLOYEE" : "INTERN";
  const [code, setCode] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const verify = async () => {
    setServerError(null);
    setSubmitting(true);
    try {
      await careerApi("/career/otp/verify", {
        method: "POST",
        body: JSON.stringify({ email, code }),
      });
      router.push(`/career/login?email=${encodeURIComponent(email)}&type=${type}`);
    } catch (e) {
      setServerError(e instanceof CareerApiError ? e.message : "Invalid code");
    } finally {
      setSubmitting(false);
    }
  };

  const resend = async () => {
    setServerError(null);
    setInfo(null);
    try {
      await careerApi("/career/otp/resend", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setInfo("A new code has been sent to your email.");
    } catch (e) {
      setServerError(e instanceof CareerApiError ? e.message : "Could not resend");
    }
  };

  return (
    <AuthShell hero={{ title: "Verify Your Email", subtitle: `Code sent to ${email || "your email"}` }}>
      <div className="space-y-4">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Enter Code</h2>
        <p className="text-sm text-slate-500">Check your inbox for a 6-digit code. It expires in 10 minutes.</p>

        <Field label="6-digit code">
          <Input
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="123456"
            className="tracking-widest text-center text-lg font-bold"
          />
        </Field>

        {info && (
          <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {info}
          </div>
        )}
        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {serverError}
          </div>
        )}

        <Button onClick={verify} variant="gradient" size="lg" className="w-full" disabled={submitting || code.length !== 6}>
          {submitting ? "Verifying..." : "Verify"}
        </Button>
        <Button onClick={resend} variant="outline" className="w-full">
          Resend code
        </Button>
      </div>
    </AuthShell>
  );
}
