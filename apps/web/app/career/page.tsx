import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/brand/auth-shell";
import { LogIn, GraduationCap, Briefcase } from "lucide-react";

export default function CareerHome() {
  return (
    <AuthShell
      hero={{
        title: "Career Portal",
        subtitle: "Join Allied Software Engineers as an Intern or Employee",
      }}
    >
      <div className="space-y-4 text-center">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Welcome</h2>
        <p className="text-sm text-slate-500">
          Sign in to continue your application, or create a new account to apply.
        </p>
        <div className="flex flex-col gap-3 pt-2">
          <Link href="/career/login">
            <Button variant="gradient" size="lg" className="w-full gap-2">
              <LogIn className="h-4 w-4" /> Login
            </Button>
          </Link>
          <Link href="/career/register?type=INTERN">
            <Button variant="outline" size="lg" className="w-full gap-2">
              <GraduationCap className="h-4 w-4" /> Apply as Intern
            </Button>
          </Link>
          <Link href="/career/register?type=EMPLOYEE">
            <Button variant="outline" size="lg" className="w-full gap-2">
              <Briefcase className="h-4 w-4" /> Apply as Employee
            </Button>
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
