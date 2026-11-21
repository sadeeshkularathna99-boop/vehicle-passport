import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import { computeJobTotals } from "@/lib/jobCards";
import {
  jobCardInvoicedConflictResponse,
  runWithTransactionRetry,
} from "@/lib/transactions";

function parseOptionalInt(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) return undefined;
  return num;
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

// GET SINGLE JOB CARD DETAILS
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;

    const jobCard = await prisma.jobCard.findUnique({
      where: { id },
      select: {
        id: true,
        jobNumber: true,
        vehicleId: true,
        customerId: true,
        garageName: true,
        mileage: true,
        customerComplaints: true,
        initialInspectionNotes: true,
        requestedServices: true,
        estimatedCompletionDate: true,
        assignedTechnician: true,
        additionalNotes: true,
        status: true,
        startedAt: true,
        completedAt: true,
        verifiedAt: true,
        verifiedBy: true,
        cancelledAt: true,
        statusUpdatedAt: true,
        serviceRecordId: true,
        createdAt: true,
        updatedAt: true,
        vehicle: {
          select: {
            id: true,
            registrationNo: true,
            make: true,
            model: true,
            year: true,
            chassisNumber: true,
            ownerships: {
              where: { isCurrent: true },
              orderBy: { startDate: "desc" },
              take: 1,
              select: {
                id: true,
                startDate: true,
                user: {
                  select: {
                    id: true,
                    name: true,
                    phone: true,
                    nic: true,
                    email: true,
                  },
                },
              },
            },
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
        tasks: {
          orderBy: { createdAt: "asc" },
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
            createdAt: true,
            updatedAt: true,
          },
        },
        statusLogs: {
          orderBy: { changedAt: "desc" },
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            changedBy: true,
            note: true,
            changedAt: true,
          },
        },
        serviceRecord: {
          select: {
            id: true,
            status: true,
            serviceDate: true,
            invoiceNumber: true,
            labourCost: true,
            partsCost: true,
          },
        },
        invoices: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            paymentStatus: true,
            grandTotal: true,
            balanceDue: true,
            createdAt: true,
          },
        },
      },
    });

    if (!jobCard) {
      return NextResponse.json(
        { success: false, message: "Job card not found." },
        { status: 404 }
      );
    }

    const totals = computeJobTotals(jobCard.tasks, jobCard.parts);
    const activeInvoice =
      jobCard.invoices.find((inv) => inv.status !== "CANCELLED") ?? null;
    const { invoices: invoiceHistory, ...jobCardRest } = jobCard;

    return NextResponse.json({
      success: true,
      data: {
        ...jobCardRest,
        invoice: activeInvoice,
        invoiceHistory,
        ...totals,
      },
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Job card detail error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load job card." },
      { status: 500 }
    );
  }
}

// UPDATE JOB CARD DETAILS (LOCKED WITH HTTP 409 IF ACTIVE INVOICE EXISTS)
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const mileage = parseOptionalInt(body.mileage);
    if (mileage === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: "Mileage must be a non-negative integer.",
        },
        { status: 400 }
      );
    }

    const estimatedCompletionDate = parseOptionalDate(
      body.estimatedCompletionDate
    );
    if (estimatedCompletionDate === undefined) {
      return NextResponse.json(
        { success: false, message: "Invalid estimated completion date." },
        { status: 400 }
      );
    }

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

        if (existing.status === "VERIFIED" || existing.status === "CANCELLED") {
          return {
            kind: "status_locked" as const,
            status: existing.status,
          };
        }

        let customerId: string | null | undefined = undefined;
        if ("customerId" in body) {
          const rawCustomerId = body.customerId
            ? String(body.customerId).trim()
            : null;
          if (rawCustomerId) {
            const foundCustomer = await tx.user.findUnique({
              where: { id: rawCustomerId },
              select: { id: true },
            });
            if (!foundCustomer) {
              return { kind: "customer_not_found" as const };
            }
            customerId = foundCustomer.id;
          } else {
            customerId = null;
          }
        }

        const garageName =
          "garageName" in body
            ? String(body.garageName || "").trim() || "Vehicle Passport Garage"
            : undefined;

        const updated = await tx.jobCard.update({
          where: { id },
          data: {
            ...(customerId !== undefined ? { customerId } : {}),
            ...(garageName !== undefined ? { garageName } : {}),
            ...("mileage" in body ? { mileage } : {}),
            ...("customerComplaints" in body
              ? {
                  customerComplaints: body.customerComplaints
                    ? String(body.customerComplaints).trim()
                    : null,
                }
              : {}),
            ...("initialInspectionNotes" in body
              ? {
                  initialInspectionNotes: body.initialInspectionNotes
                    ? String(body.initialInspectionNotes).trim()
                    : null,
                }
              : {}),
            ...("requestedServices" in body
              ? {
                  requestedServices: body.requestedServices
                    ? String(body.requestedServices).trim()
                    : null,
                }
              : {}),
            ...("estimatedCompletionDate" in body
              ? { estimatedCompletionDate }
              : {}),
            ...("assignedTechnician" in body
              ? {
                  assignedTechnician: body.assignedTechnician
                    ? String(body.assignedTechnician).trim()
                    : null,
                }
              : {}),
            ...("additionalNotes" in body
              ? {
                  additionalNotes: body.additionalNotes
                    ? String(body.additionalNotes).trim()
                    : null,
                }
              : {}),
          },
          select: {
            id: true,
            jobNumber: true,
            updatedAt: true,
          },
        });

        return { kind: "ok" as const, data: updated };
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
          message: `Job cards in ${outcome.status} status cannot be edited.`,
        },
        { status: 400 }
      );
    }
    if (outcome.kind === "customer_not_found") {
      return NextResponse.json(
        { success: false, message: "Selected customer was not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Job card updated successfully.",
      data: outcome.data,
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Job card update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update job card." },
      { status: 500 }
    );
  }
}
