import type {
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
} from "@/generated/prisma/enums";
import { fromCents, toCents } from "@/lib/jobCards";

export interface InvoiceLineItemsSnapshot {
  mileage: number | null;
  assignedTechnician: string | null;
  requestedServices: string | null;
  customerComplaints: string | null;
  tasks: Array<{
    id: string;
    description: string;
    labourCost: number;
    assignedTechnician: string | null;
    status: string;
  }>;
  parts: Array<{
    id: string;
    partName: string;
    partNumber: string | null;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
}

export const INVOICE_STATUSES: InvoiceStatus[] = [
  "DRAFT",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "OVERDUE",
  "CANCELLED",
];

export const PAYMENT_STATUSES: PaymentStatus[] = [
  "UNPAID",
  "PARTIALLY_PAID",
  "PAID",
  "REFUNDED",
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  "CASH",
  "CARD",
  "BANK_TRANSFER",
  "OTHER",
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  CARD: "Card",
  BANK_TRANSFER: "Bank Transfer",
  OTHER: "Other",
};

export function isInvoiceStatus(value: string): value is InvoiceStatus {
  return (INVOICE_STATUSES as string[]).includes(value);
}

export function isPaymentStatus(value: string): value is PaymentStatus {
  return (PAYMENT_STATUSES as string[]).includes(value);
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as string[]).includes(value);
}

export function calculateInvoiceAmounts(params: {
  labourSubtotal: unknown;
  partsSubtotal: unknown;
  discount: unknown;
  taxRate: unknown;
}) {
  const labourCents = Math.max(0, toCents(params.labourSubtotal));
  const partsCents = Math.max(0, toCents(params.partsSubtotal));
  const subtotalCents = labourCents + partsCents;
  const discountCents = Math.max(0, toCents(params.discount));
  const taxRateBasisPoints = Math.max(0, toCents(params.taxRate)); // 100% = 10000

  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round((taxableCents * taxRateBasisPoints) / 10000);
  const grandTotalCents = taxableCents + taxCents;

  return {
    labourSubtotal: fromCents(labourCents),
    partsSubtotal: fromCents(partsCents),
    subtotal: fromCents(subtotalCents),
    discount: fromCents(discountCents),
    taxableAmount: fromCents(taxableCents),
    taxRate: fromCents(taxRateBasisPoints),
    taxAmount: fromCents(taxCents),
    grandTotal: fromCents(grandTotalCents),
  };
}

export function invoiceStatusBadgeClass(status: string): string {
  switch (status) {
    case "PAID":
      return "border border-[#50E3E8]/35 bg-[#50E3E8]/15 text-[#50E3E8]";
    case "PARTIALLY_PAID":
      return "border border-[#8295FF]/35 bg-[#8295FF]/15 text-[#A8B3FF]";
    case "ISSUED":
      return "border border-emerald-400/35 bg-emerald-400/15 text-emerald-300";
    case "OVERDUE":
    case "CANCELLED":
      return "border border-red-400/35 bg-red-400/15 text-red-300";
    default:
      return "border border-amber-400/35 bg-amber-400/15 text-amber-300";
  }
}

export function paymentStatusBadgeClass(status: string): string {
  switch (status) {
    case "PAID":
      return "border border-[#50E3E8]/35 bg-[#50E3E8]/15 text-[#50E3E8]";
    case "PARTIALLY_PAID":
      return "border border-[#8295FF]/35 bg-[#8295FF]/15 text-[#A8B3FF]";
    case "REFUNDED":
      return "border border-slate-400/35 bg-slate-400/15 text-slate-300";
    default:
      return "border border-amber-400/35 bg-amber-400/15 text-amber-300";
  }
}
