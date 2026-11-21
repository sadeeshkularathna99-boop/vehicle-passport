import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { computeJobTotals } from "@/lib/jobCards";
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

// VERIFY COMPLETED JOB CARD & SYNC TO VEHICLE SERVICE HISTORY (ROW-LOCKED, SERIALIZABLE & IDEMPOTENT)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    const verifiedBy = String(body.verifiedBy || "").trim();
    const note = body.note ? String(body.note).trim() : null;

    if (!verifiedBy) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Supervisor / verifier name is required to verify a completed job card.",
        },
        { status: 400 }
      );
    }

    const now = new Date();

    const outcome = await runWithTransactionRetry(() =>
      prisma.$transaction(
        async (tx) => {
          const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "JobCard" WHERE "id" = ${id} FOR UPDATE
          `;

          if (!lockedRows || lockedRows.length === 0) {
            return { kind: "not_found" as const };
          }

          const jobCard = await tx.jobCard.findUnique({
            where: { id },
            select: {
              id: true,
              jobNumber: true,
              vehicleId: true,
              garageName: true,
              mileage: true,
              requestedServices: true,
              customerComplaints: true,
              status: true,
              completedAt: true,
              verifiedAt: true,
              verifiedBy: true,
              serviceRecordId: true,
              serviceRecord: {
                select: {
                  id: true,
                  status: true,
                },
              },
              invoices: {
                where: { status: { not: "CANCELLED" } },
                take: 1,
                select: {
                  invoiceNumber: true,
                },
              },
              tasks: {
                orderBy: { createdAt: "asc" },
                select: {
                  description: true,
                  labourCost: true,
                  status: true,
                },
              },
              parts: {
                orderBy: { createdAt: "asc" },
                select: {
                  partName: true,
                  partNumber: true,
                  quantity: true,
                  totalPrice: true,
                },
              },
            },
          });

          if (!jobCard) {
            return { kind: "not_found" as const };
          }

          if (jobCard.status !== "COMPLETED" && jobCard.status !== "VERIFIED") {
            return { kind: "invalid_status" as const };
          }

          // Idempotent exit if already VERIFIED and linked to an existing ServiceRecord
          if (jobCard.status === "VERIFIED" && jobCard.serviceRecord) {
            return {
              kind: "already_verified" as const,
              data: {
                id: jobCard.id,
                jobNumber: jobCard.jobNumber,
                status: jobCard.status,
                verifiedAt: jobCard.verifiedAt,
                verifiedBy: jobCard.verifiedBy,
                serviceRecordId: jobCard.serviceRecordId,
              },
            };
          }

          const { labourTotal, partsTotal } = computeJobTotals(
            jobCard.tasks,
            jobCard.parts
          );

          const activeTasks = jobCard.tasks.filter(
            (t) => t.status !== "CANCELLED"
          );
          const taskDescriptions = activeTasks
            .map((t, index) => `${index + 1}. ${t.description}`)
            .join("; ");

          const description =
            taskDescriptions ||
            jobCard.requestedServices ||
            jobCard.customerComplaints ||
            `Verified service job ${jobCard.jobNumber}`;

          const partsReplaced =
            jobCard.parts.length > 0
              ? jobCard.parts
                  .map(
                    (p) =>
                      `${p.partName}${p.partNumber ? ` [${p.partNumber}]` : ""} (x${p.quantity})`
                  )
                  .join(", ")
              : null;

          const serviceDate = jobCard.completedAt ?? now;
          const referenceNumber =
            jobCard.invoices[0]?.invoiceNumber ?? jobCard.jobNumber;

          let syncedRecordId = jobCard.serviceRecord?.id ?? null;

          if (!syncedRecordId) {
            const createdRecord = await tx.serviceRecord.create({
              data: {
                vehicleId: jobCard.vehicleId,
                garageName: jobCard.garageName,
                serviceDate,
                mileage: jobCard.mileage,
                description,
                partsReplaced,
                labourCost: labourTotal,
                partsCost: partsTotal,
                invoiceNumber: referenceNumber,
                status: "VERIFIED",
              },
              select: { id: true },
            });
            syncedRecordId = createdRecord.id;
          } else if (jobCard.serviceRecord && jobCard.serviceRecord.status !== "VERIFIED") {
            // Only promote an existing non-verified draft record; never overwrite an already-verified ServiceRecord
            await tx.serviceRecord.update({
              where: { id: syncedRecordId },
              data: {
                garageName: jobCard.garageName,
                serviceDate,
                mileage: jobCard.mileage,
                description,
                partsReplaced,
                labourCost: labourTotal,
                partsCost: partsTotal,
                invoiceNumber: referenceNumber,
                status: "VERIFIED",
              },
            });
          }

          const updatedJob = await tx.jobCard.update({
            where: { id: jobCard.id },
            data: {
              status: "VERIFIED",
              verifiedAt: jobCard.verifiedAt ?? now,
              verifiedBy: jobCard.verifiedBy ?? verifiedBy,
              statusUpdatedAt: now,
              serviceRecordId: syncedRecordId,
            },
            select: {
              id: true,
              jobNumber: true,
              status: true,
              verifiedAt: true,
              verifiedBy: true,
              serviceRecordId: true,
            },
          });

          if (jobCard.status !== "VERIFIED") {
            await tx.jobStatusHistory.create({
              data: {
                jobCardId: jobCard.id,
                fromStatus: jobCard.status,
                toStatus: "VERIFIED",
                changedBy: verifiedBy,
                note:
                  note ||
                  `Verified by ${verifiedBy} and synced to Service Record (${referenceNumber})`,
                changedAt: now,
              },
            });
          }

          return { kind: "verified" as const, data: updatedJob };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )
    );

    if (outcome.kind === "not_found") {
      return NextResponse.json(
        { success: false, message: "Job card not found." },
        { status: 404 }
      );
    }

    if (outcome.kind === "invalid_status") {
      return NextResponse.json(
        {
          success: false,
          message:
            "Only COMPLETED job cards can be verified and published to Vehicle Service History.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      alreadyVerified: outcome.kind === "already_verified",
      message:
        outcome.kind === "already_verified"
          ? "Job card is already verified and synced to Vehicle Service History."
          : "Job card verified and synced to Vehicle Service History without duplication.",
      data: outcome.data,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Verify job card error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to verify job card." },
      { status: 500 }
    );
  }
}
