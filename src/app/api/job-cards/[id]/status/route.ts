import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import type { JobStatus } from "@/generated/prisma/enums";
import { isJobStatus, VALID_JOB_TRANSITIONS } from "@/lib/jobCards";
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

// UPDATE JOB STATUS (DRAFT / IN_PROGRESS / COMPLETED / CANCELLED — LOCKED WITH 409 IF ACTIVE INVOICE EXISTS)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const targetStatus = String(body.status || "")
      .trim()
      .toUpperCase();
    const changedBy = body.changedBy ? String(body.changedBy).trim() : null;
    const note = body.note ? String(body.note).trim() : null;

    if (!isJobStatus(targetStatus)) {
      return NextResponse.json(
        { success: false, message: "Invalid job status." },
        { status: 400 }
      );
    }

    if (targetStatus === "VERIFIED") {
      return NextResponse.json(
        {
          success: false,
          message:
            "Use the dedicated job verification endpoint to verify a completed job and sync it to Service History.",
        },
        { status: 400 }
      );
    }

    const now = new Date();

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "JobCard" WHERE "id" = ${id} FOR UPDATE
        `;
        if (!locked || locked.length === 0) {
          return { kind: "not_found" as const };
        }

        const existing = await tx.jobCard.findUnique({
          where: { id },
          select: {
            id: true,
            status: true,
            startedAt: true,
            invoices: {
              where: { status: { not: "CANCELLED" } },
              take: 1,
              select: { invoiceNumber: true, status: true },
            },
          },
        });

        if (!existing) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = existing.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (existing.status === targetStatus) {
          return {
            kind: "already" as const,
            data: { id: existing.id, status: existing.status },
          };
        }

        const allowedTargets = VALID_JOB_TRANSITIONS[existing.status] ?? [];
        if (!allowedTargets.includes(targetStatus as JobStatus)) {
          return {
            kind: "invalid_transition" as const,
            fromStatus: existing.status,
          };
        }

        const job = await tx.jobCard.update({
          where: { id },
          data: {
            status: targetStatus as JobStatus,
            statusUpdatedAt: now,
            ...(targetStatus === "IN_PROGRESS" && !existing.startedAt
              ? { startedAt: now }
              : {}),
            ...(targetStatus === "COMPLETED" ? { completedAt: now } : {}),
            ...(targetStatus === "CANCELLED" ? { cancelledAt: now } : {}),
            ...(targetStatus === "DRAFT" ? { cancelledAt: null } : {}),
          },
          select: {
            id: true,
            jobNumber: true,
            status: true,
            startedAt: true,
            completedAt: true,
            cancelledAt: true,
            statusUpdatedAt: true,
          },
        });

        await tx.jobStatusHistory.create({
          data: {
            jobCardId: id,
            fromStatus: existing.status,
            toStatus: targetStatus as JobStatus,
            changedBy,
            note:
              note ||
              `Status updated from ${existing.status} to ${targetStatus}`,
            changedAt: now,
          },
        });

        return { kind: "ok" as const, data: job };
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
    if (outcome.kind === "already") {
      return NextResponse.json({
        success: true,
        message: `Job card is already ${targetStatus}.`,
        data: outcome.data,
      });
    }
    if (outcome.kind === "invalid_transition") {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot transition job card from ${outcome.fromStatus} to ${targetStatus}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Job status updated to ${targetStatus}.`,
      data: outcome.data,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Update job status error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update job status." },
      { status: 500 }
    );
  }
}
