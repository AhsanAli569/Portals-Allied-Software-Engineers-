import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/brand/auth-shell";
import { LogIn, Briefcase } from "lucide-react";

export default function HomePage() {
  return (
    <AuthShell
      hero={{
        title: "Allied Software Engineers Portal",
        subtitle: "CEO • Admin • Employee • Intern Management System",
      }}
    >
      <div className="space-y-4 text-center">
        <h2 className="text-2xl font-extrabold text-[#0B1F4B]">Welcome</h2>
        <p className="text-sm text-slate-500">Choose how you want to continue</p>
        <div className="flex flex-col gap-3 pt-2">
          <Link href="/login">
            <Button variant="gradient" size="lg" className="w-full gap-2">
              <LogIn className="h-4 w-4" /> Login to Portal
            </Button>
          </Link>
          <Link href="/career">
            <Button variant="outline" size="lg" className="w-full gap-2">
              <Briefcase className="h-4 w-4" /> Career Portal
            </Button>
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
