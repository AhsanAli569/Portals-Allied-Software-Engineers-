"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ApplicantLoginSchema } from "@portals/shared";
import { careerApi, CareerApiError, setApplicantToken } from "@/lib/career-client";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

type Form = { email: string; password: string };

export default function CareerLoginPage() {
  return (
    <Suspense fallback={null}>
      <CareerLoginInner />
    </Suspense>
  );
}

function CareerLoginInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const prefillEmail = sp.get("email") ?? "";
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    resolver: zodResolver(ApplicantLoginSchema),
    defaultValues: { email: prefillEmail, password: "" },
  });

  const onSubmit = async (v: Form) => {
    setServerError(null);
    try {
      const res = await careerApi<{ accessToken: string; applicant: { id: string; profileCompleted: boolean } }>(
        "/career/login",
        { method: "POST", body: JSON.stringify(v) },
      );
      setApplicantToken(res.accessToken);
      router.push(res.applicant.profileCompleted ? "/career/profile" : "/career/profile");
    } catch (e) {
      setServerError(e instanceof CareerApiError ? e.message : "Login failed");
    }
  };

  return (
    <AuthShell hero={{ title: "Applicant Login", subtitle: "Continue your application" }}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Login</h2>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" {...register("email")} />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <Input type="password" {...register("password")} />
        </Field>
        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {serverError}
          </div>
        )}
        <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Signing in..." : "Login"}
        </Button>
      </form>
    </AuthShell>
  );
}
