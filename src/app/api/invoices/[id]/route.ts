import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type { InvoiceStatus, PaymentStatus } from "@/generated/prisma/enums";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { fromCents, toCents } from "@/lib/jobCards";
import {
  calculateInvoiceAmounts,
  type InvoiceLineItemsSnapshot,
  isInvoiceStatus,
} from "@/lib/invoices";
import { runWithTransactionRetry } from "@/lib/transactions";

function dbNotConfiguredResponse(error: DatabaseNotConfiguredError) {
  return NextResponse.json(
    {
      success: false,
      code: "DATABASE_NOT_CONFIGURED",
      message: error.message,
    },
    { status: 503 }
  );
}

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const d = new Date(`${text}T12:00:00.000+05:30`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return undefined;
  return d;
}

function parseSnapshot(raw: unknown): InvoiceLineItemsSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.tasks) || !Array.isArray(obj.parts)) return null;
  return obj as unknown as InvoiceLineItemsSnapshot;
}

// GET INVOICE DETAILS (USES SNAPSHOT LINE ITEMS WHEN AVAILABLE)
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;

    const invoice = await prisma.invoice.findUnique({
      where: { id },
      select: {
        id: true,
        invoiceNumber: true,
        jobCardId: true,
        vehicleId: true,
        customerId: true,
        replacesInvoiceId: true,
        replacesInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
          },
        },
        replacedByInvoice: {
          select: {
            id: true,
            invoiceNumber: true,
          },
        },
        garageName: true,
        garagePhone: true,
        garageEmail: true,
        garageAddress: true,
        issueDate: true,
        dueDate: true,
        labourSubtotal: true,
        partsSubtotal: true,
        discount: true,
        taxRate: true,
        taxAmount: true,
        grandTotal: true,
        paidAmount: true,
        balanceDue: true,
        status: true,
        paymentStatus: true,
        notes: true,
        lineItemsSnapshot: true,
        cancelledAt: true,
        cancelReason: true,
        createdAt: true,
        updatedAt: true,
        jobCard: {
          select: {
            id: true,
            jobNumber: true,
            status: true,
            mileage: true,
            assignedTechnician: true,
            requestedServices: true,
            customerComplaints: true,
            completedAt: true,
            tasks: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                description: true,
                labourCost: true,
                assignedTechnician: true,
                status: true,
              },
            },
            parts: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                partName: true,
                partNumber: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
              },
            },
          },
        },
        vehicle: {
          select: {
            id: true,
            registrationNo: true,
            make: true,
            model: true,
            year: true,
            chassisNumber: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            nic: true,
            email: true,
            address: true,
          },
        },
        payments: {
          orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            amount: true,
            isRefund: true,
            method: true,
            paymentDate: true,
            referenceNumber: true,
            notes: true,
            recordedBy: true,
            createdAt: true,
          },
        },
      },
    });

    if (!invoice) {
      return NextResponse.json(
        { success: false, message: "Invoice not found." },
        { status: 404 }
      );
    }

    const snapshot = parseSnapshot(invoice.lineItemsSnapshot);
    const { lineItemsSnapshot: _omitSnapshot, ...invoiceBase } = invoice;
    void _omitSnapshot;

    const responseData = snapshot
      ? {
          ...invoiceBase,
          jobCard: {
            ...invoiceBase.jobCard,
            mileage: snapshot.mileage ?? invoiceBase.jobCard.mileage,
            assignedTechnician:
              snapshot.assignedTechnician ??
              invoiceBase.jobCard.assignedTechnician,
            requestedServices:
              snapshot.requestedServices ??
              invoiceBase.jobCard.requestedServices,
            customerComplaints:
              snapshot.customerComplaints ??
              invoiceBase.jobCard.customerComplaints,
            tasks: snapshot.tasks,
            parts: snapshot.parts,
          },
        }
      : invoiceBase;

    return NextResponse.json({
      success: true,
      data: responseData,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Invoice detail error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load invoice." },
      { status: 500 }
    );
  }
}

// UPDATE INVOICE (STRICT IMMUTABILITY FOR ISSUED/PAID FINANCIALS + ZERO-TOTAL SETTLEMENT)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const hasStatusChange = "status" in body && body.status !== undefined;

    const dueDate =
      "dueDate" in body ? parseOptionalDate(body.dueDate) : undefined;
    if ("dueDate" in body && dueDate === undefined) {
      return NextResponse.json(
        { success: false, message: "Invalid due date." },
        { status: 400 }
      );
    }

    if (hasStatusChange) {
      const requestedStatus = String(body.status || "")
        .trim()
        .toUpperCase();
      if (!isInvoiceStatus(requestedStatus)) {
        return NextResponse.json(
          { success: false, message: "Invalid invoice status." },
          { status: 400 }
        );
      }
    }

    const updated = await runWithTransactionRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "Invoice" WHERE "id" = ${id} FOR UPDATE
          `;

          if (!lockedRows || lockedRows.length === 0) {
            return { error: "Invoice not found.", status: 404 as const };
          }

          const existing = await tx.invoice.findUnique({
            where: { id },
            select: {
              id: true,
              labourSubtotal: true,
              partsSubtotal: true,
              discount: true,
              taxRate: true,
              paidAmount: true,
              grandTotal: true,
              status: true,
              paymentStatus: true,
              _count: {
                select: { payments: true },
              },
            },
          });

          if (!existing) {
            return { error: "Invoice not found.", status: 404 as const };
          }

          if (existing.status === "CANCELLED") {
            return {
              error: "Cancelled invoices cannot be modified.",
              status: 400 as const,
            };
          }

          const paidCents = toCents(existing.paidAmount);
          const existingDiscountCents = toCents(existing.discount);
          const existingTaxRateCents = toCents(existing.taxRate);

          const rawDiscount =
            "discount" in body
              ? Number(body.discount ?? 0)
              : fromCents(existingDiscountCents);
          const rawTaxRate =
            "taxRate" in body
              ? Number(body.taxRate ?? 0)
              : fromCents(existingTaxRateCents);

          if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
            return {
              error: "Discount must be a non-negative number.",
              status: 400 as const,
            };
          }

          if (
            !Number.isFinite(rawTaxRate) ||
            rawTaxRate < 0 ||
            rawTaxRate > 100
          ) {
            return {
              error: "Tax / VAT rate must be between 0 and 100%.",
              status: 400 as const,
            };
          }

          const nextDiscountCents = toCents(rawDiscount);
          const nextTaxRateCents = toCents(rawTaxRate);
          const financialValuesChanged =
            nextDiscountCents !== existingDiscountCents ||
            nextTaxRateCents !== existingTaxRateCents;

          if (financialValuesChanged) {
            if (
              existing.status !== "DRAFT" ||
              existing.paymentStatus !== "UNPAID" ||
              paidCents > 0 ||
              existing._count.payments > 0
            ) {
              return {
                error:
                  "Financial amounts (discount and tax rate) are locked once an invoice has been issued or has payment history. Cancel or fully refund the invoice and generate a replacement invoice to change amounts.",
                status: 409 as const,
              };
            }
          }

          const labourCents = toCents(existing.labourSubtotal);
          const partsCents = toCents(existing.partsSubtotal);
          const subtotalCents = labourCents + partsCents;

          if (nextDiscountCents > subtotalCents) {
            return {
              error: `Discount cannot exceed subtotal (LKR ${fromCents(subtotalCents).toFixed(2)}).`,
              status: 400 as const,
            };
          }

          const totals = calculateInvoiceAmounts({
            labourSubtotal: fromCents(labourCents),
            partsSubtotal: fromCents(partsCents),
            discount: fromCents(nextDiscountCents),
            taxRate: fromCents(nextTaxRateCents),
          });
          const grandTotalCents = toCents(totals.grandTotal);

          let nextStatus: InvoiceStatus = existing.status;
          let nextPaymentStatus: PaymentStatus = existing.paymentStatus;
          let nextBalanceDue = fromCents(
            Math.max(0, grandTotalCents - paidCents)
          );
          let cancelledAt: Date | undefined;
          let cancelReason: string | null | undefined;

          if (hasStatusChange) {
            const requestedStatus = String(body.status)
              .trim()
              .toUpperCase() as InvoiceStatus;

            if (requestedStatus === "PARTIALLY_PAID") {
              return {
                error:
                  "PARTIALLY_PAID status is managed automatically by recorded payments.",
                status: 400 as const,
              };
            }

            if (requestedStatus === "PAID") {
              if (grandTotalCents > 0 && existing.paymentStatus !== "PAID") {
                return {
                  error:
                    "PAID status for non-zero invoices is managed automatically by recorded payments.",
                  status: 400 as const,
                };
              }
              nextStatus = "PAID";
              nextPaymentStatus = "PAID";
              nextBalanceDue = 0;
            } else if (requestedStatus === "CANCELLED") {
              if (paidCents > 0) {
                return {
                  error:
                    "Cannot cancel an invoice with recorded payments. Refund payments first.",
                  status: 409 as const,
                };
              }
              nextStatus = "CANCELLED";
              if (nextPaymentStatus === "PAID") {
                nextPaymentStatus = "UNPAID";
              }
              nextBalanceDue = 0;
              cancelledAt = new Date();
              cancelReason = body.cancelReason
                ? String(body.cancelReason).trim()
                : "Cancelled before payment";
            } else if (
              requestedStatus === "DRAFT" ||
              requestedStatus === "ISSUED" ||
              requestedStatus === "OVERDUE"
            ) {
              if (
                existing.status === "PAID" ||
                existing.paymentStatus === "PAID"
              ) {
                return {
                  error:
                    "A paid invoice cannot transition to DRAFT, ISSUED, or OVERDUE.",
                  status: 400 as const,
                };
              }
              if (
                (requestedStatus === "DRAFT" || requestedStatus === "ISSUED") &&
                (existing.paymentStatus !== "UNPAID" ||
                  existing._count.payments > 0)
              ) {
                return {
                  error: `Invoices with payment activity cannot revert to ${requestedStatus}.`,
                  status: 400 as const,
                };
              }
              if (requestedStatus === "ISSUED" && grandTotalCents === 0) {
                nextStatus = "PAID";
                nextPaymentStatus = "PAID";
                nextBalanceDue = 0;
              } else {
                nextStatus = requestedStatus;
              }
            }
          }

          const saved = await tx.invoice.update({
            where: { id },
            data: {
              ...("garageName" in body
                ? {
                    garageName:
                      String(body.garageName || "").trim() ||
                      "Vehicle Passport Garage",
                  }
                : {}),
              ...("garagePhone" in body
                ? {
                    garagePhone: body.garagePhone
                      ? String(body.garagePhone).trim()
                      : null,
                  }
                : {}),
              ...("garageEmail" in body
                ? {
                    garageEmail: body.garageEmail
                      ? String(body.garageEmail).trim()
                      : null,
                  }
                : {}),
              ...("garageAddress" in body
                ? {
                    garageAddress: body.garageAddress
                      ? String(body.garageAddress).trim()
                      : null,
                  }
                : {}),
              ...("dueDate" in body ? { dueDate } : {}),
              ...("notes" in body
                ? { notes: body.notes ? String(body.notes).trim() : null }
                : {}),
              ...(financialValuesChanged
                ? {
                    discount: totals.discount,
                    taxRate: totals.taxRate,
                    taxAmount: totals.taxAmount,
                    grandTotal: totals.grandTotal,
                    balanceDue: nextBalanceDue,
                  }
                : { balanceDue: nextBalanceDue }),
              status: nextStatus,
              paymentStatus: nextPaymentStatus,
              ...(cancelledAt ? { cancelledAt, cancelReason } : {}),
            },
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
              paymentStatus: true,
              grandTotal: true,
              balanceDue: true,
            },
          });

          return { invoice: saved };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )
    );

    if ("error" in updated) {
      return NextResponse.json(
        { success: false, message: updated.error },
        { status: updated.status }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Invoice updated successfully.",
      data: updated.invoice,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Invoice update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update invoice." },
      { status: 500 }
    );
  }
}
