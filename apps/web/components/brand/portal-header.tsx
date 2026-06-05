"use client";
import { LogoMark } from "./logo";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/inbox/NotificationBell";

type Props = {
  role?: string;
  email?: string;
  onLogout?: () => void;
};

export function PortalHeader({ role, email, onLogout }: Props) {
  return (
    <header className="bg-[#0B1F4B] text-white shadow">
      <div className="max-w-6xl mx-auto px-6 py-3 flex items-center gap-3">
        <LogoMark size={36} />
        <div className="flex-1">
          <div className="font-bold text-sm leading-tight">Allied Software Engineers</div>
          <div className="text-[11px] text-blue-100/80 leading-tight">
            Integrated Management Portal
          </div>
        </div>
        {(role || email) && (
          <div className="text-right hidden sm:block">
            {role && <div className="text-xs font-semibold">{role}</div>}
            {email && <div className="text-[11px] text-blue-100/80">{email}</div>}
          </div>
        )}
        {/* Notification bell — only render for logged-in users (role passed) */}
        {role && (
          <div className="bg-white/10 rounded-full">
            <NotificationBell />
          </div>
        )}
        {onLogout && (
          <Button
            variant="outline"
            size="sm"
            onClick={onLogout}
            className="bg-white/0 border-white/30 text-white hover:bg-white/10"
          >
            Logout
          </Button>
        )}
      </div>
    </header>
  );
}
