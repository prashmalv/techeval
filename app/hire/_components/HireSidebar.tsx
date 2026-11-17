"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  Briefcase,
  UserCircle2,
  FileText,
  Users,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/cn";

const navItems = [
  { href: "/hire/jobs", icon: Briefcase, label: "Jobs" },
  { href: "/hire/ai-interviewers", icon: UserCircle2, label: "AI Interviewers" },
  { href: "/hire/interviews", icon: FileText, label: "Interviews" },
  { href: "/hire/team", icon: Users, label: "User Management" },
  { href: "/hire/subscription", icon: CreditCard, label: "Subscription" },
];

export default function HireSidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();

  // The written-assessment dashboard is admin-only, so only admins get the link.
  const isAdmin = session?.user?.role === "ADMIN";

  return (
    <aside className="w-60 flex-col bg-white border-r border-slate-200 fixed h-full z-30 hidden md:flex print:!hidden">
      <div className="px-5 py-5 border-b border-slate-200">
        <Link href="/hire/jobs" className="flex items-center gap-2.5">
          <Image
            src="/rlai-logo.png"
            alt="RLAI"
            width={60}
            height={31}
            className="object-contain"
            unoptimized
          />
          <div>
            <div className="text-sm font-bold text-slate-900 leading-none">AI Interviewer</div>
            <div className="text-[11px] text-slate-400 mt-0.5">by RLAI TechEval</div>
          </div>
        </Link>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {navItems.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              <item.icon size={18} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-1">
        {isAdmin && (
          <Link
            href="/admin"
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <LayoutDashboard size={18} /> Dashboard
          </Link>
        )}
        <Link
          href="/hire/settings"
          className={cn(
            "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
            pathname.startsWith("/hire/settings")
              ? "bg-indigo-50 text-indigo-700"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          )}
        >
          <Settings size={18} /> Settings
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
        >
          <LogOut size={18} /> Sign out
        </button>
      </div>
    </aside>
  );
}
