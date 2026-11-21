"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import { formatCurrencyLkr } from "@/lib/jobCards";
import {
  INVOICE_STATUSES,
  invoiceStatusBadgeClass,
  PAYMENT_STATUSES,
  paymentStatusBadgeClass,
} from "@/lib/invoices";

interface InvoiceListItem {
  id: string;
  invoiceNumber: string;
  garageName: string;
  issueDate: string;
  dueDate: string | null;
  grandTotal: string | number;
  paidAmount: string | number;
  balanceDue: string | number;
  status: string;
  paymentStatus: string;
  replacesInvoice?: {
    id: string;
    invoiceNumber: string;
  } | null;
  replacedByInvoice?: {
    id: string;
    invoiceNumber: string;
  } | null;
  jobCard: {
    id: string;
    jobNumber: string;
    status: string;
  };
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
  };
  _count: {
    payments: number;
  };
}

interface PaginationInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function InvoicesDirectoryContent() {
  const searchParams = useSearchParams();
  const initialPaymentStatus = (
    searchParams.get("paymentStatus") || "ALL"
  ).toUpperCase();
  const initialStatus = (searchParams.get("status") || "ALL").toUpperCase();
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
  });

  const [query, setQuery] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState(
    PAYMENT_STATUSES.includes(
      initialPaymentStatus as (typeof PAYMENT_STATUSES)[number]
    )
      ? initialPaymentStatus
      : "ALL"
  );
  const [statusFilter, setStatusFilter] = useState(
    INVOICE_STATUSES.includes(initialStatus as (typeof INVOICE_STATUSES)[number])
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
        if (paymentStatusFilter !== "ALL") {
          params.set("paymentStatus", paymentStatusFilter);
        }
        if (statusFilter !== "ALL") {
          params.set("status", statusFilter);
        }
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);

        const response = await fetch(`/api/invoices?${params.toString()}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load invoices.");
          setInvoices([]);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setInvoices(result.data ?? []);
        if (result.pagination) {
          setPagination(result.pagination);
        }
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setInvoices([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, query, paymentStatusFilter, statusFilter, dateFrom, dateTo]);

  function clearFilters() {
    setPage(1);
    setQuery("");
    setPaymentStatusFilter("ALL");
    setStatusFilter("ALL");
    setDateFrom("");
    setDateTo("");
  }

  const hasFilters =
    Boolean(query) ||
    paymentStatusFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  return (
    <AppShell
      activeNav="invoices"
      breadcrumb="VEHICLE PASSPORT / INVOICES"
      title={si ? "ඉන්වොයිස් සහ ගෙවීම්" : "Invoices & Payments"}
    >
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            BILLING & COLLECTIONS
          </p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">
            {si ? "ඉන්වොයිස් නාමාවලිය" : "Invoices Directory"}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {pagination.total}{" "}
            {pagination.total === 1 ? "invoice" : "invoices"} in PostgreSQL
          </p>
        </div>

        <Link
          href="/invoices/new"
          className="rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2]"
        >
          + {si ? "ඉන්වොයිස් සාදන්න" : "Generate Invoice"}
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
                ? "ඉන්වොයිස් අංකය, Job අංකය, වාහන අංකය හෝ පාරිභෝගික නම..."
                : "Search by invoice no, job no, vehicle reg, or customer name..."
            }
            className="md:col-span-4 rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-[#50E3E8]"
          />

          <select
            value={paymentStatusFilter}
            onChange={(e) => {
              setPage(1);
              setPaymentStatusFilter(e.target.value);
            }}
            aria-label="Filter by payment status"
            className="md:col-span-2 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          >
            <option value="ALL">All Payments</option>
            {PAYMENT_STATUSES.map((ps) => (
              <option key={ps} value={ps}>
                {ps.replace("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            aria-label="Filter by invoice status"
            className="md:col-span-2 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          >
            <option value="ALL">All Statuses</option>
            {INVOICE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace("_", " ")}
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
            aria-label="Filter issue date from"
            className="md:col-span-2 rounded-xl border border-white/10 bg-[#0B1018] px-3 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPage(1);
              setDateTo(e.target.value);
            }}
            aria-label="Filter issue date to"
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
              : "Unable to Load Invoices"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {/* INVOICE GRID */}
      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading invoices from PostgreSQL...
        </div>
      ) : !error && invoices.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center">
          <p className="text-lg font-semibold text-white">No invoices found</p>
          <p className="mt-2 text-sm text-slate-400">
            {hasFilters
              ? "Try clearing or adjusting your search, payment status, or date filters."
              : "Generate your first invoice from any completed or verified job card."}
          </p>
          <Link
            href="/invoices/new"
            className="mt-5 inline-block rounded-xl bg-[#50E3E8] px-5 py-3 text-sm font-bold text-[#0B1018]"
          >
            + Generate Invoice
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#151E2B] p-5 transition hover:border-[#50E3E8]/50"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold tracking-wider text-[#50E3E8]">
                      {inv.invoiceNumber}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-white">
                      {inv.vehicle.registrationNo}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {[inv.vehicle.make, inv.vehicle.model, inv.vehicle.year]
                        .filter(Boolean)
                        .join(" ") || "Vehicle"}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${invoiceStatusBadgeClass(
                        inv.status
                      )}`}
                    >
                      {inv.status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${paymentStatusBadgeClass(
                        inv.paymentStatus
                      )}`}
                    >
                      {inv.paymentStatus}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 rounded-xl bg-[#0B1018] p-3 text-xs">
                  <p className="text-slate-300">
                    <span className="text-slate-500">Customer:</span>{" "}
                    {inv.customer.name}
                  </p>
                  <p className="text-slate-300">
                    <span className="text-slate-500">Job Card:</span>{" "}
                    {inv.jobCard.jobNumber}
                  </p>
                  <p className="text-slate-400">
                    <span className="text-slate-500">Issued:</span>{" "}
                    {new Date(inv.issueDate).toLocaleDateString()}
                    {inv.dueDate
                      ? ` · Due: ${new Date(inv.dueDate).toLocaleDateString()}`
                      : ""}
                  </p>
                  {(inv.replacesInvoice || inv.replacedByInvoice) && (
                    <p className="text-[#50E3E8]">
                      {inv.replacesInvoice
                        ? `Replaces ${inv.replacesInvoice.invoiceNumber}`
                        : `Replaced by ${inv.replacedByInvoice?.invoiceNumber}`}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 border-t border-white/10 pt-4">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500">TOTAL</p>
                    <p className="font-bold text-white">
                      {formatCurrencyLkr(inv.grandTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">PAID</p>
                    <p className="font-semibold text-[#50E3E8]">
                      {formatCurrencyLkr(inv.paidAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">BALANCE</p>
                    <p className="font-semibold text-amber-300">
                      {formatCurrencyLkr(inv.balanceDue)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex gap-2">
                  <Link
                    href={`/invoices/${inv.id}`}
                    className="flex-1 rounded-xl border border-[#50E3E8]/35 bg-[#50E3E8]/10 px-3 py-2 text-center text-xs font-bold text-[#50E3E8] transition hover:bg-[#50E3E8]/20"
                  >
                    Open Invoice →
                  </Link>
                  <Link
                    href={`/invoices/${inv.id}?print=1`}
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

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="invoices"
          breadcrumb="VEHICLE PASSPORT / INVOICES"
        >
          <p className="py-20 text-center text-slate-400">
            Loading invoices directory...
          </p>
        </AppShell>
      }
    >
      <InvoicesDirectoryContent />
    </Suspense>
  );
}
