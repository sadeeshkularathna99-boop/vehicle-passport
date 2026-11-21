"use client";

import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { jsPDF } from "jspdf";
import AppShell from "@/components/AppShell";
import {
  formatCurrencyLkr,
  getColomboDateInputValue,
  toMoneyNumber,
} from "@/lib/jobCards";
import {
  invoiceStatusBadgeClass,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  paymentStatusBadgeClass,
} from "@/lib/invoices";
import type { PaymentMethod } from "@/generated/prisma/enums";

interface PaymentItem {
  id: string;
  amount: string | number;
  isRefund: boolean;
  method: PaymentMethod;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  recordedBy: string | null;
  createdAt: string;
}

interface InvoiceDetail {
  id: string;
  invoiceNumber: string;
  garageName: string;
  garagePhone: string | null;
  garageEmail: string | null;
  garageAddress: string | null;
  issueDate: string;
  dueDate: string | null;
  labourSubtotal: string | number;
  partsSubtotal: string | number;
  discount: string | number;
  taxRate: string | number;
  taxAmount: string | number;
  grandTotal: string | number;
  paidAmount: string | number;
  balanceDue: string | number;
  status: string;
  paymentStatus: string;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  replacesInvoice: {
    id: string;
    invoiceNumber: string;
  } | null;
  replacedByInvoice: {
    id: string;
    invoiceNumber: string;
  } | null;
  jobCard: {
    id: string;
    jobNumber: string;
    status: string;
    mileage: number | null;
    assignedTechnician: string | null;
    requestedServices: string | null;
    customerComplaints: string | null;
    tasks: Array<{
      id: string;
      description: string;
      labourCost: string | number;
      assignedTechnician: string | null;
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
  };
  vehicle: {
    id: string;
    registrationNo: string;
    make: string | null;
    model: string | null;
    year: number | null;
    chassisNumber: string | null;
  };
  customer: {
    id: string;
    name: string;
    phone: string | null;
    nic: string | null;
    email: string | null;
    address: string | null;
  };
  payments: PaymentItem[];
}

function InvoiceDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;

  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dbNotConfigured, setDbNotConfigured] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [pdfGenerating, setPdfGenerating] = useState(false);

  // Payment / Refund modal
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"payment" | "refund">(
    "payment"
  );
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    method: "CASH" as PaymentMethod,
    paymentDate: getColomboDateInputValue(),
    referenceNumber: "",
    recordedBy: "",
    notes: "",
  });
  const [savingPayment, setSavingPayment] = useState(false);

  // Edit unpaid invoice modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    garageName: "",
    garagePhone: "",
    garageEmail: "",
    garageAddress: "",
    dueDate: "",
    discount: "0",
    taxRate: "0",
    notes: "",
  });

  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch(`/api/invoices/${id}`);
        const result = await response.json();
        if (!active) return;

        if (!response.ok) {
          setDbNotConfigured(response.status === 503);
          setError(result.message || "Unable to load invoice.");
          setInvoice(null);
          return;
        }

        setDbNotConfigured(false);
        setError("");
        setInvoice(result.data);
      } catch {
        if (active) {
          setError("Unable to connect to the server.");
          setInvoice(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, refreshTick]);

  useEffect(() => {
    if (searchParams.get("print") === "1" && invoice && !loading) {
      const timer = setTimeout(() => {
        window.print();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [searchParams, invoice, loading]);

  function openPaymentDialog(mode: "payment" | "refund") {
    if (!invoice) return;
    setActionError("");
    setPaymentMode(mode);
    setPaymentForm({
      amount:
        mode === "payment"
          ? String(toMoneyNumber(invoice.balanceDue).toFixed(2))
          : String(toMoneyNumber(invoice.paidAmount).toFixed(2)),
      method: "CASH",
      paymentDate: getColomboDateInputValue(),
      referenceNumber: "",
      recordedBy: "",
      notes: "",
    });
    setShowPaymentModal(true);
  }

  async function handlePaymentSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingPayment(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/invoices/${id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(paymentForm.amount),
          isRefund: paymentMode === "refund",
          method: paymentForm.method,
          paymentDate: paymentForm.paymentDate,
          referenceNumber: paymentForm.referenceNumber || null,
          recordedBy: paymentForm.recordedBy || null,
          notes: paymentForm.notes || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to record transaction.");
        return;
      }

      setShowPaymentModal(false);
      setNotice(
        paymentMode === "refund"
          ? "Refund recorded successfully."
          : "Payment recorded successfully."
      );
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setSavingPayment(false);
    }
  }

  function openEditDialog() {
    if (!invoice) return;
    setActionError("");
    setEditForm({
      garageName: invoice.garageName || "",
      garagePhone: invoice.garagePhone || "",
      garageEmail: invoice.garageEmail || "",
      garageAddress: invoice.garageAddress || "",
      dueDate: invoice.dueDate ? invoice.dueDate.slice(0, 10) : "",
      discount: String(toMoneyNumber(invoice.discount)),
      taxRate: String(toMoneyNumber(invoice.taxRate)),
      notes: invoice.notes || "",
    });
    setShowEditModal(true);
  }

  async function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEditSaving(true);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(`/api/invoices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          garageName: editForm.garageName,
          garagePhone: editForm.garagePhone || null,
          garageEmail: editForm.garageEmail || null,
          garageAddress: editForm.garageAddress || null,
          dueDate: editForm.dueDate || null,
          ...(canEditFinancialTerms
            ? {
                discount: Number(editForm.discount || 0),
                taxRate: Number(editForm.taxRate || 0),
              }
            : {}),
          notes: editForm.notes || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to update invoice.");
        return;
      }
      setShowEditModal(false);
      setNotice("Invoice updated successfully.");
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setEditSaving(false);
    }
  }

  async function handleStatusUpdate(nextStatus: string) {
    setStatusBusy(true);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch(`/api/invoices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const result = await response.json();
      if (!response.ok) {
        setActionError(result.message || "Unable to update invoice status.");
        return;
      }
      setNotice(`Invoice status updated to ${nextStatus}.`);
      setRefreshTick((t) => t + 1);
    } catch {
      setActionError("Unable to connect to the server.");
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleDownloadPdf() {
    if (!invoice) return;
    setPdfGenerating(true);
    try {
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      let y = 44;

      // Header band
      doc.setFillColor(11, 16, 24);
      doc.rect(0, 0, pageWidth, 95, "F");

      doc.setTextColor(80, 227, 232);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("VEHICLE PASSPORT · TAX INVOICE", 40, y);

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(20);
      doc.text(invoice.invoiceNumber, 40, y + 24);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(invoice.garageName, pageWidth - 40, y, { align: "right" });
      if (invoice.garagePhone) {
        doc.text(invoice.garagePhone, pageWidth - 40, y + 14, {
          align: "right",
        });
      }
      if (invoice.garageEmail) {
        doc.text(invoice.garageEmail, pageWidth - 40, y + 28, {
          align: "right",
        });
      }
      if (invoice.garageAddress) {
        doc.text(invoice.garageAddress, pageWidth - 40, y + 42, {
          align: "right",
        });
      }

      y = 122;
      doc.setTextColor(20, 24, 34);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Bill To:", 40, y);
      doc.text("Vehicle & Job Details:", 300, y);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(invoice.customer.name, 40, y + 16);
      if (invoice.customer.phone) {
        doc.text(`Phone: ${invoice.customer.phone}`, 40, y + 30);
      }
      if (invoice.customer.nic) {
        doc.text(`NIC: ${invoice.customer.nic}`, 40, y + 44);
      }
      if (invoice.customer.address) {
        doc.text(invoice.customer.address, 40, y + 58, { maxWidth: 230 });
      }

      doc.text(
        `Vehicle: ${invoice.vehicle.registrationNo} (${[
          invoice.vehicle.make,
          invoice.vehicle.model,
          invoice.vehicle.year,
        ]
          .filter(Boolean)
          .join(" ")})`,
        300,
        y + 16
      );
      doc.text(`Job Card: ${invoice.jobCard.jobNumber}`, 300, y + 30);
      doc.text(
        `Issue Date: ${new Date(invoice.issueDate).toLocaleDateString()}`,
        300,
        y + 44
      );
      if (invoice.dueDate) {
        doc.text(
          `Due Date: ${new Date(invoice.dueDate).toLocaleDateString()}`,
          300,
          y + 58
        );
      }
      doc.text(
        `Status: ${invoice.status} / ${invoice.paymentStatus}`,
        300,
        y + 72
      );

      y = 225;
      doc.setDrawColor(210, 215, 225);
      doc.line(40, y, pageWidth - 40, y);
      y += 20;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Service Tasks & Labour", 40, y);
      y += 16;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      const activeTasks = invoice.jobCard.tasks.filter(
        (t) => t.status !== "CANCELLED"
      );
      if (activeTasks.length === 0) {
        doc.text("No service tasks listed.", 40, y);
        y += 16;
      } else {
        for (const task of activeTasks) {
          if (y > 740) {
            doc.addPage();
            y = 48;
          }
          doc.text(task.description, 40, y, { maxWidth: 380 });
          doc.text(
            formatCurrencyLkr(task.labourCost),
            pageWidth - 40,
            y,
            { align: "right" }
          );
          y += 16;
        }
      }

      y += 12;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Spare Parts", 40, y);
      y += 16;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      if (invoice.jobCard.parts.length === 0) {
        doc.text("No spare parts used.", 40, y);
        y += 16;
      } else {
        for (const part of invoice.jobCard.parts) {
          if (y > 740) {
            doc.addPage();
            y = 48;
          }
          const partLabel = `${part.partName}${
            part.partNumber ? ` [${part.partNumber}]` : ""
          } — Qty ${part.quantity} x ${formatCurrencyLkr(part.unitPrice)}`;
          doc.text(partLabel, 40, y, { maxWidth: 380 });
          doc.text(
            formatCurrencyLkr(part.totalPrice),
            pageWidth - 40,
            y,
            { align: "right" }
          );
          y += 16;
        }
      }

      y += 16;
      if (y > 660) {
        doc.addPage();
        y = 48;
      }
      doc.line(300, y, pageWidth - 40, y);
      y += 18;

      const summaryRows: Array<[string, string, boolean?]> = [
        ["Labour Subtotal:", formatCurrencyLkr(invoice.labourSubtotal)],
        ["Parts Subtotal:", formatCurrencyLkr(invoice.partsSubtotal)],
        ["Discount:", `-${formatCurrencyLkr(invoice.discount)}`],
        [
          `Tax / VAT (${toMoneyNumber(invoice.taxRate)}%):`,
          formatCurrencyLkr(invoice.taxAmount),
        ],
        ["Grand Total:", formatCurrencyLkr(invoice.grandTotal), true],
        ["Total Paid:", formatCurrencyLkr(invoice.paidAmount)],
        ["Balance Due:", formatCurrencyLkr(invoice.balanceDue), true],
      ];

      for (const [label, val, bold] of summaryRows) {
        doc.setFont("helvetica", bold ? "bold" : "normal");
        doc.setFontSize(bold ? 11 : 10);
        doc.text(label, 310, y);
        doc.text(val, pageWidth - 40, y, { align: "right" });
        y += 16;
      }

      doc.save(`${invoice.invoiceNumber}.pdf`);
    } finally {
      setPdfGenerating(false);
    }
  }

  const grandTotalNum = toMoneyNumber(invoice?.grandTotal);
  const paidNum = toMoneyNumber(invoice?.paidAmount);
  const balanceNum = toMoneyNumber(invoice?.balanceDue);
  const canEditInvoice = Boolean(invoice && invoice.status !== "CANCELLED");
  const canEditFinancialTerms = Boolean(
    invoice &&
      invoice.status === "DRAFT" &&
      invoice.paymentStatus === "UNPAID" &&
      paidNum === 0 &&
      invoice.payments.length === 0
  );

  return (
    <AppShell
      activeNav="invoices"
      breadcrumb={`VEHICLE PASSPORT / INVOICES / ${
        invoice?.invoiceNumber ?? "DETAIL"
      }`}
      title={
        invoice
          ? `${invoice.invoiceNumber} · ${invoice.vehicle.registrationNo}`
          : "Invoice Detail"
      }
    >
      {/* ACTION BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/invoices"
          className="text-sm text-[#50E3E8] hover:underline"
        >
          ← Back to Invoices
        </Link>

        {invoice && (
          <div className="flex flex-wrap gap-2">
            {canEditInvoice && (
              <button
                type="button"
                onClick={openEditDialog}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#50E3E8]"
              >
                Edit Invoice
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-[#50E3E8]"
            >
              Print Invoice
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={pdfGenerating}
              className="rounded-xl bg-[#50E3E8] px-4 py-2 text-xs font-bold text-[#0B1018] hover:bg-[#79F0F2] disabled:opacity-50"
            >
              {pdfGenerating ? "Generating PDF..." : "Download PDF"}
            </button>
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-12 text-center text-slate-400">
          Loading invoice from PostgreSQL...
        </div>
      )}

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
              : "Unable to Load Invoice"}
          </p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#50E3E8]/30 bg-[#50E3E8]/10 px-4 py-3 text-sm text-[#50E3E8] print:hidden">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-300 print:hidden">
          {actionError}
        </div>
      )}

      {invoice && (
        <div className="space-y-6 print:text-black">
          {/* INVOICE HEADER */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                  TAX INVOICE
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <h1 className="font-mono text-2xl font-bold text-white print:text-black md:text-3xl">
                    {invoice.invoiceNumber}
                  </h1>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${invoiceStatusBadgeClass(
                      invoice.status
                    )} print:border-slate-400 print:bg-transparent print:text-black`}
                  >
                    {invoice.status}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${paymentStatusBadgeClass(
                      invoice.paymentStatus
                    )} print:border-slate-400 print:bg-transparent print:text-black`}
                  >
                    {invoice.paymentStatus}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-400 print:text-slate-700">
                  Issue Date: {new Date(invoice.issueDate).toLocaleDateString()}
                  {invoice.dueDate
                    ? ` · Due Date: ${new Date(
                        invoice.dueDate
                      ).toLocaleDateString()}`
                    : ""}
                </p>
                {(invoice.replacesInvoice || invoice.replacedByInvoice) && (
                  <p className="mt-1 text-xs text-slate-400 print:text-slate-700">
                    {invoice.replacesInvoice && (
                      <>
                        Replaces{" "}
                        <Link
                          href={`/invoices/${invoice.replacesInvoice.id}`}
                          className="font-mono font-semibold text-[#50E3E8] hover:underline print:text-black"
                        >
                          {invoice.replacesInvoice.invoiceNumber}
                        </Link>
                      </>
                    )}
                    {invoice.replacesInvoice &&
                      invoice.replacedByInvoice &&
                      " · "}
                    {invoice.replacedByInvoice && (
                      <>
                        Replaced by{" "}
                        <Link
                          href={`/invoices/${invoice.replacedByInvoice.id}`}
                          className="font-mono font-semibold text-[#50E3E8] hover:underline print:text-black"
                        >
                          {invoice.replacedByInvoice.invoiceNumber}
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>

              <div className="text-left sm:text-right text-xs text-slate-300 print:text-black">
                <p className="text-base font-bold text-white print:text-black">
                  {invoice.garageName}
                </p>
                {invoice.garagePhone && <p>{invoice.garagePhone}</p>}
                {invoice.garageEmail && <p>{invoice.garageEmail}</p>}
                {invoice.garageAddress && <p>{invoice.garageAddress}</p>}
              </div>
            </div>

            {/* WORKFLOW & PAYMENT ACTION BUTTONS */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 print:hidden">
              <div className="flex flex-wrap gap-2">
                {invoice.status !== "CANCELLED" && balanceNum > 0 && (
                  <button
                    type="button"
                    onClick={() => openPaymentDialog("payment")}
                    className="rounded-xl bg-[#50E3E8] px-5 py-2.5 text-xs font-bold text-[#0B1018] hover:bg-[#79F0F2]"
                  >
                    + Record Payment
                  </button>
                )}

                {invoice.status !== "CANCELLED" && paidNum > 0 && (
                  <button
                    type="button"
                    onClick={() => openPaymentDialog("refund")}
                    className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
                  >
                    Record Refund
                  </button>
                )}

                {invoice.status === "DRAFT" && (
                  <button
                    type="button"
                    disabled={statusBusy}
                    onClick={() => void handleStatusUpdate("ISSUED")}
                    className="rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-bold text-[#0B1018] hover:bg-emerald-300 disabled:opacity-50"
                  >
                    Issue Invoice
                  </button>
                )}

                {invoice.status === "ISSUED" && paidNum === 0 && (
                  <button
                    type="button"
                    disabled={statusBusy}
                    onClick={() => void handleStatusUpdate("OVERDUE")}
                    className="rounded-xl border border-red-400/35 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-400/10 disabled:opacity-50"
                  >
                    Mark Overdue
                  </button>
                )}

                {invoice.status !== "CANCELLED" &&
                  invoice.status !== "PAID" &&
                  grandTotalNum === 0 && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleStatusUpdate("PAID")}
                      className="rounded-xl bg-[#50E3E8] px-5 py-2.5 text-xs font-bold text-[#0B1018] hover:bg-[#79F0F2] disabled:opacity-50"
                    >
                      Mark Paid (LKR 0.00)
                    </button>
                  )}

                {invoice.status !== "CANCELLED" && paidNum === 0 && (
                  <button
                    type="button"
                    disabled={statusBusy}
                    onClick={() => void handleStatusUpdate("CANCELLED")}
                    className="rounded-xl border border-red-400/35 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-400/10 disabled:opacity-50"
                  >
                    Cancel Invoice
                  </button>
                )}

                {invoice.status === "CANCELLED" &&
                  !invoice.replacedByInvoice && (
                    <Link
                      href={`/invoices/new?jobCardId=${invoice.jobCard.id}`}
                      className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-400/20"
                    >
                      + Generate Replacement Invoice →
                    </Link>
                  )}
              </div>

              <div className="flex items-center gap-4 text-xs">
                <span>
                  Paid:{" "}
                  <strong className="text-[#50E3E8]">
                    {formatCurrencyLkr(invoice.paidAmount)}
                  </strong>
                </span>
                <span>
                  Balance:{" "}
                  <strong className="text-amber-300">
                    {formatCurrencyLkr(invoice.balanceDue)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* CUSTOMER, VEHICLE & JOB LINKS */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-5 print:border-slate-300 print:bg-white">
              <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                BILL TO (CUSTOMER)
              </p>
              <h3 className="mt-2 text-lg font-bold">
                <Link
                  href={`/customers/${invoice.customer.id}`}
                  className="hover:text-[#50E3E8]"
                >
                  {invoice.customer.name}
                </Link>
              </h3>
              <div className="mt-2 space-y-1 text-xs text-slate-400 print:text-slate-700">
                <p>Phone: {invoice.customer.phone || "Not provided"}</p>
                <p>NIC: {invoice.customer.nic || "Not provided"}</p>
                <p>Email: {invoice.customer.email || "Not provided"}</p>
                {invoice.customer.address && (
                  <p>Address: {invoice.customer.address}</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-5 print:border-slate-300 print:bg-white">
              <p className="text-xs font-semibold tracking-wider text-[#8295FF] print:text-black">
                VEHICLE & JOB CARD
              </p>
              <h3 className="mt-2 text-lg font-bold">
                <Link
                  href={`/vehicles/${invoice.vehicle.id}`}
                  className="hover:text-[#50E3E8]"
                >
                  {invoice.vehicle.registrationNo}
                </Link>{" "}
                <span className="text-sm font-normal text-slate-400 print:text-slate-700">
                  {[
                    invoice.vehicle.make,
                    invoice.vehicle.model,
                    invoice.vehicle.year,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </span>
              </h3>
              <div className="mt-2 space-y-1 text-xs text-slate-400 print:text-slate-700">
                <p>
                  Job Card:{" "}
                  <Link
                    href={`/job-cards/${invoice.jobCard.id}`}
                    className="font-mono font-semibold text-[#50E3E8] hover:underline print:text-black"
                  >
                    {invoice.jobCard.jobNumber}
                  </Link>
                </p>
                <p>
                  Odometer:{" "}
                  {invoice.jobCard.mileage !== null
                    ? `${invoice.jobCard.mileage.toLocaleString()} km`
                    : "Not recorded"}
                </p>
                {invoice.jobCard.assignedTechnician && (
                  <p>Technician: {invoice.jobCard.assignedTechnician}</p>
                )}
              </div>
            </div>
          </div>

          {/* LINE ITEMS: SERVICES & SPARE PARTS */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <h2 className="text-lg font-bold">Services & Spare Parts</h2>

            <div className="mt-4">
              <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                SERVICE DESCRIPTIONS & LABOUR CHARGES
              </p>
              {invoice.jobCard.tasks.filter((t) => t.status !== "CANCELLED")
                .length === 0 ? (
                <p className="mt-2 rounded-xl bg-[#0B1018] p-3 text-xs text-slate-400 print:bg-slate-50">
                  {invoice.jobCard.requestedServices ||
                    invoice.jobCard.customerComplaints ||
                    "No labour items listed."}
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase text-slate-500 print:border-slate-300">
                        <th className="py-2 pr-4">Service Task</th>
                        <th className="py-2 pr-4">Technician</th>
                        <th className="py-2 text-right">Labour Charge</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.jobCard.tasks
                        .filter((t) => t.status !== "CANCELLED")
                        .map((task) => (
                          <tr
                            key={task.id}
                            className="border-b border-white/5 print:border-slate-200"
                          >
                            <td className="py-3 pr-4 font-medium">
                              {task.description}
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-400 print:text-slate-700">
                              {task.assignedTechnician || "—"}
                            </td>
                            <td className="py-3 text-right font-semibold">
                              {formatCurrencyLkr(task.labourCost)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-6">
              <p className="text-xs font-semibold tracking-wider text-[#8295FF] print:text-black">
                SPARE PARTS & QUANTITIES
              </p>
              {invoice.jobCard.parts.length === 0 ? (
                <p className="mt-2 rounded-xl bg-[#0B1018] p-3 text-xs text-slate-400 print:bg-slate-50">
                  No spare parts used on this job.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs uppercase text-slate-500 print:border-slate-300">
                        <th className="py-2 pr-4">Part Name</th>
                        <th className="py-2 pr-4">Part No.</th>
                        <th className="py-2 pr-4">Qty</th>
                        <th className="py-2 pr-4">Unit Price</th>
                        <th className="py-2 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.jobCard.parts.map((part) => (
                        <tr
                          key={part.id}
                          className="border-b border-white/5 print:border-slate-200"
                        >
                          <td className="py-3 pr-4 font-medium">
                            {part.partName}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-400 print:text-slate-700">
                            {part.partNumber || "—"}
                          </td>
                          <td className="py-3 pr-4">{part.quantity}</td>
                          <td className="py-3 pr-4 text-slate-300 print:text-black">
                            {formatCurrencyLkr(part.unitPrice)}
                          </td>
                          <td className="py-3 text-right font-semibold">
                            {formatCurrencyLkr(part.totalPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* FINANCIAL TOTALS */}
            <div className="mt-6 grid gap-6 border-t border-white/10 pt-6 md:grid-cols-2 print:border-slate-300">
              <div className="text-xs text-slate-400 print:text-slate-700">
                <p className="font-semibold uppercase tracking-wider text-slate-500">
                  NOTES
                </p>
                <p className="mt-2 whitespace-pre-wrap">
                  {invoice.notes || "Thank you for choosing Vehicle Passport."}
                </p>
                {invoice.cancelReason && (
                  <p className="mt-2 text-red-300 print:text-black">
                    Cancellation / Refund Note: {invoice.cancelReason}
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl bg-[#0B1018] p-4 text-sm print:border print:border-slate-300 print:bg-slate-50">
                <div className="flex justify-between">
                  <span className="text-slate-400 print:text-slate-700">
                    Labour Subtotal
                  </span>
                  <span>{formatCurrencyLkr(invoice.labourSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 print:text-slate-700">
                    Parts Subtotal
                  </span>
                  <span>{formatCurrencyLkr(invoice.partsSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 print:text-slate-700">
                    Discount
                  </span>
                  <span className="text-amber-300 print:text-black">
                    -{formatCurrencyLkr(invoice.discount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 print:text-slate-700">
                    Tax / VAT ({toMoneyNumber(invoice.taxRate)}%)
                  </span>
                  <span>{formatCurrencyLkr(invoice.taxAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-2 text-base font-bold print:border-slate-300">
                  <span>Grand Total</span>
                  <span className="text-[#50E3E8] print:text-black">
                    {formatCurrencyLkr(invoice.grandTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 print:text-slate-700">
                    Total Paid
                  </span>
                  <span className="font-semibold text-[#50E3E8] print:text-black">
                    {formatCurrencyLkr(invoice.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold">
                  <span className="text-slate-300 print:text-black">
                    Outstanding Balance
                  </span>
                  <span className="text-amber-300 print:text-black">
                    {formatCurrencyLkr(invoice.balanceDue)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* PAYMENT HISTORY LEDGER */}
          <div className="rounded-2xl border border-white/10 bg-[#151E2B] p-6 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#50E3E8] print:text-black">
                  PAYMENT LEDGER
                </p>
                <h2 className="mt-1 text-lg font-bold">
                  Payment History ({invoice.payments.length})
                </h2>
              </div>
              {invoice.status !== "CANCELLED" && balanceNum > 0 && (
                <button
                  type="button"
                  onClick={() => openPaymentDialog("payment")}
                  className="rounded-xl border border-[#50E3E8]/40 px-4 py-2 text-xs font-bold text-[#50E3E8] hover:bg-[#50E3E8]/10 print:hidden"
                >
                  + Record Payment
                </button>
              )}
            </div>

            {invoice.payments.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#0B1018] p-4 text-sm text-slate-400 print:bg-slate-50">
                No payments recorded yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs uppercase text-slate-500 print:border-slate-300">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 pr-4">Type</th>
                      <th className="py-2 pr-4">Method</th>
                      <th className="py-2 pr-4">Reference</th>
                      <th className="py-2 pr-4">Recorded By</th>
                      <th className="py-2 pr-4">Notes</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.payments.map((p) => (
                      <tr
                        key={p.id}
                        className="border-b border-white/5 print:border-slate-200"
                      >
                        <td className="py-3 pr-4 text-xs">
                          {new Date(p.paymentDate).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              p.isRefund
                                ? "bg-amber-400/15 text-amber-300"
                                : "bg-[#50E3E8]/15 text-[#50E3E8]"
                            }`}
                          >
                            {p.isRefund ? "REFUND" : "PAYMENT"}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-400 print:text-slate-700">
                          {p.referenceNumber || "—"}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400 print:text-slate-700">
                          {p.recordedBy || "—"}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400 print:text-slate-700">
                          {p.notes || "—"}
                        </td>
                        <td
                          className={`py-3 text-right font-bold ${
                            p.isRefund
                              ? "text-amber-300 print:text-black"
                              : "text-[#50E3E8] print:text-black"
                          }`}
                        >
                          {p.isRefund ? "-" : ""}
                          {formatCurrencyLkr(p.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RECORD PAYMENT / REFUND MODAL */}
      {showPaymentModal && invoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="w-full max-w-md rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                {paymentMode === "refund"
                  ? "RECORD REFUND"
                  : "RECORD PAYMENT"}
              </p>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <h3 className="mt-2 text-xl font-bold">{invoice.invoiceNumber}</h3>
            <p className="mt-1 text-xs text-slate-400">
              {paymentMode === "refund"
                ? `Maximum refundable: ${formatCurrencyLkr(invoice.paidAmount)}`
                : `Outstanding balance: ${formatCurrencyLkr(invoice.balanceDue)}`}
            </p>

            <form onSubmit={handlePaymentSubmit} className="mt-4 space-y-3">
              <div>
                <label className="text-xs text-slate-400">Amount (LKR) *</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  max={
                    paymentMode === "refund"
                      ? toMoneyNumber(invoice.paidAmount)
                      : toMoneyNumber(invoice.balanceDue)
                  }
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, amount: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-slate-400">Method *</label>
                  <select
                    value={paymentForm.method}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        method: e.target.value as PaymentMethod,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-400">Date *</label>
                  <input
                    required
                    type="date"
                    value={paymentForm.paymentDate}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        paymentDate: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-slate-400">
                    Reference No.
                  </label>
                  <input
                    value={paymentForm.referenceNumber}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        referenceNumber: e.target.value,
                      })
                    }
                    placeholder="TXN / Receipt #"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Recorded By</label>
                  <input
                    value={paymentForm.recordedBy}
                    onChange={(e) =>
                      setPaymentForm({
                        ...paymentForm,
                        recordedBy: e.target.value,
                      })
                    }
                    placeholder="Cashier / Manager"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400">Notes</label>
                <textarea
                  rows={2}
                  value={paymentForm.notes}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, notes: e.target.value })
                  }
                  placeholder="Optional payment or refund notes..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingPayment}
                  className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50 ${
                    paymentMode === "refund"
                      ? "bg-amber-300 hover:bg-amber-200"
                      : "bg-[#50E3E8] hover:bg-[#79F0F2]"
                  }`}
                >
                  {savingPayment
                    ? "Saving..."
                    : paymentMode === "refund"
                      ? "Confirm Refund →"
                      : "Save Payment →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT UNPAID INVOICE MODAL */}
      {showEditModal && invoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 print:hidden">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#50E3E8]/30 bg-[#151E2B] p-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#50E3E8]">
                EDIT UNPAID INVOICE · {invoice.invoiceNumber}
              </p>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-sm text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-3">
              <div>
                <label className="text-xs text-slate-400">Garage Name *</label>
                <input
                  required
                  value={editForm.garageName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, garageName: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-slate-400">Garage Phone</label>
                  <input
                    value={editForm.garagePhone}
                    onChange={(e) =>
                      setEditForm({ ...editForm, garagePhone: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Garage Email</label>
                  <input
                    type="email"
                    value={editForm.garageEmail}
                    onChange={(e) =>
                      setEditForm({ ...editForm, garageEmail: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400">Garage Address</label>
                <input
                  value={editForm.garageAddress}
                  onChange={(e) =>
                    setEditForm({ ...editForm, garageAddress: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs text-slate-400">Due Date</label>
                  <input
                    type="date"
                    value={editForm.dueDate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, dueDate: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8]"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">
                    Discount (LKR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canEditFinancialTerms}
                    value={editForm.discount}
                    onChange={(e) =>
                      setEditForm({ ...editForm, discount: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8] disabled:cursor-not-allowed disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Tax / VAT (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    disabled={!canEditFinancialTerms}
                    value={editForm.taxRate}
                    onChange={(e) =>
                      setEditForm({ ...editForm, taxRate: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2.5 text-sm text-white outline-none focus:border-[#50E3E8] disabled:cursor-not-allowed disabled:opacity-50"
                  />
                </div>
              </div>

              {!canEditFinancialTerms && (
                <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
                  Discount and tax rate are locked once an invoice is issued or
                  has payment history. Only contact details, due date, and notes
                  can be edited.
                </p>
              )}

              <div>
                <label className="text-xs text-slate-400">Notes</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) =>
                    setEditForm({ ...editForm, notes: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0B1018] px-3 py-2 text-sm text-white outline-none focus:border-[#50E3E8]"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={editSaving}
                  className="flex-1 rounded-xl bg-[#50E3E8] px-4 py-3 text-sm font-bold text-[#0B1018] disabled:opacity-50"
                >
                  {editSaving ? "Saving..." : "Save Changes →"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-xl border border-white/15 px-4 py-3 text-sm text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function InvoiceDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell
          activeNav="invoices"
          breadcrumb="VEHICLE PASSPORT / INVOICES"
        >
          <p className="py-20 text-center text-slate-400">
            Loading invoice...
          </p>
        </AppShell>
      }
    >
      <InvoiceDetailContent />
    </Suspense>
  );
}
