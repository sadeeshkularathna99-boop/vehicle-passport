import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type { JobStatus, TaskStatus } from "@/generated/prisma/enums";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import {
  computeJobTotals,
  getColomboDateCode,
  isJobStatus,
  isTaskStatus,
  roundMoney,
} from "@/lib/jobCards";
import {
  isUniqueConstraintError,
  runWithTransactionRetry,
} from "@/lib/transactions";

function parseNonNegativeMoney(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return roundMoney(num);
}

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

// LIST & SEARCH JOB CARDS
export async function GET(request: Request) {
  try {
    const prisma = getPrisma();
    const { searchParams } = new URL(request.url);

    const q = (searchParams.get("q") || "").trim();
    const normalizedQ = q.toUpperCase().replace(/[\s-]/g, "");
    const statusParam = (searchParams.get("status") || "").trim().toUpperCase();
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();
    const vehicleId = (searchParams.get("vehicleId") || "").trim();
    const unbilledCompleted = searchParams.get("unbilledCompleted") === "1";

    const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number(searchParams.get("limit") || "12") || 12)
    );
    const skip = (page - 1) * limit;

    if (statusParam && statusParam !== "ALL" && !isJobStatus(statusParam)) {
      return NextResponse.json(
        { success: false, message: "Invalid job status filter." },
        { status: 400 }
      );
    }

    const andConditions: Array<Record<string, unknown>> = [];

    if (q) {
      andConditions.push({
        OR: [
          { jobNumber: { contains: q, mode: "insensitive" } },
          {
            vehicle: {
              registrationNo: {
                contains: normalizedQ || q,
                mode: "insensitive",
              },
            },
          },
          {
            customer: {
              name: { contains: q, mode: "insensitive" },
            },
          },
          {
            assignedTechnician: { contains: q, mode: "insensitive" },
          },
        ],
      });
    }

    if (statusParam && statusParam !== "ALL") {
      andConditions.push({ status: statusParam as JobStatus });
    }

    if (vehicleId) {
      andConditions.push({ vehicleId });
    }

    if (unbilledCompleted) {
      andConditions.push({
        status: { in: ["COMPLETED", "VERIFIED"] as JobStatus[] },
      });
      andConditions.push({
        invoices: { none: { status: { not: "CANCELLED" } } },
      });
    }

    if (dateFrom || dateTo) {
      const createdAtFilter: { gte?: Date; lte?: Date } = {};
      if (dateFrom) {
        const fromDate = new Date(`${dateFrom}T00:00:00.000+05:30`);
        if (Number.isNaN(fromDate.getTime())) {
          return NextResponse.json(
            { success: false, message: "Invalid dateFrom filter." },
            { status: 400 }
          );
        }
        createdAtFilter.gte = fromDate;
      }
      if (dateTo) {
        const toDate = new Date(`${dateTo}T23:59:59.999+05:30`);
        if (Number.isNaN(toDate.getTime())) {
          return NextResponse.json(
            { success: false, message: "Invalid dateTo filter." },
            { status: 400 }
          );
        }
        createdAtFilter.lte = toDate;
      }
      andConditions.push({ createdAt: createdAtFilter });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, jobCards] = await Promise.all([
      prisma.jobCard.count({ where }),
      prisma.jobCard.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          jobNumber: true,
          garageName: true,
          mileage: true,
          requestedServices: true,
          customerComplaints: true,
          estimatedCompletionDate: true,
          assignedTechnician: true,
          status: true,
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
            },
          },
          customer: {
            select: {
              id: true,
              name: true,
              phone: true,
              nic: true,
            },
          },
          tasks: {
            select: {
              labourCost: true,
              status: true,
            },
          },
          parts: {
            select: {
              totalPrice: true,
            },
          },
          _count: {
            select: {
              tasks: true,
              parts: true,
            },
          },
          invoices: {
            where: { status: { not: "CANCELLED" } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              invoiceNumber: true,
              status: true,
            },
          },
        },
      }),
    ]);

    const items = jobCards.map((job) => {
      const totals = computeJobTotals(job.tasks, job.parts);
      return {
        id: job.id,
        jobNumber: job.jobNumber,
        garageName: job.garageName,
        mileage: job.mileage,
        requestedServices: job.requestedServices,
        customerComplaints: job.customerComplaints,
        estimatedCompletionDate: job.estimatedCompletionDate,
        assignedTechnician: job.assignedTechnician,
        status: job.status,
        serviceRecordId: job.serviceRecordId,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        vehicle: job.vehicle,
        customer: job.customer,
        _count: job._count,
        invoice: job.invoices[0] ?? null,
        ...totals,
      };
    });

    return NextResponse.json({
      success: true,
      data: items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    console.error("Job cards list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load job cards." },
      { status: 500 }
    );
  }
}

// CREATE JOB CARD (CONCURRENCY-SAFE COLOMBO NUMBERING)
export async function POST(request: Request) {
  try {
    const prisma = getPrisma();
    const body = await request.json();

    const vehicleId = String(body.vehicleId || "").trim();
    const requestedCustomerId = body.customerId
      ? String(body.customerId).trim()
      : "";
    const garageName =
      String(body.garageName || "").trim() || "Vehicle Passport Garage";
    const mileage = parseOptionalInt(body.mileage);
    const customerComplaints = body.customerComplaints
      ? String(body.customerComplaints).trim()
      : null;
    const initialInspectionNotes = body.initialInspectionNotes
      ? String(body.initialInspectionNotes).trim()
      : null;
    const requestedServices = body.requestedServices
      ? String(body.requestedServices).trim()
      : null;
    const estimatedCompletionDate = parseOptionalDate(
      body.estimatedCompletionDate
    );
    const assignedTechnician = body.assignedTechnician
      ? String(body.assignedTechnician).trim()
      : null;
    const additionalNotes = body.additionalNotes
      ? String(body.additionalNotes).trim()
      : null;

    if (!vehicleId) {
      return NextResponse.json(
        { success: false, message: "Vehicle selection is required." },
        { status: 400 }
      );
    }

    if (mileage === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: "Mileage / odometer reading must be a non-negative integer.",
        },
        { status: 400 }
      );
    }

    if (estimatedCompletionDate === undefined) {
      return NextResponse.json(
        { success: false, message: "Invalid estimated completion date." },
        { status: 400 }
      );
    }

    const rawTasks: Array<Record<string, unknown>> = Array.isArray(body.tasks)
      ? body.tasks
      : [];
    const rawParts: Array<Record<string, unknown>> = Array.isArray(body.parts)
      ? body.parts
      : [];

    const parsedTasks: Array<{
      description: string;
      labourCost: number;
      assignedTechnician: string | null;
      status: TaskStatus;
      completionNotes: string | null;
    }> = [];

    for (const item of rawTasks) {
      const description = String(item.description || "").trim();
      if (!description) {
        return NextResponse.json(
          { success: false, message: "Each service task needs a description." },
          { status: 400 }
        );
      }
      const labourCost = parseNonNegativeMoney(item.labourCost);
      if (labourCost === null) {
        return NextResponse.json(
          {
            success: false,
            message: "Task labour cost must be a non-negative number.",
          },
          { status: 400 }
        );
      }
      const rawStatus = String(item.status || "PENDING")
        .trim()
        .toUpperCase();
      if (!isTaskStatus(rawStatus)) {
        return NextResponse.json(
          { success: false, message: "Invalid task status." },
          { status: 400 }
        );
      }

      parsedTasks.push({
        description,
        labourCost,
        assignedTechnician: item.assignedTechnician
          ? String(item.assignedTechnician).trim()
          : null,
        status: rawStatus,
        completionNotes: item.completionNotes
          ? String(item.completionNotes).trim()
          : null,
      });
    }

    const parsedParts: Array<{
      partName: string;
      partNumber: string | null;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }> = [];

    for (const item of rawParts) {
      const partName = String(item.partName || "").trim();
      if (!partName) {
        return NextResponse.json(
          { success: false, message: "Each spare part needs a part name." },
          { status: 400 }
        );
      }
      const quantity = Number(item.quantity ?? 1);
      if (!Number.isInteger(quantity) || quantity < 1) {
        return NextResponse.json(
          {
            success: false,
            message: "Spare part quantity must be an integer of at least 1.",
          },
          { status: 400 }
        );
      }
      const unitPrice = parseNonNegativeMoney(item.unitPrice);
      if (unitPrice === null) {
        return NextResponse.json(
          {
            success: false,
            message: "Spare part unit price must be a non-negative number.",
          },
          { status: 400 }
        );
      }
      const totalPrice = roundMoney(quantity * unitPrice);

      parsedParts.push({
        partName,
        partNumber: item.partNumber ? String(item.partNumber).trim() : null,
        quantity,
        unitPrice,
        totalPrice,
      });
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: { id: true },
    });

    if (!vehicle) {
      return NextResponse.json(
        { success: false, message: "Selected vehicle was not found." },
        { status: 404 }
      );
    }

    let resolvedCustomerId: string | null = null;
    if (requestedCustomerId) {
      const customer = await prisma.user.findUnique({
        where: { id: requestedCustomerId },
        select: { id: true },
      });
      if (!customer) {
        return NextResponse.json(
          { success: false, message: "Selected customer was not found." },
          { status: 404 }
        );
      }
      resolvedCustomerId = customer.id;
    } else {
      const currentOwner = await prisma.vehicleOwnership.findFirst({
        where: { vehicleId, isCurrent: true },
        orderBy: { startDate: "desc" },
        select: { userId: true },
      });
      resolvedCustomerId = currentOwner?.userId ?? null;
    }

    type CreatedJobCardResult =
      | { limitExceeded: true }
      | {
          id: string;
          jobNumber: string;
          status: JobStatus;
          createdAt: Date;
        };

    let created: CreatedJobCardResult | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        created = await runWithTransactionRetry(() =>
          prisma.$transaction(
            async (tx) => {
              const dateCode = getColomboDateCode(new Date());
              const prefix = `JC-${dateCode}-`;

              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`jobcard:${prefix}`}))`;

              const maxRows = await tx.$queryRaw<
                Array<{ maxSeq: number | bigint | null }>
              >`
                SELECT COALESCE(
                  MAX(CAST(SUBSTRING("jobNumber" FROM LENGTH(${prefix}) + 1) AS INTEGER)),
                  0
                ) AS "maxSeq"
                FROM "JobCard"
                WHERE "jobNumber" LIKE ${`${prefix}%`}
                  AND SUBSTRING("jobNumber" FROM LENGTH(${prefix}) + 1) ~ '^[0-9]+$'
              `;

              const currentMax = Number(maxRows[0]?.maxSeq ?? 0);
              if (!Number.isSafeInteger(currentMax) || currentMax < 0) {
                throw new Error("Unable to determine next daily job sequence number.");
              }
              if (currentMax >= 2_000_000_000) {
                return {
                  limitExceeded: true as const,
                };
              }

              const nextSeq = currentMax + 1;
              const jobNumber = `${prefix}${String(nextSeq).padStart(4, "0")}`;

              return tx.jobCard.create({
                data: {
                  jobNumber,
                  vehicleId,
                  customerId: resolvedCustomerId,
                  garageName,
                  mileage,
                  customerComplaints,
                  initialInspectionNotes,
                  requestedServices,
                  estimatedCompletionDate,
                  assignedTechnician,
                  additionalNotes,
                  status: "DRAFT",
                  tasks:
                    parsedTasks.length > 0 ? { create: parsedTasks } : undefined,
                  parts:
                    parsedParts.length > 0 ? { create: parsedParts } : undefined,
                  statusLogs: {
                    create: {
                      fromStatus: null,
                      toStatus: "DRAFT",
                      changedBy: assignedTechnician,
                      note: "Job card created",
                    },
                  },
                },
                select: {
                  id: true,
                  jobNumber: true,
                  status: true,
                  createdAt: true,
                },
              });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
          )
        );
        break;
      } catch (err) {
        if (isUniqueConstraintError(err) && attempt < 3) {
          continue;
        }
        throw err;
      }
    }

    if (created && "limitExceeded" in created) {
      return NextResponse.json(
        {
          success: false,
          message: "Daily job card sequence limit exceeded for this date.",
        },
        { status: 409 }
      );
    }

    if (!created) {
      return NextResponse.json(
        { success: false, message: "Unable to create job card." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "Job card created successfully.",
        data: created,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (error instanceof DatabaseNotConfiguredError) {
      return dbNotConfiguredResponse(error);
    }

    if (isUniqueConstraintError(error)) {
      return NextResponse.json(
        {
          success: false,
          message: "Duplicate job number generated. Please retry.",
        },
        { status: 409 }
      );
    }

    console.error("Job card create error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to create job card." },
      { status: 500 }
    );
  }
}
