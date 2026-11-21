"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import {
  formatCurrencyLkr,
  JOB_STATUSES,
  jobStatusBadgeClass,
} from "@/lib/jobCards";

interface JobCardListItem {
  id: string;
  jobNumber: string;
  garageName: string;
  mileage: number | null;
  requestedServices: string | null;
  customerComplaints: string | null;
  estimatedCompletionDate: string | null;
  assignedTechnician: string | null;
  status: string;
  serviceRecordId: string | null;
  createdAt: string;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
  };
  customer: {
    id: string;
    name: string;
    phone: string | null;
    nic: string | null;
  } | null;
  _count: {
    tasks: number;
    parts: number;
  };
  labourTotal: number;
  partsTotal: number;
  grandTotal: number;
}

interface PaginationInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function JobCardsDirectoryContent() {
  const searchParams = useSearchParams();
  const initialStatus = (searchParams.get("status") || "ALL").toUpperCase();
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [jobCards, setJobCards] = useState<JobCardListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
  });

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(
    JOB_STATUSES.includes(initialStatus as (typeof JOB_STATUSES)[number])
      ? initialStatus
      : "ALL"
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dbNotConfigured, setDbNotConfigured] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "12",
        });
        if (query.trim()) params.set("q", query.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);

        const response = await fetch(`/api/job-cards?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load job cards.");
          setJobCards([]);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setJobCards(result.data ?? []);
        if (result.pagination) {
          setPagination(result.pagination);
        }
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setJobCards([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, query, statusFilter, dateFrom, dateTo]);

  function clearFilters() {
    setPage(1);
    setQuery("");
    setStatusFilter("ALL");
    setDateFrom("");
    setDateTo("");
  }

  const hasFilters =
    Boolean(query) ||
    statusFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  return (
    <AppShell
      activeNav="job-cards"
      breadcrumb="VEHICLE PASSPORT / JOB CARDS"
      title={si ? "සේවා ඇණවුම් නාමාවලිය" : "Job Cards Directory"}
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            WORKSHOP OPERATIONS
          </p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">
            {si ? "සේවා ඇණවුම් (Job Cards)" : "Service Job Cards"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pagination.total}{" "}
            {pagination.total === 1 ? "job card" : "job cards"} in PostgreSQL
          </p>
        </div>

        <Link
          href="/job-cards/new"
          className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
        >
          + {si ? "නව Job Card එකක්" : "Create Job Card"}
        </Link>
      </div>

      {/* SEARCH & FILTERS */}
      <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-12">
          <input
            value={query}
            onChange={(e) => {
              setPage(1);
              setQuery(e.target.value);
            }}
            placeholder={
              si
                ? "Job අංකය, වාහන අංකය හෝ පාරිභෝගික නමෙන් සොයන්න..."
                : "Search by job number, vehicle reg (e.g. KD-9213), customer name, or technician..."
            }
            className="md:col-span-5 rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-[#50E3E8]"
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            aria-label="Filter by job status"
            className="md:col-span-3 rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          >
            <option value="ALL">All Statuses</option>
            {JOB_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status.replace("_", " ")}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(1);
              setDateFrom(e.target.value);
            }}
            aria-label="Filter from date"
            className="md:col-span-2 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPage(1);
              setDateTo(e.target.value);
            }}
            aria-label="Filter to date"
            className="md:col-span-2 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          />
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
            <span>Active filters applied</span>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-slate-300 hover:border-[#50E3E8] hover:text-white"
            >
              Clear All Filters
            </button>
          </div>
        )}
      </div>

      {/* ERROR / 503 STATE */}
      {error && (
        <div
          className={`rounded-2xl border p-5 text-sm ${
            dbNotConfigured
              ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
              : "border-red-400/20 bg-red-400/10 text-red-300"
          }`}
        >
          <p className="font-semibold">
            {dbNotConfigured
              ? "PostgreSQL Database Not Configured"
              : "Unable to Load Job Cards"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {/* JOB CARDS LIST */}
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading job cards from PostgreSQL...
        </div>
      ) : !error && jobCards.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center">
          <p className="text-lg font-semibold text-white">No job cards found</p>
          <p className="mt-2 text-sm text-slate-400">
            {hasFilters
              ? "Try clearing or adjusting your search, status, or date filters."
              : "Create your first job card to track inspection notes, service tasks, and spare parts."}
          </p>
          <Link
            href="/job-cards/new"
            className="mt-5 inline-block rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018]"
          >
            + Create Job Card
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {jobCards.map((job) => (
            <div
              key={job.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/50"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                      {job.jobNumber}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-white">
                      {job.vehicle.registrationNo}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {[job.vehicle.make, job.vehicle.model, job.vehicle.year]
                        .filter(Boolean)
                        .join(" ") || "Vehicle details"}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${jobStatusBadgeClass(
                      job.status
                    )}`}
                  >
                    {job.status}
                  </span>
                </div>

                <div className="mt-4 space-y-1.5 rounded-xl bg-[#0B1018] p-3 text-xs">
                  <p className="text-slate-300">
                    <span className="text-slate-500">Customer:</span>{" "}
                    {job.customer ? job.customer.name : "Not assigned"}
                  </p>
                  <p className="text-slate-300">
                    <span className="text-slate-500">Technician:</span>{" "}
                    {job.assignedTechnician || "Unassigned"}
                  </p>
                  <p className="text-slate-400">
                    <span className="text-slate-500">Created:</span>{" "}
                    {new Date(job.createdAt).toLocaleDateString()}
                    {job.estimatedCompletionDate
                      ? ` · Est: ${new Date(
                          job.estimatedCompletionDate
                        ).toLocaleDateString()}`
                      : ""}
                  </p>
                  {(job.requestedServices || job.customerComplaints) && (
                    <p className="truncate pt-1 text-slate-400">
                      {job.requestedServices || job.customerComplaints}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    {job._count.tasks}{" "}
                    {job._count.tasks === 1 ? "task" : "tasks"} ·{" "}
                    {job._count.parts}{" "}
                    {job._count.parts === 1 ? "part" : "parts"}
                  </span>
                  <span className="font-bold text-white">
                    {formatCurrencyLkr(job.grandTotal)}
                  </span>
                </div>

                <div className="mt-3 flex gap-2">
                  <Link
                    href={`/job-cards/${job.id}`}
                    className="flex-1 rounded-xl border border-[#50E3E8]/35 bg-[#50E3E8]/10 px-3 py-2 text-center text-xs font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/20"
                  >
                    Open Job Card →
                  </Link>
                  <Link
                    href={`/job-cards/${job.id}?print=1`}
                    className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-[#50E3E8] hover:text-white"
                  >
                    Print
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PAGINATION */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#151E2B] px-5 py-4 text-sm">
          <span className="text-slate-400">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() =>
                setPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function JobCardsPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="job-cards"
          breadcrumb="VEHICLE PASSPORT / JOB CARDS"
        >
          <p className="py-20 text-center text-slate-400">
            Loading job cards directory...
          </p>
        </AppShell>
      }
    >
      <JobCardsDirectoryContent />
    </Suspense>
  );
}
