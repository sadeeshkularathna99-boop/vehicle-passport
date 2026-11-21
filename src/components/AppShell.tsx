"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useWorkspaceLanguage } from "./LanguageContext";

export type NavSection =
  | "dashboard"
  | "vehicles"
  | "customers"
  | "job-cards"
  | "services"
  | "invoices"
  | "reminders"
  | "reports";

interface AppShellProps {
  activeNav: NavSection;
  breadcrumb?: string;
  title?: string;
  children: ReactNode;
}

export default function AppShell({
  activeNav,
  breadcrumb = "VEHICLE PASSPORT / WORKSPACE",
  title,
  children,
}: AppShellProps) {
  const { language, toggleLanguage } = useWorkspaceLanguage();
  const si = language === "SI";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [upcomingNotice, setUpcomingNotice] = useState<string | null>(null);

  const navItems: Array<{
    key: NavSection;
    icon: string;
    label: string;
    href?: string;
  }> = [
    { key: "dashboard", icon: "▦", label: si ? "සාරාංශය" : "Dashboard", href: "/" },
    { key: "vehicles", icon: "🚘", label: si ? "වාහන" : "Vehicles", href: "/vehicles" },
    { key: "customers", icon: "♙", label: si ? "පාරිභෝගිකයන්" : "Customers", href: "/customers" },
    { key: "job-cards", icon: "▤", label: si ? "සේවා ඇණවුම්" : "Job Cards", href: "/job-cards" },
    { key: "services", icon: "◈", label: si ? "සේවා වාර්තා" : "Service Records" },
    { key: "invoices", icon: "▣", label: si ? "ඉන්වොයිස්" : "Invoices", href: "/invoices" },
    { key: "reminders", icon: "◷", label: si ? "සිහිකැඳවීම්" : "Reminders" },
    { key: "reports", icon: "⌁", label: si ? "වාර්තා" : "Reports" },
  ];

  const resolvedTitle =
    title || (si ? "ගරාජ් කළමනාකරණය" : "Garage Management");

  const sidebarContent = (
    <>
      <div className="mb-10 flex items-center justify-between">
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#50E3E8] text-xl font-black text-[#0B1018]">
            VP
          </div>
          <div>
            <p className="text-sm font-bold tracking-wider">VEHICLE</p>
            <p className="text-sm font-bold tracking-wider text-[#50E3E8]">
              PASSPORT
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-400 md:hidden"
        >
          ✕
        </button>
      </div>

      <p className="mb-4 text-xs font-semibold tracking-[0.2em] text-slate-500">
        WORKSPACE
      </p>

      <nav className="space-y-2">
        {navItems.map((item) => {
          const isActive = item.key === activeNav;
          const baseClass = `flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left text-sm transition ${
            isActive
              ? "border border-[#50E3E8]/20 bg-[#50E3E8]/10 text-[#50E3E8]"
              : "text-slate-400 hover:bg-white/5 hover:text-white"
          }`;

          if (item.href) {
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setUpcomingNotice(null);
                }}
                className={baseClass}
              >
                <span className="flex items-center gap-3">
                  <span>{item.icon}</span>
                  {item.label}
                </span>
              </Link>
            );
          }

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setUpcomingNotice(
                  si
                    ? `${item.label} මොඩියුලය ඉදිරි අදියරේදී එක් කෙරේ.`
                    : `${item.label} module is planned for an upcoming phase.`
                );
                setMobileMenuOpen(false);
              }}
              className={baseClass}
            >
              <span className="flex items-center gap-3">
                <span>{item.icon}</span>
                {item.label}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-slate-600">
                Next
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto rounded-2xl border border-white/10 bg-[#151E2B] p-4">
        <p className="text-xs text-slate-400">GARAGE PLAN</p>
        <p className="mt-2 font-semibold">Free Workspace</p>
        <p className="mt-1 text-xs text-slate-500">
          Welcome to Vehicle Passport
        </p>
      </div>
    </>
  );

  return (
    <main className="min-h-screen bg-[#0B1018] text-[#F1F5FA]">
      <div className="flex min-h-screen">
        {/* DESKTOP SIDEBAR */}
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#101722] p-6 md:flex md:flex-col print:hidden">
          {sidebarContent}
        </aside>

        {/* MOBILE DRAWER */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden print:hidden">
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-64 flex-col border-r border-white/10 bg-[#101722] p-6">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* MAIN CONTENT */}
        <section className="min-w-0 flex-1 flex flex-col">
          {/* TOP BAR */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-5 md:px-8 print:hidden">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-300 hover:border-[#50E3E8] md:hidden"
              >
                ☰
              </button>
              <div>
                <p className="text-xs text-slate-500">{breadcrumb}</p>
                <h2 className="mt-1 text-lg font-semibold">{resolvedTitle}</h2>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleLanguage}
                className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:border-[#50E3E8]"
              >
                {language === "EN" ? "සිංහල" : "English"}
              </button>

              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#50E3E8]/30 bg-[#151E2B] text-[#50E3E8]">
                G
              </div>
            </div>
          </header>

          {upcomingNotice && (
            <div className="mx-5 mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#8295FF]/30 bg-[#8295FF]/10 px-4 py-3 text-sm text-[#A8B3FF] md:mx-8">
              <span>{upcomingNotice}</span>
              <button
                type="button"
                onClick={() => setUpcomingNotice(null)}
                className="text-xs text-slate-300 hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          <div className="flex-1 space-y-8 p-5 md:p-8">{children}</div>
        </section>
      </div>
    </main>
  );
}
