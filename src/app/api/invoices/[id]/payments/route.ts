import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type {
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
} from "@/generated/prisma/enums";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { fromCents, toCents } from "@/lib/jobCards";
import { isPaymentMethod } from "@/lib/invoices";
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

// GET PAYMENT HISTORY FOR INVOICE
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: invoiceId } = await params;

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        id: true,
        invoiceNumber: true,
        grandTotal: true,
        paidAmount: true,
        balanceDue: true,
        status: true,
        paymentStatus: true,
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

    return NextResponse.json({
      success: true,
      data: invoice,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Invoice payments load error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load payment history." },
      { status: 500 }
    );
  }
}

// RECORD PAYMENT OR REFUND ON INVOICE (ROW-LOCKED + SERIALIZABLE + LEDGER-RECONCILED)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: invoiceId } = await params;
    const body = await request.json();

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { success: false, message: "Amount must be greater than zero." },
        { status: 400 }
      );
    }
    const amountCents = toCents(amount);
    if (amountCents <= 0) {
      return NextResponse.json(
        { success: false, message: "Amount must be at least LKR 0.01." },
        { status: 400 }
      );
    }
    const roundedAmount = fromCents(amountCents);

    const isRefund = Boolean(body.isRefund);
    const methodRaw = String(body.method || "")
      .trim()
      .toUpperCase();
    if (!isPaymentMethod(methodRaw)) {
      return NextResponse.json(
        {
          success: false,
          message: "Payment method must be CASH, CARD, BANK_TRANSFER, or OTHER.",
        },
        { status: 400 }
      );
    }

    const paymentDate = body.paymentDate
      ? new Date(
          /^\d{4}-\d{2}-\d{2}$/.test(String(body.paymentDate).trim())
            ? `${String(body.paymentDate).trim()}T12:00:00.000+05:30`
            : String(body.paymentDate)
        )
      : new Date();
    if (Number.isNaN(paymentDate.getTime())) {
      return NextResponse.json(
        { success: false, message: "Invalid payment date." },
        { status: 400 }
      );
    }

    const referenceNumber = body.referenceNumber
      ? String(body.referenceNumber).trim()
      : null;
    const notes = body.notes ? String(body.notes).trim() : null;
    const recordedBy = body.recordedBy ? String(body.recordedBy).trim() : null;

    const result = await runWithTransactionRetry(() =>
      prisma.$transaction(
        async (tx) => {
          // Acquire exclusive row lock on this Invoice row to serialize concurrent payments/refunds
          const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "Invoice" WHERE "id" = ${invoiceId} FOR UPDATE
          `;

          if (!lockedRows || lockedRows.length === 0) {
            return { error: "Invoice not found.", status: 404 as const };
          }

          const invoice = await tx.invoice.findUnique({
            where: { id: invoiceId },
            select: {
              id: true,
              invoiceNumber: true,
              grandTotal: true,
              paidAmount: true,
              balanceDue: true,
              status: true,
              paymentStatus: true,
              payments: {
                select: {
                  amount: true,
                  isRefund: true,
                },
              },
            },
          });

          if (!invoice) {
            return { error: "Invoice not found.", status: 404 as const };
          }

          if (invoice.status === "CANCELLED") {
            return {
              error: "Cannot record payments on a cancelled invoice.",
              status: 400 as const,
            };
          }

          const grandTotalCents = toCents(invoice.grandTotal);
          // Derive net paid strictly from the immutable Payment ledger inside the locked transaction
          const ledgerPaidCents = Math.max(
            0,
            invoice.payments.reduce((sum, entry) => {
              const entryCents = toCents(entry.amount);
              return sum + (entry.isRefund ? -entryCents : entryCents);
            }, 0)
          );
          const currentBalanceCents = Math.max(
            0,
            grandTotalCents - ledgerPaidCents
          );

          let nextPaidCents: number;
          let nextBalanceCents: number;
          let nextPaymentStatus: PaymentStatus;
          let nextInvoiceStatus: InvoiceStatus;

          if (isRefund) {
            if (ledgerPaidCents <= 0) {
              return {
                error: "No payments have been received on this invoice to refund.",
                status: 400 as const,
              };
            }

            if (amountCents > ledgerPaidCents) {
              return {
                error: `Refund amount (LKR ${roundedAmount.toFixed(2)}) cannot exceed total paid (LKR ${fromCents(ledgerPaidCents).toFixed(2)}).`,
                status: 400 as const,
              };
            }

            nextPaidCents = ledgerPaidCents - amountCents;

            if (nextPaidCents === 0) {
              // Full refund voids the active invoice while preserving the invoice + full payment/refund ledger
              // and releases the JobCard partial unique index for optional replacement invoicing.
              nextBalanceCents = 0;
              nextPaymentStatus = "REFUNDED";
              nextInvoiceStatus = "CANCELLED";
            } else {
              nextBalanceCents = Math.max(0, grandTotalCents - nextPaidCents);
              nextPaymentStatus = "PARTIALLY_PAID";
              nextInvoiceStatus = "PARTIALLY_PAID";
            }
          } else {
            if (grandTotalCents === 0) {
              return {
                error:
                  "Zero-total invoices cannot accept cash payments. Use Mark Paid to settle a LKR 0.00 invoice.",
                status: 400 as const,
              };
            }

            if (currentBalanceCents <= 0) {
              return {
                error: "This invoice is already fully paid.",
                status: 400 as const,
              };
            }

            if (amountCents > currentBalanceCents) {
              return {
                error: `Overpayment prevented: payment (LKR ${roundedAmount.toFixed(2)}) exceeds outstanding balance (LKR ${fromCents(currentBalanceCents).toFixed(2)}).`,
                status: 400 as const,
              };
            }

            nextPaidCents = ledgerPaidCents + amountCents;
            nextBalanceCents = Math.max(0, grandTotalCents - nextPaidCents);

            if (nextBalanceCents === 0) {
              nextPaymentStatus = "PAID";
              nextInvoiceStatus = "PAID";
            } else {
              nextPaymentStatus = "PARTIALLY_PAID";
              nextInvoiceStatus = "PARTIALLY_PAID";
            }
          }

          const payment = await tx.payment.create({
            data: {
              invoiceId: invoice.id,
              amount: roundedAmount,
              isRefund,
              method: methodRaw as PaymentMethod,
              paymentDate,
              referenceNumber,
              notes,
              recordedBy,
            },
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
          });

          const updatedInvoice = await tx.invoice.update({
            where: { id: invoice.id },
            data: {
              paidAmount: fromCents(nextPaidCents),
              balanceDue: fromCents(nextBalanceCents),
              paymentStatus: nextPaymentStatus,
              status: nextInvoiceStatus,
              ...(isRefund && nextPaidCents === 0
                ? {
                    cancelledAt: new Date(),
                    cancelReason: notes || "Full payment refunded",
                  }
                : {}),
            },
            select: {
              id: true,
              invoiceNumber: true,
              paidAmount: true,
              balanceDue: true,
              status: true,
              paymentStatus: true,
            },
          });

          return { payment, invoice: updatedInvoice };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )
    );

    if ("error" in result) {
      return NextResponse.json(
        { success: false, message: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: isRefund
          ? "Refund recorded successfully."
          : "Payment recorded successfully.",
        data: result,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Record invoice payment error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to record payment." },
      { status: 500 }
    );
  }
}
