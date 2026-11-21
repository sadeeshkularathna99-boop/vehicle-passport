"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import { formatCurrencyLkr } from "@/lib/jobCards";

interface ServiceRecordSummary {
  id: string;
  garageName: string;
  serviceDate: string;
  mileage: number | null;
  description: string;
  status: string;
}

interface VehicleSearchResult {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
  chassisNumber: string | null;
  serviceRecords?: ServiceRecordSummary[];
}

interface DashboardStats {
  totalVehicles: number;
  totalServiceRecords: number;
  totalCustomers: number;
  todaysJobs: number;
  pendingJobs: number;
  inProgressJobs: number;
  completedJobs: number;
  verifiedJobs: number;
  pendingDrafts?: number;
  totalInvoicedAmount: number;
  totalPaymentsReceived: number;
  outstandingBalances: number;
  unpaidInvoices: number;
  partiallyPaidInvoices: number;
}

interface RecentActivityItem {
  id: string;
  garageName: string;
  serviceDate: string;
  mileage: number | null;
  description: string;
  status: string;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
  };
}

export default function Home() {
  const router = useRouter();
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [statsData, setStatsData] = useState<DashboardStats | null>(null);
  const [recentActivity, setRecentActivity] = useState<RecentActivityItem[]>(
    []
  );
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");
  const [dbNotConfigured, setDbNotConfigured] = useState(false);

  const [search, setSearch] = useState("");
  const [searchResult, setSearchResult] = useState<VehicleSearchResult | null>(
    null
  );
  const [searchError, setSearchError] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);

  const [showRegister, setShowRegister] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerMessage, setRegisterMessage] = useState("");

  const [vehicleForm, setVehicleForm] = useState({
    registrationNo: "",
    make: "",
    model: "",
    year: "",
    chassisNumber: "",
  });

  async function loadDashboard() {
    setDashboardLoading(true);
    try {
      const response = await fetch("/api/dashboard");
      const result = await response.json();

      if (!response.ok) {
        setDbNotConfigured(response.status === 503);
        setDashboardError(
          result.message || "Unable to load live dashboard metrics."
        );
        setStatsData(null);
        setRecentActivity([]);
        return;
      }

      setDbNotConfigured(false);
      setDashboardError("");
      setStatsData(result.data.stats);
      setRecentActivity(result.data.recentActivity ?? []);
    } catch {
      setDashboardError("Unable to connect to the server.");
      setStatsData(null);
      setRecentActivity([]);
    } finally {
      setDashboardLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/dashboard");
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setDashboardError(
            result.message || "Unable to load live dashboard metrics."
          );
          setStatsData(null);
          setRecentActivity([]);
          return;
        }

        setDbNotConfigured(false);
        setDashboardError("");
        setStatsData(result.data.stats);
        setRecentActivity(result.data.recentActivity ?? []);
      } catch {
        if (active) {
          setDashboardError("Unable to connect to the server.");
          setStatsData(null);
          setRecentActivity([]);
        }
      } finally {
        if (active) setDashboardLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleSearch() {
    const registrationNo = search.trim();

    if (!registrationNo) {
      setSearchError(
        si
          ? "කරුණාකර වාහන අංකය ඇතුළත් කරන්න."
          : "Please enter a registration number."
      );
      setSearchResult(null);
      return;
    }

    setSearchLoading(true);
    setSearchError("");
    setSearchResult(null);
    setShowRegister(false);
    setRegisterMessage("");

    try {
      const response = await fetch(
        `/api/vehicles?registrationNo=${encodeURIComponent(registrationNo)}`
      );

      const result = await response.json();

      if (!response.ok) {
        if (response.status === 404) {
          setShowRegister(true);
          setVehicleForm({
            registrationNo: registrationNo.toUpperCase(),
            make: "",
            model: "",
            year: "",
            chassisNumber: "",
          });
        } else {
          setSearchError(result.message || "Vehicle search failed.");
        }
        return;
      }

      setSearchResult(result.data);
    } catch {
      setSearchError("Unable to connect to the server.");
    } finally {
      setSearchLoading(false);
    }
  }

  async function handleRegister() {
    setRegisterLoading(true);
    setRegisterMessage("");

    try {
      const response = await fetch("/api/vehicles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...vehicleForm,
          year: Number(vehicleForm.year),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setRegisterMessage(result.message || "Registration failed.");
        return;
      }

      setSearchResult({
        ...result.data,
        serviceRecords: [],
      });

      setSearch(result.data.registrationNo);
      setShowRegister(false);
      setSearchError("");
      setRegisterMessage("Vehicle registered successfully!");
      void loadDashboard();
    } catch {
      setRegisterMessage("Unable to connect to the server.");
    } finally {
      setRegisterLoading(false);
    }
  }

  const statCards = [
    {
      label: si ? "මුළු වාහන" : "Total Vehicles",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.totalVehicles.toLocaleString()
          : "—",
      icon: "🚘",
      sublabel: statsData ? "PostgreSQL Live" : "Unavailable",
    },
    {
      label: si ? "සේවා වාර්තා" : "Service Records",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.totalServiceRecords.toLocaleString()
          : "—",
      icon: "⚙️",
      sublabel: statsData ? "Total Logged" : "Unavailable",
    },
    {
      label: si ? "පාරිභෝගිකයන්" : "Customers",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.totalCustomers.toLocaleString()
          : "—",
      icon: "👥",
      sublabel: statsData ? "Registered Owners" : "Unavailable",
    },
    {
      label: si ? "අද මුළු Job Cards" : "Total Jobs Today",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.todaysJobs.toLocaleString()
          : "—",
      icon: "📋",
      sublabel: statsData
        ? `${statsData.pendingJobs} Pending`
        : "Unavailable",
    },
  ];

  const jobPipelineCards = [
    {
      label: si ? "පොරොත්තු Job Cards" : "Pending Jobs",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.pendingJobs.toLocaleString()
          : "—",
      badge: "DRAFT",
      colorClass: "text-amber-300",
      href: "/job-cards?status=DRAFT",
    },
    {
      label: si ? "සිදුවෙමින් පවතින" : "Jobs in Progress",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.inProgressJobs.toLocaleString()
          : "—",
      badge: "IN_PROGRESS",
      colorClass: "text-[#A8B3FF]",
      href: "/job-cards?status=IN_PROGRESS",
    },
    {
      label: si ? "සම්පූර්ණ කළ" : "Completed Jobs",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.completedJobs.toLocaleString()
          : "—",
      badge: "COMPLETED",
      colorClass: "text-emerald-300",
      href: "/job-cards?status=COMPLETED",
    },
    {
      label: si ? "තහවුරු කළ" : "Verified Jobs",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.verifiedJobs.toLocaleString()
          : "—",
      badge: "VERIFIED",
      colorClass: "text-[#50E3E8]",
      href: "/job-cards?status=VERIFIED",
    },
  ];

  const billingCards = [
    {
      label: si ? "මුළු ඉන්වොයිස් මුදල" : "Total Invoiced",
      value: dashboardLoading
        ? "..."
        : statsData
          ? formatCurrencyLkr(statsData.totalInvoicedAmount)
          : "—",
      badge: "ACTIVE INVOICES",
      colorClass: "text-white",
      href: "/invoices",
    },
    {
      label: si ? "ලැබුණු ගෙවීම්" : "Payments Received",
      value: dashboardLoading
        ? "..."
        : statsData
          ? formatCurrencyLkr(statsData.totalPaymentsReceived)
          : "—",
      badge: "COLLECTED",
      colorClass: "text-[#50E3E8]",
      href: "/invoices?paymentStatus=PAID",
    },
    {
      label: si ? "හිඟ ශේෂය" : "Outstanding Balances",
      value: dashboardLoading
        ? "..."
        : statsData
          ? formatCurrencyLkr(statsData.outstandingBalances)
          : "—",
      badge: "BALANCE DUE",
      colorClass: "text-amber-300",
      href: "/invoices?paymentStatus=UNPAID",
    },
    {
      label: si ? "නොගෙවූ ඉන්වොයිස්" : "Unpaid Invoices",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.unpaidInvoices.toLocaleString()
          : "—",
      badge: "UNPAID",
      colorClass: "text-red-300",
      href: "/invoices?paymentStatus=UNPAID",
    },
    {
      label: si ? "අර්ධව ගෙවූ ඉන්වොයිස්" : "Partially Paid",
      value: dashboardLoading
        ? "..."
        : statsData
          ? statsData.partiallyPaidInvoices.toLocaleString()
          : "—",
      badge: "PARTIALLY_PAID",
      colorClass: "text-[#A8B3FF]",
      href: "/invoices?paymentStatus=PARTIALLY_PAID",
    },
  ];

  return (
    <AppShell activeNav="dashboard">
      {/* DATABASE STATUS NOTICE (ONLY WHEN NOT CONFIGURED / UNREACHABLE) */}
      {dashboardError && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          <p className="font-semibold">
            {dbNotConfigured
              ? "PostgreSQL Database Not Configured"
              : "Database Connection Notice"}
          </p>
          <p className="mt-1 text-xs text-amber-200/80">{dashboardError}</p>
        </div>
      )}

      {/* WELCOME */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#50E3E8]">
            {si
              ? "ඔබේ ව්‍යාපාරයට සාදරයෙන් පිළිගනිමු"
              : "WELCOME TO YOUR WORKSPACE"}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            {si ? "ආයුබෝවන්!" : "Your Garage,"}{" "}
            <span className="text-[#50E3E8]">
              {si ? "අද වැඩ පටන් ගමු." : "Elevated."}
            </span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {si
              ? "ඔබේ ගරාජයේ සියලුම කටයුතු එකම තැනකින් කළමනාකරණය කරන්න."
              : "Manage vehicles, customers, job cards, invoices and payments in one place."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/invoices"
            className="rounded-xl border border-emerald-400/35 bg-[#151E2B] px-4 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-400/10"
          >
            {si ? "ඉන්වොයිස් →" : "Invoices & Billing →"}
          </Link>
          <Link
            href="/job-cards"
            className="rounded-xl border border-[#8295FF]/40 bg-[#151E2B] px-4 py-2.5 text-sm font-semibold text-[#A8B3FF] transition hover:bg-[#8295FF]/10"
          >
            {si ? "සියලු Job Cards →" : "Browse Job Cards →"}
          </Link>
          <Link
            href="/vehicles"
            className="rounded-xl border border-[#50E3E8]/30 bg-[#151E2B] px-4 py-2.5 text-sm font-semibold text-[#50E3E8] transition hover:bg-[#50E3E8]/10"
          >
            {si ? "සියලු වාහන බලන්න →" : "Browse All Vehicles →"}
          </Link>
        </div>
      </div>

      {/* STAT CARDS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/40"
          >
            <div className="flex items-center justify-between">
              <span className="text-2xl">{stat.icon}</span>
              <span className="text-xs text-[#50E3E8]">{stat.sublabel}</span>
            </div>
            <h3 className="mt-5 text-3xl font-bold">{stat.value}</h3>
            <p className="mt-1 text-sm text-slate-400">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* LIVE BILLING & PAYMENTS OVERVIEW */}
      <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
              INVOICES & PAYMENTS
            </p>
            <h2 className="mt-1 text-base font-semibold text-white">
              {si ? "සජීවී බිල්පත් සහ ගෙවීම්" : "Live Billing & Collections"}
            </h2>
          </div>
          <Link
            href="/invoices/new"
            className="rounded-xl border border-[#50E3E8]/40 bg-[#50E3E8]/10 px-4 py-2 text-xs font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/20"
          >
            + {si ? "ඉන්වොයිස් සාදන්න" : "Generate Invoice"}
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {billingCards.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="rounded-xl border border-white/10 bg-[#0B1018] p-4 transition hover:border-[#50E3E8]/40"
            >
              <p className="text-[11px] font-semibold tracking-wider text-slate-500">
                {item.badge}
              </p>
              <p className={`mt-2 text-xl font-bold ${item.colorClass}`}>
                {item.value}
              </p>
              <p className="mt-1 text-xs text-slate-400">{item.label}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* LIVE JOB CARD WORKFLOW PIPELINE */}
      <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
              JOB CARD PIPELINE
            </p>
            <h2 className="mt-1 text-base font-semibold text-white">
              {si ? "සජීවී Job Card තත්ත්වය" : "Live Workshop Job Statuses"}
            </h2>
          </div>
          <Link
            href="/job-cards/new"
            className="rounded-xl bg-[#50E3E8] px-4 py-2 text-xs font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
          >
            + {si ? "නව Job Card" : "New Job Card"}
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {jobPipelineCards.map((item) => (
            <Link
              key={item.badge}
              href={item.href}
              className="rounded-xl border border-white/10 bg-[#0B1018] p-4 transition hover:border-[#50E3E8]/40"
            >
              <p className="text-[11px] font-semibold tracking-wider text-slate-500">
                {item.badge}
              </p>
              <p className={`mt-2 text-2xl font-bold ${item.colorClass}`}>
                {item.value}
              </p>
              <p className="mt-1 text-xs text-slate-400">{item.label}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* QUICK ACTIONS */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* FIND VEHICLE */}
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">
              {si ? "වාහනයක් සොයන්න" : "Find a Vehicle"}
            </h3>
            <span className="text-xl text-[#50E3E8]">⌕</span>
          </div>

          <p className="mt-2 text-sm text-slate-400">
            {si
              ? "Registration Number එකෙන් වාහනය සොයන්න."
              : "Search vehicle by registration number."}
          </p>

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSearch();
            }}
            placeholder="e.g. KD-9213"
            className="mt-5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-[#50E3E8]"
          />

          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searchLoading}
            className="mt-3 w-full rounded-xl bg-[#50E3E8] px-4 py-3 font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
          >
            {searchLoading
              ? "Searching..."
              : si
                ? "වාහනය සොයන්න →"
                : "Search Vehicle →"}
          </button>

          {searchError && (
            <div className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
              {searchError}
            </div>
          )}

          {registerMessage && (
            <div className="mt-4 rounded-xl border border-[#50E3E8]/20 bg-[#50E3E8]/10 p-3 text-sm text-[#50E3E8]">
              {registerMessage}
            </div>
          )}

          {/* REGISTER FORM */}
          {showRegister && (
            <div className="mt-4 rounded-xl border border-[#8295FF]/30 bg-[#0B1018] p-4">
              <p className="text-xs font-bold text-[#8295FF]">
                NEW VEHICLE REGISTRATION
              </p>

              <h4 className="mt-2 text-lg font-bold">Register New Vehicle</h4>

              <div className="mt-4 space-y-3">
                <input
                  value={vehicleForm.registrationNo}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      registrationNo: e.target.value,
                    })
                  }
                  placeholder="Registration Number *"
                  className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />

                <input
                  value={vehicleForm.make}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      make: e.target.value,
                    })
                  }
                  placeholder="Vehicle Make (e.g. Toyota) *"
                  className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />

                <input
                  value={vehicleForm.model}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      model: e.target.value,
                    })
                  }
                  placeholder="Vehicle Model (e.g. Aqua) *"
                  className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />

                <input
                  type="number"
                  value={vehicleForm.year}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      year: e.target.value,
                    })
                  }
                  placeholder="Manufacturing Year *"
                  className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />

                <input
                  value={vehicleForm.chassisNumber}
                  onChange={(e) =>
                    setVehicleForm({
                      ...vehicleForm,
                      chassisNumber: e.target.value,
                    })
                  }
                  placeholder="Chassis Number (Optional)"
                  className="w-full rounded-xl border border-white/10 bg-[#151E2B] px-4 py-3 text-white outline-none focus:border-[#50E3E8]"
                />

                {registerMessage && (
                  <p className="text-sm text-red-300">{registerMessage}</p>
                )}

                <button
                  type="button"
                  onClick={() => void handleRegister()}
                  disabled={registerLoading}
                  className="w-full rounded-xl bg-[#50E3E8] px-4 py-3 font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {registerLoading ? "Saving..." : "Register Vehicle →"}
                </button>
              </div>
            </div>
          )}

          {/* VEHICLE SEARCH RESULT */}
          {searchResult && (
            <div className="mt-4 rounded-xl border border-[#50E3E8]/30 bg-[#0B1018] p-4">
              <p className="text-xs font-semibold text-[#50E3E8]">
                VEHICLE FOUND
              </p>

              <h4 className="mt-2 text-xl font-bold">
                {searchResult.registrationNo}
              </h4>

              <p className="mt-1 text-sm text-slate-300">
                {[searchResult.make, searchResult.model]
                  .filter(Boolean)
                  .join(" ") || "Vehicle details unavailable"}
              </p>

              <p className="mt-1 text-sm text-slate-400">
                Year: {searchResult.year || "Not available"}
              </p>

              <div className="mt-4 border-t border-white/10 pt-3">
                <p className="text-sm font-semibold">Service Records</p>

                {(searchResult.serviceRecords ?? []).length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No service records yet.
                  </p>
                ) : (
                  (searchResult.serviceRecords ?? []).map(
                    (record: ServiceRecordSummary) => (
                      <div
                        key={record.id}
                        className="mt-3 border-b border-white/5 pb-3 last:border-0"
                      >
                        <p className="text-sm font-medium">
                          {record.description}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {record.garageName} ·{" "}
                          {record.mileage ?? "Mileage unavailable"} km
                        </p>
                      </div>
                    )
                  )
                )}
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => router.push(`/vehicles/${searchResult.id}`)}
                  className="flex-1 rounded-xl border border-[#50E3E8]/40 px-4 py-3 text-sm font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/10"
                >
                  View Vehicle Profile →
                </button>
                <Link
                  href={`/job-cards/new?vehicleId=${searchResult.id}`}
                  className="rounded-xl bg-[#8295FF]/20 px-4 py-3 text-sm font-bold text-[#A8B3FF] transition hover:bg-[#8295FF]/30"
                >
                  + Job Card
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* QUICK ACTION */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-br from-[#151E2B] to-[#18253A] p-6">
          <div>
            <p className="text-sm text-[#8295FF]">QUICK ACTION</p>
            <h3 className="mt-3 text-2xl font-bold">
              {si ? "නව Service Job හෝ Invoice" : "Workshop & Billing Actions"}
            </h3>
            <p className="mt-2 text-sm text-slate-400">
              {si
                ? "නව Job Card එකක් ආරම්භ කරන්න හෝ සම්පූර්ණ කළ Job Card සඳහා ඉන්වොයිස් සාදන්න."
                : "Create a structured Job Card or generate an invoice with LKR totals and payment tracking from completed jobs."}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/job-cards/new"
              className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
            >
              + {si ? "Job Card සාදන්න" : "Create Job Card"}
            </Link>

            <Link
              href="/invoices/new"
              className="rounded-xl border border-emerald-400/40 px-5 py-3 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-400/10"
            >
              + {si ? "ඉන්වොයිස් සාදන්න" : "Generate Invoice"}
            </Link>

            <Link
              href="/vehicles?register=1"
              className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-300 transition hover:border-[#50E3E8] hover:text-white"
            >
              + {si ? "නව වාහනයක්" : "Register Vehicle"}
            </Link>
          </div>
        </div>
      </div>

      {/* RECENT ACTIVITY (LIVE FROM POSTGRESQL) */}
      <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            {si ? "මෑතකාලීන සේවා" : "Recent Service Activity"}
          </h3>
          <span className="text-xs text-slate-500">
            {statsData ? "LIVE DATABASE" : "POSTGRESQL"}
          </span>
        </div>

        <div className="mt-5 space-y-4">
          {dashboardLoading ? (
            <p className="text-sm text-slate-400">
              Loading recent service activity...
            </p>
          ) : recentActivity.length === 0 ? (
            <p className="rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400">
              {dashboardError
                ? "Recent service activity will appear once the PostgreSQL database is connected."
                : "No service records logged yet. Search or select a vehicle to add the first service record."}
            </p>
          ) : (
            recentActivity.map((item) => (
              <Link
                key={item.id}
                href={`/vehicles/${item.vehicle.id}`}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4 transition hover:opacity-90 last:border-0 last:pb-0"
              >
                <div>
                  <p className="font-semibold text-white">
                    {item.vehicle.registrationNo}
                  </p>
                  <p className="text-xs text-slate-400">
                    {[item.vehicle.make, item.vehicle.model]
                      .filter(Boolean)
                      .join(" ") || "Vehicle"}{" "}
                    · {item.description} · {item.garageName}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs ${
                    item.status === "VERIFIED"
                      ? "bg-[#50E3E8]/10 text-[#50E3E8]"
                      : "bg-[#8295FF]/10 text-[#A8B3FF]"
                  }`}
                >
                  {item.status}
                </span>
              </Link>
            ))
          )}
        </div>
      </div>

      {/* FOOTER */}
      <footer className="border-t border-white/10 pt-5 text-center text-xs text-slate-600">
        VEHICLE PASSPORT · QUANTUM TITANIUM DESIGN · VERSION 1.0
      </footer>
    </AppShell>
  );
}
