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

// UPDATE SERVICE TASK (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId, taskId } = await params;
    const body = await request.json();

    let description: string | undefined;
    if ("description" in body) {
      description = String(body.description || "").trim();
      if (!description) {
        return NextResponse.json(
          { success: false, message: "Task description cannot be empty." },
          { status: 400 }
        );
      }
    }

    let labourCost: number | undefined;
    if ("labourCost" in body) {
      const parsed =
        body.labourCost === "" || body.labourCost === null
          ? 0
          : Number(body.labourCost);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Labour cost must be a non-negative number.",
          },
          { status: 400 }
        );
      }
      labourCost = roundMoney(parsed);
    }

    let status: TaskStatus | undefined;
    if ("status" in body) {
      const rawStatus = String(body.status || "")
        .trim()
        .toUpperCase();
      if (!isTaskStatus(rawStatus)) {
        return NextResponse.json(
          { success: false, message: "Invalid task status." },
          { status: 400 }
        );
      }
      status = rawStatus;
    }

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE`;

        const task = await tx.jobTask.findFirst({
          where: { id: taskId, jobCardId },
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

        if (!task) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = task.jobCard.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (
          task.jobCard.status === "VERIFIED" ||
          task.jobCard.status === "CANCELLED"
        ) {
          return {
            kind: "status_locked" as const,
            status: task.jobCard.status,
          };
        }

        const updated = await tx.jobTask.update({
          where: { id: taskId },
          data: {
            ...(description !== undefined ? { description } : {}),
            ...(labourCost !== undefined ? { labourCost } : {}),
            ...("assignedTechnician" in body
              ? {
                  assignedTechnician: body.assignedTechnician
                    ? String(body.assignedTechnician).trim()
                    : null,
                }
              : {}),
            ...(status !== undefined ? { status } : {}),
            ...("completionNotes" in body
              ? {
                  completionNotes: body.completionNotes
                    ? String(body.completionNotes).trim()
                    : null,
                }
              : {}),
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

        return { kind: "ok" as const, data: updated };
      })
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Service task not found." },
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
          message: `Cannot edit tasks when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Service task updated.",
      data: outcome.data,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Update job task error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update service task." },
      { status: 500 }
    );
  }
}

// DELETE SERVICE TASK (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: jobCardId, taskId } = await params;

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE`;

        const task = await tx.jobTask.findFirst({
          where: { id: taskId, jobCardId },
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

        if (!task) {
          return { kind: "not_found" as const };
        }

        const activeInvoice = task.jobCard.invoices[0];
        if (activeInvoice) {
          return { kind: "invoiced" as const, activeInvoice };
        }

        if (
          task.jobCard.status === "VERIFIED" ||
          task.jobCard.status === "CANCELLED"
        ) {
          return {
            kind: "status_locked" as const,
            status: task.jobCard.status,
          };
        }

        await tx.jobTask.delete({
          where: { id: taskId },
        });

        return { kind: "ok" as const };
      })
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Service task not found." },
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
          message: `Cannot remove tasks when job card is ${outcome.status}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Service task removed.",
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Delete job task error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to delete service task." },
      { status: 500 }
    );
  }
}
