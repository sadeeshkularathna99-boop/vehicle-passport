import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { roundMoney } from "@/lib/jobCards";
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

// ADD SPARE PART TO JOB CARD (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId } = await params;
    const body = await request.json();

    const partName = String(body.partName || "").trim();
    if (!partName) {
      return NextResponse.json(
        { success: false, message: "Part name is required." },
        { status: 400 }
      );
    }

    const partNumber = body.partNumber ? String(body.partNumber).trim() : null;
    const quantity = Number(body.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return NextResponse.json(
        {
          success: false,
          message: "Quantity must be an integer of at least 1.",
        },
        { status: 400 }
      );
    }

    const unitPrice = Number(body.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Unit price must be a non-negative number.",
        },
        { status: 400 }
      );
    }

    const roundedUnit = roundMoney(unitPrice);
    const totalPrice = roundMoney(quantity * roundedUnit);

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE
        `;
        if (!locked || locked.length === 0) {
          return { kind: "not_found" as const };
        }

        const jobCard = await tx.jobCard.findUnique({
          where: { id: jobCardId },
          select: {
            id: true,
            status: true,
            invoices: {
              where: { status: { not: "CANCELLED" } },
              take: 1,
              select: { invoiceNumber: true, status: true },
            },
          },
        });

        if (!jobCard) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = jobCard.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (jobCard.status === "VERIFIED" || jobCard.status === "CANCELLED") {
          return { kind: "status_locked" as const, status: jobCard.status };
        }

        const part = await tx.jobPart.create({
          data: {
            jobCardId,
            partName,
            partNumber,
            quantity,
            unitPrice: roundedUnit,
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

        return { kind: "ok" as const, data: part };
      })
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Job card not found." },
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
          message: `Cannot add spare parts when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Spare part added.",
        data: outcome.data,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Add job part error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to add spare part." },
      { status: 500 }
    );
  }
}
