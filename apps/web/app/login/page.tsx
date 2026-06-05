"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoginSchema, type LoginInput } from "@portals/shared";
import { api, setAccessToken, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input, Field } from "@/components/ui/input";
import { AuthShell } from "@/components/brand/auth-shell";
import { User, Lock, LogIn } from "lucide-react";

// All internal roles land on the unified dashboard, which renders the
// role-appropriate module tiles. The intern portal stays bespoke so interns
// see a focused single-page UI instead of an admin grid.
const ROLE_HOME: Record<string, string> = {
  CEO: "/dashboard",
  DIRECTOR: "/dashboard",
  ADMIN_HR: "/dashboard",
  AUTOMATION: "/dashboard",
  SUPERVISOR: "/dashboard",
  INTERN: "/intern",
};

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(LoginSchema) });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const res = await api<{
        accessToken: string;
        user: { id: string; email: string; role: string; mustChangePassword: boolean };
      }>("/auth/login", { method: "POST", body: JSON.stringify(values) });
      setAccessToken(res.accessToken);
      if (res.user.mustChangePassword) {
        router.push("/change-password");
        return;
      }
      router.push(ROLE_HOME[res.user.role] ?? "/dashboard");
    } catch (err) {
      if (err instanceof ApiError) setServerError(err.message);
      else setServerError("Login failed");
    }
  };

  return (
    <AuthShell
      hero={{
        title: "Allied Software Engineers Portal",
        subtitle: "CEO • Admin • Employee • Intern Management System",
      }}
      intro={{
        title: "Integrated Management Portal",
        body:
          "Comprehensive platform for managing CEO operations, administrative tasks, employee supervision, and intern development with attendance tracking, task management, and performance evaluation.",
        bullets: [
          "Please utilize your Username and Password provided by the administrator.",
          "For technical queries, please contact the system administrator.",
          "Access is role-based: Admin, Employee, Intern, and CEO portals.",
        ],
      }}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Login Your Account</h2>
          <p className="text-sm text-slate-500">Enter your credentials to access the portal</p>
        </div>

        <Field label="User Name" error={errors.email?.message}>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              type="email"
              autoComplete="email"
              placeholder="Enter User Name"
              className="pl-9"
              {...register("email")}
            />
          </div>
        </Field>

        <Field label="Password" error={errors.password?.message}>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Enter Password"
              className="pl-9"
              {...register("password")}
            />
          </div>
        </Field>

        {serverError && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {serverError}
          </div>
        )}

        <Button
          type="submit"
          variant="gradient"
          size="lg"
          className="w-full gap-2"
          disabled={isSubmitting}
        >
          <LogIn className="h-4 w-4" />
          {isSubmitting ? "Signing in..." : "Login"}
        </Button>

        <p className="text-center text-[11px] text-slate-500 border-t pt-3">
          <span className="font-semibold text-slate-700">Note:</span> Use credentials provided
          by your administrator.
        </p>
      </form>
    </AuthShell>
  );
}
