"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChangePasswordSchema, type ChangePasswordInput } from "@portals/shared";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { AuthShell } from "@/components/brand/auth-shell";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(ChangePasswordSchema) });

  const onSubmit = async (values: ChangePasswordInput) => {
    setServerError(null);
    try {
      await api("/auth/change-password", {
        method: "POST",
        body: JSON.stringify(values),
      });
      router.replace("/dashboard");
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : "Failed");
    }
  };

  return (
    <AuthShell hero={{ title: "Change Password", subtitle: "Set a new password to continue" }}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Update your password</h2>
        <Field label="Current password" error={errors.currentPassword?.message}>
          <Input type="password" {...register("currentPassword")} />
        </Field>
        <Field label="New password" error={errors.newPassword?.message}>
          <Input type="password" {...register("newPassword")} />
        </Field>
        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {serverError}
          </div>
        )}
        <Button type="submit" variant="gradient" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Updating..." : "Update password"}
        </Button>
      </form>
    </AuthShell>
  );
}
