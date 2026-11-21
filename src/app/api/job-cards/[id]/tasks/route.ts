import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import type { TaskStatus } from "@/generated/prisma/enums";
import { isTaskStatus, roundMoney } from "@/lib/jobCards";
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

// ADD SERVICE TASK TO JOB CARD (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId } = await params;
    const body = await request.json();

    const description = String(body.description || "").trim();
    if (!description) {
      return NextResponse.json(
        { success: false, message: "Task description is required." },
        { status: 400 }
      );
    }

    const rawLabour =
      body.labourCost === undefined ||
      body.labourCost === null ||
      body.labourCost === ""
        ? 0
        : Number(body.labourCost);
    if (!Number.isFinite(rawLabour) || rawLabour < 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Labour cost must be a non-negative number.",
        },
        { status: 400 }
      );
    }

    const rawStatus = String(body.status || "PENDING")
      .trim()
      .toUpperCase();
    if (!isTaskStatus(rawStatus)) {
      return NextResponse.json(
        { success: false, message: "Invalid task status." },
        { status: 400 }
      );
    }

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

        const task = await tx.jobTask.create({
          data: {
            jobCardId,
            description,
            labourCost: roundMoney(rawLabour),
            assignedTechnician: body.assignedTechnician
              ? String(body.assignedTechnician).trim()
              : null,
            status: rawStatus as TaskStatus,
            completionNotes: body.completionNotes
              ? String(body.completionNotes).trim()
              : null,
          },
          select: {
            id: true,
            description: true,
            labourCost: true,
            assignedTechnician: true,
            status: true,
            completionNotes: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return { kind: "ok" as const, data: task };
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
          message: `Cannot add tasks when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Service task added.",
        data: outcome.data,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Add job task error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to add service task." },
      { status: 500 }
    );
  }
}
