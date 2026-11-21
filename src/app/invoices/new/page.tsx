"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { useWorkspaceLanguage } from "@/components/LanguageContext";
import {
  formatCurrencyLkr,
  getColomboDateCode,
  getColomboDateInputValue,
} from "@/lib/jobCards";
import { calculateInvoiceAmounts } from "@/lib/invoices";

interface UnbilledJobCard {
  id: string;
  jobNumber: string;
  garageName: string;
  status: string;
  labourTotal: number;
  partsTotal: number;
  grandTotal: number;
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
}

interface JobCardPreviewDetail {
  id: string;
  jobNumber: string;
  garageName: string;
  status: string;
  labourTotal: number;
  partsTotal: number;
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
    ownerships: Array<{
      user: {
        id: string;
        name: string;
        phone: string | null;
      };
    }>;
  };
  customer: {
    id: string;
    name: string;
    phone: string | null;
    nic: string | null;
  } | null;
  tasks: Array<{
    id: string;
    description: string;
    labourCost: string | number;
    status: string;
  }>;
  parts: Array<{
    id: string;
    partName: string;
    partNumber: string | null;
    quantity: number;
    unitPrice: string | number;
    totalPrice: string | number;
  }>;
  invoice: {
    id: string;
    invoiceNumber: string;
  } | null;
  invoiceHistory?: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    paymentStatus: string;
  }>;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
  nic: string | null;
}

function NewInvoiceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedJobId = searchParams.get("jobCardId") || "";
  const { language } = useWorkspaceLanguage();
  const si = language === "SI";

  const [jobOptions, setJobOptions] = useState<UnbilledJobCard[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState(preselectedJobId);
  const [jobPreview, setJobPreview] = useState<JobCardPreviewDetail | null>(
    null
  );
  const [previewLoading, setPreviewLoading] = useState(false);

  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [garageName, setGarageName] = useState("Vehicle Passport Garage");
  const [garagePhone, setGaragePhone] = useState("");
  const [garageEmail, setGarageEmail] = useState("");
  const [garageAddress, setGarageAddress] = useState("");
  const [issueDate, setIssueDate] = useState(() => getColomboDateInputValue());
  const [dueDate, setDueDate] = useState("");
  const [discount, setDiscount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [initialStatus, setInitialStatus] = useState<"ISSUED" | "DRAFT">(
    "ISSUED"
  );
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [dbError, setDbError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [jobsRes, custRes] = await Promise.all([
          fetch("/api/job-cards?unbilledCompleted=1&limit=50"),
          fetch("/api/customers?limit=50"),
        ]);
        const jobsJson = await jobsRes.json();
        const custJson = await custRes.json();
        if (!active) return;

        if (!jobsRes.ok) {
          setDbError(jobsJson.message || "Unable to load completed job cards.");
          setJobOptions([]);
        } else {
          setDbError("");
          setJobOptions(jobsJson.data ?? []);
        }

        if (custRes.ok) {
          setCustomerOptions(custJson.data ?? []);
        }
      } catch {
        if (active) setDbError("Unable to connect to the server.");
      } finally {
        if (active) setJobsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedJobId) return;
    let active = true;
    (async () => {
      setPreviewLoading(true);
      try {
        const res = await fetch(`/api/job-cards/${selectedJobId}`);
        const json = await res.json();
        if (!active) return;

        if (res.ok && json.data) {
          const detail = json.data as JobCardPreviewDetail;
          setJobPreview(detail);
          setGarageName(detail.garageName || "Vehicle Passport Garage");
          const ownerId =
            detail.customer?.id ||
            detail.vehicle.ownerships?.[0]?.user?.id ||
            "";
          setSelectedCustomerId(ownerId);
        } else {
          setJobPreview(null);
        }
      } catch {
        if (active) setJobPreview(null);
      } finally {
        if (active) setPreviewLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedJobId]);

  const activeTasks = (jobPreview?.tasks ?? []).filter(
    (t) => t.status !== "CANCELLED"
  );
  const labourSubtotal = activeTasks.reduce(
    (sum, t) => sum + Number(t.labourCost || 0),
    0
  );
  const partsSubtotal = (jobPreview?.parts ?? []).reduce(
    (sum, p) => sum + Number(p.totalPrice || 0),
    0
  );

  const previewAmounts = calculateInvoiceAmounts({
    labourSubtotal,
    partsSubtotal,
    discount,
    taxRate,
  });

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedJobId) {
      setSubmitError("Please select a completed job card.");
      return;
    }
    if (!selectedCustomerId) {
      setSubmitError("Please select a customer for this invoice.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const response = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobCardId: selectedJobId,
          customerId: selectedCustomerId,
          garageName,
          garagePhone: garagePhone || null,
          garageEmail: garageEmail || null,
          garageAddress: garageAddress || null,
          issueDate,
          dueDate: dueDate || null,
          discount: Number(discount || 0),
          taxRate: Number(taxRate || 0),
          status: initialStatus,
          notes: notes || null,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        setSubmitError(result.message || "Unable to generate invoice.");
        return;
      }

      router.push(`/invoices/${result.data.id}`);
    } catch {
      setSubmitError("Unable to connect to the server.");
    } finally {
      setSubmitting(false);
    }
  }

  const previewDateCode = getColomboDateCode();
  const priorCancelledInvoice =
    !jobPreview?.invoice
      ? jobPreview?.invoiceHistory?.find((inv) => inv.status === "CANCELLED") ??
        null
      : null;

  return (
    <AppShell
      activeNav="invoices"
      breadcrumb="VEHICLE PASSPORT / INVOICES / NEW"
      title={si ? "නව ඉන්වොයිස් එකක් සාදන්න" : "Generate Invoice"}
    >
      <div>
        <Link
          href="/invoices"
          className="text-sm text-[#50E3E8] hover:underline"
        >
          ← Back to Invoices
        </Link>
        <h1 className="mt-2 text-2xl font-bold md:text-3xl">
          {si
            ? "සම්පූර්ණ කළ Job Card එකෙන් ඉන්වොයිස් සාදන්න"
            : "Generate Invoice from Completed Job Card"}
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Invoice Number auto-assigned:{" "}
          <span className="font-mono text-[#50E3E8]">
            INV-{previewDateCode}-XXXX
          </span>
        </p>
      </div>

      {dbError && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          <p className="font-semibold">PostgreSQL Database Notice</p>
          <p className="mt-1 text-xs opacity-90">{dbError}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* JOB CARD & CUSTOMER SELECTION */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
            <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
              1. SELECT COMPLETED JOB CARD *
            </p>
            <h2 className="mt-1 text-lg font-bold">Eligible Job Cards</h2>
            <p className="mt-1 text-xs text-slate-400">
              Only COMPLETED or VERIFIED job cards without an active invoice can
              be billed.
            </p>

            <select
              required
              value={selectedJobId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedJobId(nextId);
                if (!nextId) setJobPreview(null);
              }}
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            >
              <option value="">
                {jobsLoading
                  ? "Loading completed job cards..."
                  : "-- Select Completed Job Card --"}
              </option>
              {jobOptions.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.jobNumber} · {job.vehicle.registrationNo} (
                  {job.status}) · {formatCurrencyLkr(job.grandTotal)}
                </option>
              ))}
            </select>

            {!jobsLoading && jobOptions.length === 0 && !dbError && (
              <p className="mt-3 rounded-xl bg-[#0B1018] p-3 text-xs text-slate-400">
                No unbilled completed job cards available. Mark a job card as
                COMPLETED in{" "}
                <Link
                  href="/job-cards"
                  className="text-[#50E3E8] hover:underline"
                >
                  Job Cards
                </Link>{" "}
                first.
              </p>
            )}

            {jobPreview?.invoice && (
              <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
                Active invoice{" "}
                <Link
                  href={`/invoices/${jobPreview.invoice.id}`}
                  className="font-bold underline"
                >
                  {jobPreview.invoice.invoiceNumber}
                </Link>{" "}
                already exists for this job card. Duplicate active invoices are
                prevented.
              </div>
            )}

            {priorCancelledInvoice && (
              <div className="mt-3 rounded-xl border border-[#50E3E8]/30 bg-[#50E3E8]/10 p-3 text-xs text-[#50E3E8]">
                Previous invoice{" "}
                <Link
                  href={`/invoices/${priorCancelledInvoice.id}`}
                  className="font-bold underline"
                >
                  {priorCancelledInvoice.invoiceNumber}
                </Link>{" "}
                was cancelled/refunded. Submitting will generate a replacement
                invoice linked to that record.
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-wider text-[#8295FF]">
                2. BILLING CUSTOMER *
              </p>
              <Link
                href="/customers?add=1"
                className="text-xs text-[#50E3E8] hover:underline"
              >
                + Add Customer
              </Link>
            </div>
            <h2 className="mt-1 text-lg font-bold">Customer Link</h2>

            <select
              required
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
            >
              <option value="">-- Select Customer --</option>
              {customerOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? ` · ${c.phone}` : ""}
                  {c.nic ? ` · NIC: ${c.nic}` : ""}
                </option>
              ))}
            </select>

            <p className="mt-3 text-xs text-slate-400">
              Pre-populated from the job card customer or current registered
              vehicle owner.
            </p>
          </div>
        </div>

        {/* JOB CARD LINE ITEMS PREVIEW */}
        {previewLoading ? (
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 text-sm text-slate-400">
            Loading job card services and spare parts...
          </div>
        ) : (
          jobPreview && (
            <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
                    JOB BREAKDOWN PREVIEW · {jobPreview.jobNumber}
                  </p>
                  <h3 className="mt-1 text-lg font-bold">
                    {jobPreview.vehicle.registrationNo} ·{" "}
                    {[
                      jobPreview.vehicle.make,
                      jobPreview.vehicle.model,
                      jobPreview.vehicle.year,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </h3>
                </div>
                <span className="rounded-full bg-[#50E3E8]/10 px-3 py-1 text-xs font-semibold text-[#50E3E8]">
                  {jobPreview.status}
                </span>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-xl bg-[#0B1018] p-4">
                  <p className="text-xs font-semibold text-slate-400">
                    SERVICE TASKS ({activeTasks.length})
                  </p>
                  {activeTasks.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      No active labour tasks recorded.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-xs">
                      {activeTasks.map((t) => (
                        <li
                          key={t.id}
                          className="flex justify-between gap-2 border-b border-white/5 pb-1.5 last:border-0"
                        >
                          <span className="text-slate-200">
                            {t.description}
                          </span>
                          <span className="font-semibold text-[#50E3E8]">
                            {formatCurrencyLkr(t.labourCost)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B1018] p-4">
                  <p className="text-xs font-semibold text-slate-400">
                    SPARE PARTS ({jobPreview.parts.length})
                  </p>
                  {jobPreview.parts.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      No spare parts recorded.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 text-xs">
                      {jobPreview.parts.map((p) => (
                        <li
                          key={p.id}
                          className="flex justify-between gap-2 border-b border-white/5 pb-1.5 last:border-0"
                        >
                          <span className="text-slate-200">
                            {p.partName} (x{p.quantity})
                          </span>
                          <span className="font-semibold text-[#A8B3FF]">
                            {formatCurrencyLkr(p.totalPrice)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )
        )}

        {/* GARAGE DETAILS, TAX & DISCOUNT */}
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6">
          <p className="text-xs font-semibold tracking-wider text-[#50E3E8]">
            3. GARAGE CONTACT, TAX & DISCOUNT
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs text-slate-400">Garage Name *</label>
              <input
                required
                value={garageName}
                onChange={(e) => setGarageName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Garage Phone</label>
              <input
                value={garagePhone}
                onChange={(e) => setGaragePhone(e.target.value)}
                placeholder="+94 11 234 5678"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Garage Email</label>
              <input
                type="email"
                value={garageEmail}
                onChange={(e) => setGarageEmail(e.target.value)}
                placeholder="billing@garage.lk"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Initial Status</label>
              <select
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as "ISSUED" | "DRAFT")
                }
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              >
                <option value="ISSUED">ISSUED (Ready for Payment)</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="text-xs text-slate-400">Garage Address</label>
              <input
                value={garageAddress}
                onChange={(e) => setGarageAddress(e.target.value)}
                placeholder="No. 120, Galle Road, Colombo"
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Issue Date *</label>
              <input
                required
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Discount (LKR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">Tax / VAT (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="text-xs text-slate-400">Invoice Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment instructions, warranty notes..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#0B1018] px-4 py-3 text-sm text-white outline-none focus:border-[#50E3E8]"
              />
            </div>
          </div>
        </div>

        {/* TOTALS & SUBMIT */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-400">Labour Subtotal</p>
              <p className="mt-1 font-bold text-white">
                {formatCurrencyLkr(previewAmounts.labourSubtotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Parts Subtotal</p>
              <p className="mt-1 font-bold text-white">
                {formatCurrencyLkr(previewAmounts.partsSubtotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Discount</p>
              <p className="mt-1 font-bold text-amber-300">
                -{formatCurrencyLkr(previewAmounts.discount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">
                Tax ({previewAmounts.taxRate}%)
              </p>
              <p className="mt-1 font-bold text-white">
                {formatCurrencyLkr(previewAmounts.taxAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Grand Total</p>
              <p className="mt-1 text-lg font-bold text-[#50E3E8]">
                {formatCurrencyLkr(previewAmounts.grandTotal)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/invoices"
              className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-300 hover:text-white"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting || Boolean(jobPreview?.invoice)}
              className="rounded-xl bg-[#50E3E8] px-6 py-3 text-sm font-bold text-[#0B1018] transition hover:bg-[#79F0F2] disabled:opacity-50"
            >
              {submitting ? "Generating Invoice..." : "Generate Invoice →"}
            </button>
          </div>
        </div>

        {submitError && (
          <div className="rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
            {submitError}
          </div>
        )}
      </form>
    </AppShell>
  );
}

export default function NewInvoicePage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="invoices"
          breadcrumb="VEHICLE PASSPORT / INVOICES / NEW"
        >
          <p className="py-20 text-center text-slate-400">
            Loading invoice generator...
          </p>
        </AppShell>
      }
    >
      <NewInvoiceContent />
    </Suspense>
  );
}
