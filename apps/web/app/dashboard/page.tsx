"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  User as UserIcon,
  Inbox,
  Megaphone,
  ListTodo,
  BarChart3,
  UserPlus,
  Users,
  Briefcase,
  Network,
  ClipboardList,
  CalendarCheck2,
  CalendarClock,
  Presentation,
  Award,
  FileText,
  Trophy,
  GraduationCap,
  ClipboardCheck,
  type LucideIcon,
} from "lucide-react";
import { api, setAccessToken, ApiError } from "@/lib/api-client";
import { PortalHeader } from "@/components/brand/portal-header";
import { PinnedBanner } from "@/components/announcements/PinnedBanner";

type Me = {
  id: string;
  email: string;
  fullName?: string | null;
  role: string;
  mustChangePassword: boolean;
  permissions: string[];
};

export default function DashboardPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Me>("/auth/me")
      .then(setMe)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e?.message ?? "Failed to load");
      });
  }, [router]);

  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      router.replace("/login");
    }
  };

  if (error) return <main className="p-8 text-red-600">{error}</main>;
  if (!me) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <div className="h-5 w-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
          Loading…
        </div>
      </main>
    );
  }

  type Tile = {
    title: string;
    desc: string;
    href?: string;
    icon: LucideIcon;
    /** tailwind colour pair: text + ring/bg tints */
    accent: "blue" | "violet" | "emerald" | "amber" | "rose" | "cyan" | "indigo" | "slate";
  };

  const has = (p: string) => me.permissions.includes(p);
  const isSupervisor = me.role === "SUPERVISOR";
  const tiles: Tile[] = [
    { title: "Inbox", desc: "Notifications & live updates", href: "/inbox", icon: Inbox, accent: "blue" },
    {
      title: "Announcements",
      desc: "Org-wide & role-scoped messages",
      href: "/announcements",
      icon: Megaphone,
      accent: "amber",
    },
    { title: "Tasks", desc: "Cross-team task board", href: "/tasks", icon: ListTodo, accent: "violet" },
    has("analytics:read_scoped") && {
      title: "Analytics",
      desc: "Org KPIs, throughput & distributions",
      href: "/analytics",
      icon: BarChart3,
      accent: "cyan",
    },
    has("user:create") && {
      title: "Create User",
      desc: "HR: onboard intern or employee",
      href: "/admin/users/new",
      icon: UserPlus,
      accent: "emerald",
    },
    has("user:read") && {
      title: "Users",
      desc: "Directory of accounts",
      href: "/admin/users",
      icon: Users,
      accent: "indigo",
    },
    has("applicant:read") && {
      title: "Applicants",
      desc: "Career portal pipeline",
      href: "/admin/applicants",
      icon: Briefcase,
      accent: "blue",
    },
    has("supervision:assign") && {
      title: "Supervisions",
      desc: "Assign supervisors to interns",
      href: "/director/supervisions",
      icon: Network,
      accent: "violet",
    },
    has("assignment:create") && {
      title: "Assignments",
      desc: "Create, publish & grade",
      href: "/supervisor/assignments",
      icon: ClipboardList,
      accent: "emerald",
    },
    me.role === "SUPERVISOR" && {
      title: "Evaluation Matrix",
      desc: "Spreadsheet: marks per task per intern",
      href: "/supervisor/evaluations",
      icon: ClipboardCheck,
      accent: "emerald",
    },
    me.role === "SUPERVISOR" && {
      title: "My Interns",
      desc: "Up to 50 active",
      href: "/supervisor/interns",
      icon: GraduationCap,
      accent: "indigo",
    },
    me.role === "SUPERVISOR" && {
      title: "Attendance",
      desc: "Today + pending (last 7 days)",
      href: "/supervisor/attendance",
      icon: CalendarCheck2,
      accent: "cyan",
    },
    has("attendance:modify") && {
      title: "Attendance Override",
      desc: "CEO / Automation",
      href: "/admin/attendance",
      icon: CalendarClock,
      accent: "rose",
    },
    has("presentation:evaluate") && !isSupervisor && {
      // Supervisors grade presentations inline on the My Interns page,
      // so we hide this admin-only tile from them to avoid a 403.
      title: "Presentations",
      desc: "Record presentation scores (0–10)",
      href: "/admin/presentations",
      icon: Presentation,
      accent: "violet",
    },
    has("certificate:issue") && {
      title: "Certificates",
      desc: "Issue Internship / Appreciation / Employment / Experience",
      href: "/admin/certificates",
      icon: Award,
      accent: "amber",
    },
    has("letter:issue") && {
      title: "Offer / Employment Letters",
      desc: "Edit body, fixed letterhead",
      href: "/admin/letters",
      icon: FileText,
      accent: "blue",
    },
    me.role === "CEO" && {
      title: "Results Day",
      desc: "Publish final results to all interns",
      href: "/admin/results",
      icon: Trophy,
      accent: "amber",
    },
    me.role === "INTERN" && {
      title: "My Portal",
      desc: "Assignments & evaluation",
      href: "/intern",
      icon: GraduationCap,
      accent: "indigo",
    },
    me.role === "INTERN" && {
      title: "My Attendance",
      desc: "History & %",
      href: "/intern/attendance",
      icon: ClipboardCheck,
      accent: "cyan",
    },
  ].filter(Boolean) as Tile[];

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/40">
      <PortalHeader role={me.role} email={me.email} onLogout={logout} />
      <PinnedBanner />

      {/* Welcome strip */}
      <section className="max-w-6xl mx-auto px-6 pt-8">
        <div className="rounded-2xl bg-gradient-to-br from-[#1E73E8] via-[#3B5BDB] to-[#4F46E5] text-white px-6 py-6 md:px-8 md:py-7 shadow-lg flex items-center gap-5">
          <div className="hidden sm:flex h-14 w-14 rounded-xl bg-white/15 backdrop-blur items-center justify-center">
            <UserIcon className="h-7 w-7" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs uppercase tracking-wider text-blue-100/80">Welcome back</div>
            <div className="text-xl md:text-2xl font-extrabold leading-tight truncate">
              {me.fullName || me.email}
            </div>
            <div className="text-sm text-blue-100/90 truncate">
              {me.fullName ? `${me.email} • ` : ""}
              Role: <span className="font-semibold">{me.role}</span>
            </div>
          </div>
          <div className="hidden md:block text-right">
            <div className="text-xs text-blue-100/80">Quick stats</div>
            <div className="text-2xl font-extrabold leading-tight">{tiles.length}</div>
            <div className="text-xs text-blue-100/80">modules available</div>
          </div>
        </div>
      </section>

      {me.mustChangePassword && (
        <div className="max-w-6xl mx-auto px-6 pt-4">
          <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-4 py-3 text-sm flex items-center gap-2">
            <span>⚠️</span>
            <span>
              You must{" "}
              <Link href="/change-password" className="underline font-semibold">
                change your password
              </Link>
              .
            </span>
          </div>
        </div>
      )}

      <section className="max-w-6xl mx-auto px-6 py-8">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 mb-4">
          Modules
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <Card key={t.title} {...t} />
          ))}
        </div>
      </section>

      <footer className="max-w-6xl mx-auto px-6 pb-10 text-center text-xs text-slate-400">
        Allied Software Engineers — Integrated Management Portal
      </footer>
    </main>
  );
}

const ACCENTS: Record<
  "blue" | "violet" | "emerald" | "amber" | "rose" | "cyan" | "indigo" | "slate",
  { iconBg: string; iconText: string; ring: string }
> = {
  blue: { iconBg: "bg-blue-50", iconText: "text-blue-600", ring: "hover:ring-blue-200" },
  violet: { iconBg: "bg-violet-50", iconText: "text-violet-600", ring: "hover:ring-violet-200" },
  emerald: { iconBg: "bg-emerald-50", iconText: "text-emerald-600", ring: "hover:ring-emerald-200" },
  amber: { iconBg: "bg-amber-50", iconText: "text-amber-600", ring: "hover:ring-amber-200" },
  rose: { iconBg: "bg-rose-50", iconText: "text-rose-600", ring: "hover:ring-rose-200" },
  cyan: { iconBg: "bg-cyan-50", iconText: "text-cyan-600", ring: "hover:ring-cyan-200" },
  indigo: { iconBg: "bg-indigo-50", iconText: "text-indigo-600", ring: "hover:ring-indigo-200" },
  slate: { iconBg: "bg-slate-100", iconText: "text-slate-600", ring: "hover:ring-slate-200" },
};

function Card({
  title,
  desc,
  href,
  icon: Icon,
  accent,
}: {
  title: string;
  desc: string;
  href?: string;
  icon: LucideIcon;
  accent: keyof typeof ACCENTS;
}) {
  const a = ACCENTS[accent];
  const inner = (
    <div
      className={`group bg-white border border-slate-200 rounded-xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:ring-2 ${a.ring} ${href ? "cursor-pointer" : ""} h-full`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`shrink-0 h-11 w-11 rounded-lg flex items-center justify-center ${a.iconBg} ${a.iconText} transition-transform group-hover:scale-110`}
        >
          <Icon className="h-5 w-5" strokeWidth={2.2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-slate-900 leading-tight">{title}</div>
          <div className="text-sm text-slate-500 mt-1 leading-snug">{desc}</div>
        </div>
      </div>
    </div>
  );
  return href ? (
    <Link href={href as string} className="block h-full">
      {inner}
    </Link>
  ) : (
    inner
  );
}
