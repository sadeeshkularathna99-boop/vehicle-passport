import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { roundMoney, toMoneyNumber } from "@/lib/jobCards";
import {
  jobCardInvoicedConflictResponse,
  runWithTransactionRetry,
} from "@/lib/transactions";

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

// UPDATE SPARE PART (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; partId: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId, partId } = await params;
    const body = await request.json();

    let partName: string | undefined;
    if ("partName" in body) {
      partName = String(body.partName || "").trim();
      if (!partName) {
        return NextResponse.json(
          { success: false, message: "Part name cannot be empty." },
          { status: 400 }
        );
      }
    }

    if ("quantity" in body) {
      const parsedQty = Number(body.quantity);
      if (!Number.isInteger(parsedQty) || parsedQty < 1) {
        return NextResponse.json(
          {
            success: false,
            message: "Quantity must be an integer of at least 1.",
          },
          { status: 400 }
        );
      }
    }

    if ("unitPrice" in body) {
      const parsedPrice = Number(body.unitPrice);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Unit price must be a non-negative number.",
          },
          { status: 400 }
        );
      }
    }

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE`;

        const existing = await tx.jobPart.findFirst({
          where: { id: partId, jobCardId },
          select: {
            id: true,
            quantity: true,
            unitPrice: true,
            jobCard: {
              select: {
                status: true,
                invoices: {
                  where: { status: { not: "CANCELLED" } },
                  take: 1,
                  select: { invoiceNumber: true, status: true },
                },
              },
            },
          },
        });

        if (!existing) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = existing.jobCard.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (
          existing.jobCard.status === "VERIFIED" ||
          existing.jobCard.status === "CANCELLED"
        ) {
          return {
            kind: "status_locked" as const,
            status: existing.jobCard.status,
          };
        }

        const quantity =
          "quantity" in body ? Number(body.quantity) : existing.quantity;
        const unitPrice =
          "unitPrice" in body
            ? roundMoney(Number(body.unitPrice))
            : toMoneyNumber(existing.unitPrice);
        const totalPrice = roundMoney(quantity * unitPrice);

        const updated = await tx.jobPart.update({
          where: { id: partId },
          data: {
            ...(partName !== undefined ? { partName } : {}),
            ...("partNumber" in body
              ? {
                  partNumber: body.partNumber
                    ? String(body.partNumber).trim()
                    : null,
                }
              : {}),
            quantity,
            unitPrice,
            totalPrice,
          },
          select: {
            id: true,
            partName: true,
            partNumber: true,
            quantity: true,
            unitPrice: true,
            totalPrice: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return { kind: "ok" as const, data: updated };
      })
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Spare part not found." },
        { status: 404 }
      );
    }
    if (outcome.kind === "invoiced") {
      return jobCardInvoicedConflictResponse(outcome.activeInvoice);
    }
    if (outcome.kind === "status_locked") {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot edit spare parts when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Spare part updated.",
      data: outcome.data,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Update job part error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update spare part." },
      { status: 500 }
    );
  }
}

// DELETE SPARE PART (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; partId: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId, partId } = await params;

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE`;

        const existing = await tx.jobPart.findFirst({
          where: { id: partId, jobCardId },
          select: {
            id: true,
            jobCard: {
              select: {
                status: true,
                invoices: {
                  where: { status: { not: "CANCELLED" } },
                  take: 1,
                  select: { invoiceNumber: true, status: true },
                },
              },
            },
          },
        });

        if (!existing) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = existing.jobCard.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (
          existing.jobCard.status === "VERIFIED" ||
          existing.jobCard.status === "CANCELLED"
        ) {
          return {
            kind: "status_locked" as const,
            status: existing.jobCard.status,
          };
        }

        await tx.jobPart.delete({
          where: { id: partId },
        });

        return { kind: "ok" as const };
      })
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Spare part not found." },
        { status: 404 }
      );
    }
    if (outcome.kind === "invoiced") {
      return jobCardInvoicedConflictResponse(outcome.activeInvoice);
    }
    if (outcome.kind === "status_locked") {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot remove spare parts when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Spare part removed.",
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Delete job part error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to delete spare part." },
      { status: 500 }
    );
  }
}
