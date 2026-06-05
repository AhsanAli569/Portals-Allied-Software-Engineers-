"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CreateUserSchema,
  type CreateUserInput,
  Roles,
} from "@portals/shared";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input, Field, Label } from "@/components/ui/input";
import { PortalHeader } from "@/components/brand/portal-header";

type CreatedResult = {
  user: { id: string; email: string; role: string };
  internProfile?: { rollNumber: string } | null;
  employeeProfile?: { employeeId: string } | null;
  tempPassword: string;
};

// Always-creatable roles (HR / non-CEO actors).
const HR_CREATABLE_ROLES = Roles.filter(
  (r) => r !== "APPLICANT" && r !== "CEO" && r !== "DIRECTOR",
);
// CEO additionally has authority to mint additional CEO and DIRECTOR
// accounts. APPLICANT remains career-portal only.
const CEO_CREATABLE_ROLES = Roles.filter((r) => r !== "APPLICANT");

export default function NewUserPage() {
  const [role, setRole] = useState<string>("INTERN");
  const [actorRole, setActorRole] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedResult | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    api<{ role: string }>("/auth/me")
      .then((u) => setActorRole(u.role))
      .catch(() => setActorRole(null));
  }, []);

  const creatableRoles =
    actorRole === "CEO" ? CEO_CREATABLE_ROLES : HR_CREATABLE_ROLES;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    getValues,
  } = useForm<CreateUserInput>({
    resolver: zodResolver(CreateUserSchema),
    defaultValues: { role: "INTERN" } as any,
  });

  const onSubmit = async (values: CreateUserInput) => {
    setServerError(null);
    setResult(null);
    try {
      const res = await api<CreatedResult>("/admin/users", {
        method: "POST",
        body: JSON.stringify(values),
      });
      setResult(res);
      reset();
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : "Failed to create user");
    }
  };

  return (
    <main className="min-h-screen bg-slate-50">
      <PortalHeader />
      <div className="max-w-2xl mx-auto px-6 py-8">
        <h1 className="text-2xl font-bold text-[#0B1F4B]">Create User</h1>
        <p className="text-sm text-slate-500 mb-6">
          Admin/HR onboarding. Auto-generates roll number (interns) or employee ID.
        </p>

        {result && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-md p-4 mb-6 text-sm">
            <div className="font-semibold text-emerald-900">User created</div>
            <div className="mt-1 text-emerald-900">Email: <b>{result.user.email}</b></div>
            <div className="text-emerald-900">Role: <b>{result.user.role}</b></div>
            {result.internProfile?.rollNumber && (
              <div className="text-emerald-900">Roll #: <b>{result.internProfile.rollNumber}</b></div>
            )}
            {result.employeeProfile?.employeeId && (
              <div className="text-emerald-900">Employee ID: <b>{result.employeeProfile.employeeId}</b></div>
            )}
            <div className="mt-2 text-emerald-900">
              Temp password (shown once): <code className="bg-white px-2 py-0.5 rounded border">{result.tempPassword}</code>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="bg-white border rounded-2xl p-6 space-y-4"
        >
          <Field label="Role" error={errors.role?.message as string | undefined}>
            <select
              {...register("role")}
              onChange={(e) => setRole(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {creatableRoles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email" error={errors.email?.message}>
              <Input type="email" {...register("email")} />
            </Field>
            <Field label="Mobile" error={errors.mobile?.message}>
              <Input {...register("mobile")} placeholder="+923001234567" />
            </Field>
            <Field label="First name" error={errors.firstName?.message}>
              <Input {...register("firstName")} />
            </Field>
            <Field label="Last name" error={errors.lastName?.message}>
              <Input {...register("lastName")} />
            </Field>
            <Field label="Father name" error={errors.fatherName?.message}>
              <Input {...register("fatherName")} />
            </Field>
            <Field label="CNIC" error={errors.cnic?.message}>
              <Input {...register("cnic")} placeholder="35202-1234567-1" />
            </Field>
            <Field label="Date of birth" error={errors.dob?.message as string | undefined}>
              <Input type="date" {...register("dob")} />
            </Field>
          </div>

          {role === "INTERN" ? (
            <div className="space-y-3">
              <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                Internship session is fixed at <b>8 weeks</b>. End date auto-fills to
                <code className="px-1">start + 56 days</code> when you pick a start date.
                Attendance % and final evaluation are calculated within this window.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Program / Track" error={(errors as any).programTrack?.message}>
                  <Input {...register("programTrack" as any)} />
                </Field>
                <Field label="Start date *" error={(errors as any).startDate?.message}>
                  <Input
                    type="date"
                    required
                    min="2000-01-01"
                    max="2100-12-31"
                    {...register("startDate" as any, {
                      onChange: (e) => {
                        const v = e.target.value; // "YYYY-MM-DD" or ""
                        if (!v) return;
                        // Skip mid-typing values (browser fires onChange as the
                        // user types each digit, producing bogus years like 0002).
                        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
                        if (!m) return;
                        const year = Number(m[1]);
                        if (year < 2000 || year > 2100) return;
                        // Build the date in local time so the date-only string
                        // round-trips without timezone shifts.
                        const start = new Date(year, Number(m[2]) - 1, Number(m[3]));
                        if (Number.isNaN(start.getTime())) return;
                        const end = new Date(start);
                        end.setDate(end.getDate() + 56); // 8 weeks
                        const iso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
                        // Only auto-fill if HR hasn't manually typed something.
                        const current = (getValues() as any).endDate;
                        if (!current) {
                          setValue("endDate" as any, iso, {
                            shouldValidate: true,
                            shouldDirty: true,
                          });
                        }
                      },
                    })}
                  />
                </Field>
                <Field label="End date * (8 weeks)" error={(errors as any).endDate?.message}>
                  <Input
                    type="date"
                    required
                    min="2000-01-01"
                    max="2100-12-31"
                    {...register("endDate" as any)}
                  />
                </Field>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Designation" error={(errors as any).designation?.message}>
                <Input {...register("designation" as any)} />
              </Field>
              <Field label="Department" error={(errors as any).department?.message}>
                <Input {...register("department" as any)} />
              </Field>
              <Field label="Joined at" error={(errors as any).joinedAt?.message}>
                <Input type="date" {...register("joinedAt" as any)} />
              </Field>
            </div>
          )}

          {serverError && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {serverError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create user"}
            </Button>
          </div>
          <Label>
            <span className="text-xs text-slate-500">
              A temporary password will be shown once after creation. The user will be required to change it on first login.
            </span>
          </Label>
        </form>
      </div>
    </main>
  );
}
