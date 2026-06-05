"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ApplicantRegisterSchema, type ApplicantRegisterInput } from "@portals/shared";
import { careerApi, CareerApiError } from "@/lib/career-client";
import { AuthShell } from "@/components/brand/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";

export default function CareerRegisterPage() {
  return (
    <Suspense fallback={null}>
      <CareerRegisterInner />
    </Suspense>
  );
}

function CareerRegisterInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const intendedType = sp.get("type") === "EMPLOYEE" ? "EMPLOYEE" : "INTERN";
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ApplicantRegisterInput>({ resolver: zodResolver(ApplicantRegisterSchema) });

  const onSubmit = async (v: ApplicantRegisterInput) => {
    setServerError(null);
    try {
      await careerApi("/career/register", {
        method: "POST",
        body: JSON.stringify(v),
      });
      router.push(`/career/verify-otp?email=${encodeURIComponent(v.email)}&type=${intendedType}`);
    } catch (e) {
      setServerError(e instanceof CareerApiError ? e.message : "Registration failed");
    }
  };

  return (
    <AuthShell
      hero={{
        title: intendedType === "EMPLOYEE" ? "Apply as Employee" : "Apply as Intern",
        subtitle: "Create your applicant account",
      }}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Create Account</h2>

        <Field label="Full Name" error={errors.name?.message}>
          <Input {...register("name")} placeholder="Your full name" />
        </Field>
        <Field label="Father Name" error={errors.fatherName?.message}>
          <Input {...register("fatherName")} placeholder="Father's full name" />
        </Field>
        <Field label="CNIC" error={errors.cnic?.message}>
          <Input {...register("cnic")} placeholder="35202-1234567-1" />
        </Field>
        <Field label="Date of Birth" error={errors.dob?.message as string | undefined}>
          <Input type="date" {...register("dob")} />
        </Field>
        <Field label="Mobile" error={errors.mobile?.message}>
          <Input {...register("mobile")} placeholder="+923001234567" />
        </Field>
        <Field label="Email" error={errors.email?.message}>
          <Input type="email" {...register("email")} placeholder="you@example.com" />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <Input type="password" {...register("password")} placeholder="Min 8 characters" />
        </Field>

        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {serverError}
          </div>
        )}

        <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Creating..." : "Create Account & Send OTP"}
        </Button>

        <p className="text-center text-xs text-slate-500 pt-2">
          We'll send a 6-digit code to your email to verify it.
        </p>
      </form>
    </AuthShell>
  );
}
