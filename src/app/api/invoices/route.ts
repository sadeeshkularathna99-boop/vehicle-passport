import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import type { InvoiceStatus, PaymentStatus } from "@/generated/prisma/enums";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import {
  fromCents,
  getColomboDateCode,
  toCents,
  toMoneyNumber,
} from "@/lib/jobCards";
import {
  calculateInvoiceAmounts,
  type InvoiceLineItemsSnapshot,
  isInvoiceStatus,
  isPaymentStatus,
} from "@/lib/invoices";
import {
  isUniqueConstraintError,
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

// LIST & SEARCH INVOICES
export async function GET(request: Request) {
  try {
    const prisma = getPrisma();
    const { searchParams } = new URL(request.url);

    const q = (searchParams.get("q") || "").trim();
    const normalizedQ = q.toUpperCase().replace(/[\s-]/g, "");
    const statusParam = (searchParams.get("status") || "").trim().toUpperCase();
    const paymentStatusParam = (searchParams.get("paymentStatus") || "")
      .trim()
      .toUpperCase();
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();

    const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number(searchParams.get("limit") || "12") || 12)
    );
    const skip = (page - 1) * limit;

    if (statusParam && statusParam !== "ALL" && !isInvoiceStatus(statusParam)) {
      return NextResponse.json(
        { success: false, message: "Invalid invoice status filter." },
        { status: 400 }
      );
    }

    if (
      paymentStatusParam &&
      paymentStatusParam !== "ALL" &&
      !isPaymentStatus(paymentStatusParam)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid payment status filter." },
        { status: 400 }
      );
    }

    const andConditions: Array<Record<string, unknown>> = [];

    if (q) {
      andConditions.push({
        OR: [
          { invoiceNumber: { contains: q, mode: "insensitive" } },
          {
            jobCard: {
              jobNumber: { contains: q, mode: "insensitive" },
            },
          },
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
        ],
      });
    }

    if (statusParam && statusParam !== "ALL") {
      andConditions.push({ status: statusParam as InvoiceStatus });
    }

    if (paymentStatusParam && paymentStatusParam !== "ALL") {
      andConditions.push({ paymentStatus: paymentStatusParam as PaymentStatus });
    }

    if (dateFrom || dateTo) {
      const issueDateFilter: { gte?: Date; lte?: Date } = {};
      if (dateFrom) {
        const fromDate = new Date(`${dateFrom}T00:00:00.000+05:30`);
        if (Number.isNaN(fromDate.getTime())) {
          return NextResponse.json(
            { success: false, message: "Invalid dateFrom filter." },
            { status: 400 }
          );
        }
        issueDateFilter.gte = fromDate;
      }
      if (dateTo) {
        const toDate = new Date(`${dateTo}T23:59:59.999+05:30`);
        if (Number.isNaN(toDate.getTime())) {
          return NextResponse.json(
            { success: false, message: "Invalid dateTo filter." },
            { status: 400 }
          );
        }
        issueDateFilter.lte = toDate;
      }
      andConditions.push({ issueDate: issueDateFilter });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, invoices] = await Promise.all([
      prisma.invoice.count({ where }),
      prisma.invoice.findMany({
        where,
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: limit,
        select: {
          id: true,
          invoiceNumber: true,
          garageName: true,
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
          createdAt: true,
          jobCard: {
            select: {
              id: true,
              jobNumber: true,
              status: true,
            },
          },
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
          _count: {
            select: {
              payments: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: invoices,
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

    console.error("Invoice list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load invoices." },
      { status: 500 }
    );
  }
}

// GENERATE INVOICE FROM COMPLETED JOB CARD (CONCURRENCY-SAFE, SNAPSHOTS LINE ITEMS, SUPPORTS RE-INVOICING AFTER CANCELLATION/REFUND)
export async function POST(request: Request) {
  try {
    const prisma = getPrisma();
    const body = await request.json();

    const jobCardId = String(body.jobCardId || "").trim();
    if (!jobCardId) {
      return NextResponse.json(
        { success: false, message: "Job card selection is required." },
        { status: 400 }
      );
    }

    const rawDiscount =
      body.discount === undefined || body.discount === null || body.discount === ""
        ? 0
        : Number(body.discount);
    if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
      return NextResponse.json(
        { success: false, message: "Discount must be a non-negative number." },
        { status: 400 }
      );
    }

    const rawTaxRate =
      body.taxRate === undefined || body.taxRate === null || body.taxRate === ""
        ? 0
        : Number(body.taxRate);
    if (!Number.isFinite(rawTaxRate) || rawTaxRate < 0 || rawTaxRate > 100) {
      return NextResponse.json(
        { success: false, message: "Tax / VAT rate must be between 0 and 100%." },
        { status: 400 }
      );
    }

    const issueDate = parseOptionalDate(body.issueDate);
    if (issueDate === undefined) {
      return NextResponse.json(
        { success: false, message: "Invalid issue date." },
        { status: 400 }
      );
    }

    const dueDate = parseOptionalDate(body.dueDate);
    if (dueDate === undefined) {
      return NextResponse.json(
        { success: false, message: "Invalid due date." },
        { status: 400 }
      );
    }

    const requestedStatus = String(body.status || "ISSUED")
      .trim()
      .toUpperCase();
    if (requestedStatus !== "DRAFT" && requestedStatus !== "ISSUED") {
      return NextResponse.json(
        {
          success: false,
          message: "New invoices can only be created as DRAFT or ISSUED.",
        },
        { status: 400 }
      );
    }

    const requestedCustomerId = body.customerId
      ? String(body.customerId).trim()
      : "";

    let created:
      | { error: string; status: 400 | 404 | 409 | 500 }
      | {
          invoice: {
            id: string;
            invoiceNumber: string;
            status: InvoiceStatus;
            paymentStatus: PaymentStatus;
            grandTotal: Prisma.Decimal;
            balanceDue: Prisma.Decimal;
            replacesInvoiceId: string | null;
          };
        }
      | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        created = await runWithTransactionRetry(() =>
          prisma.$transaction(
            async (tx) => {
              // Serialize concurrent invoice generation attempts for this JobCard row
              await tx.$queryRaw`SELECT "id" FROM "JobCard" WHERE "id" = ${jobCardId} FOR UPDATE`;

              const jobCard = await tx.jobCard.findUnique({
                where: { id: jobCardId },
                select: {
                  id: true,
                  jobNumber: true,
                  vehicleId: true,
                  customerId: true,
                  garageName: true,
                  mileage: true,
                  assignedTechnician: true,
                  requestedServices: true,
                  customerComplaints: true,
                  status: true,
                  invoices: {
                    orderBy: { createdAt: "desc" },
                    select: {
                      id: true,
                      invoiceNumber: true,
                      status: true,
                      replacedByInvoice: {
                        select: { id: true },
                      },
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
              });

              if (!jobCard) {
                return { error: "Job card not found.", status: 404 as const };
              }

              if (
                jobCard.status !== "COMPLETED" &&
                jobCard.status !== "VERIFIED"
              ) {
                return {
                  error:
                    "Invoices can only be generated from COMPLETED or VERIFIED job cards.",
                  status: 400 as const,
                };
              }

              const activeInvoice = jobCard.invoices.find(
                (inv) => inv.status !== "CANCELLED"
              );
              if (activeInvoice) {
                return {
                  error: `Duplicate prevented: Active invoice ${activeInvoice.invoiceNumber} (${activeInvoice.status}) already exists for job ${jobCard.jobNumber}.`,
                  status: 409 as const,
                };
              }

              const latestUnreplacedCancelled = jobCard.invoices.find(
                (inv) => inv.status === "CANCELLED" && !inv.replacedByInvoice
              );

              let resolvedCustomerId =
                requestedCustomerId || jobCard.customerId || "";
              if (requestedCustomerId) {
                const foundCustomer = await tx.user.findUnique({
                  where: { id: requestedCustomerId },
                  select: { id: true },
                });
                if (!foundCustomer) {
                  return {
                    error: "Selected customer was not found.",
                    status: 404 as const,
                  };
                }
                resolvedCustomerId = foundCustomer.id;
              } else if (!resolvedCustomerId) {
                const currentOwner = await tx.vehicleOwnership.findFirst({
                  where: { vehicleId: jobCard.vehicleId, isCurrent: true },
                  orderBy: { startDate: "desc" },
                  select: { userId: true },
                });
                resolvedCustomerId = currentOwner?.userId || "";
              }

              if (!resolvedCustomerId) {
                return {
                  error:
                    "A customer is required to generate an invoice. Assign a customer to the job card or select one here.",
                  status: 400 as const,
                };
              }

              const activeTasks = jobCard.tasks.filter(
                (t) => t.status !== "CANCELLED"
              );
              const labourCents = activeTasks.reduce(
                (sum, t) => sum + toCents(t.labourCost),
                0
              );
              const partsCents = jobCard.parts.reduce(
                (sum, p) => sum + toCents(p.totalPrice),
                0
              );
              const subtotalCents = labourCents + partsCents;
              const discountCents = toCents(rawDiscount);

              if (discountCents > subtotalCents) {
                return {
                  error: `Discount (LKR ${fromCents(discountCents).toFixed(2)}) cannot exceed the job subtotal (LKR ${fromCents(subtotalCents).toFixed(2)}).`,
                  status: 400 as const,
                };
              }

              const totals = calculateInvoiceAmounts({
                labourSubtotal: fromCents(labourCents),
                partsSubtotal: fromCents(partsCents),
                discount: fromCents(discountCents),
                taxRate: rawTaxRate,
              });

              const effectiveIssueDate = issueDate ?? new Date();
              const dateCode = getColomboDateCode(effectiveIssueDate);
              const prefix = `INV-${dateCode}-`;

              // Advisory transaction lock guarantees monotonic numbering per date prefix
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invoice:${prefix}`}))`;

              const maxRows = await tx.$queryRaw<
                Array<{ maxSeq: number | bigint | null }>
              >`
                SELECT COALESCE(
                  MAX(CAST(SUBSTRING("invoiceNumber" FROM LENGTH(${prefix}) + 1) AS INTEGER)),
                  0
                ) AS "maxSeq"
                FROM "Invoice"
                WHERE "invoiceNumber" LIKE ${`${prefix}%`}
                  AND SUBSTRING("invoiceNumber" FROM LENGTH(${prefix}) + 1) ~ '^[0-9]+$'
              `;

              const currentMax = Number(maxRows[0]?.maxSeq ?? 0);
              if (!Number.isSafeInteger(currentMax) || currentMax < 0) {
                return {
                  error: "Unable to determine next daily invoice sequence number.",
                  status: 500 as const,
                };
              }
              if (currentMax >= 2_000_000_000) {
                return {
                  error: "Daily invoice sequence limit exceeded for this date.",
                  status: 409 as const,
                };
              }

              const nextSeq = currentMax + 1;
              const invoiceNumber = `${prefix}${String(nextSeq).padStart(4, "0")}`;

              const lineItemsSnapshot: InvoiceLineItemsSnapshot = {
                mileage: jobCard.mileage,
                assignedTechnician: jobCard.assignedTechnician,
                requestedServices: jobCard.requestedServices,
                customerComplaints: jobCard.customerComplaints,
                tasks: activeTasks.map((t) => ({
                  id: t.id,
                  description: t.description,
                  labourCost: toMoneyNumber(t.labourCost),
                  assignedTechnician: t.assignedTechnician,
                  status: t.status,
                })),
                parts: jobCard.parts.map((p) => ({
                  id: p.id,
                  partName: p.partName,
                  partNumber: p.partNumber,
                  quantity: p.quantity,
                  unitPrice: toMoneyNumber(p.unitPrice),
                  totalPrice: toMoneyNumber(p.totalPrice),
                })),
              };

              const isZeroTotalIssued =
                totals.grandTotal === 0 && requestedStatus === "ISSUED";

              const invoice = await tx.invoice.create({
                data: {
                  invoiceNumber,
                  jobCardId: jobCard.id,
                  vehicleId: jobCard.vehicleId,
                  customerId: resolvedCustomerId,
                  replacesInvoiceId: latestUnreplacedCancelled?.id ?? null,
                  garageName:
                    String(body.garageName || "").trim() || jobCard.garageName,
                  garagePhone: body.garagePhone
                    ? String(body.garagePhone).trim()
                    : null,
                  garageEmail: body.garageEmail
                    ? String(body.garageEmail).trim()
                    : null,
                  garageAddress: body.garageAddress
                    ? String(body.garageAddress).trim()
                    : null,
                  issueDate: effectiveIssueDate,
                  dueDate: dueDate ?? null,
                  labourSubtotal: totals.labourSubtotal,
                  partsSubtotal: totals.partsSubtotal,
                  discount: totals.discount,
                  taxRate: totals.taxRate,
                  taxAmount: totals.taxAmount,
                  grandTotal: totals.grandTotal,
                  paidAmount: 0,
                  balanceDue: isZeroTotalIssued ? 0 : totals.grandTotal,
                  status: isZeroTotalIssued
                    ? "PAID"
                    : (requestedStatus as InvoiceStatus),
                  paymentStatus: isZeroTotalIssued ? "PAID" : "UNPAID",
                  notes: body.notes ? String(body.notes).trim() : null,
                  lineItemsSnapshot:
                    lineItemsSnapshot as unknown as Prisma.InputJsonValue,
                },
                select: {
                  id: true,
                  invoiceNumber: true,
                  status: true,
                  paymentStatus: true,
                  grandTotal: true,
                  balanceDue: true,
                  replacesInvoiceId: true,
                },
              });

              return { invoice };
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
          )
        );
        break;
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          const existingActive = await prisma.invoice.findFirst({
            where: { jobCardId, status: { not: "CANCELLED" } },
            select: { invoiceNumber: true },
          });
          if (existingActive) {
            return NextResponse.json(
              {
                success: false,
                message: `An active invoice (${existingActive.invoiceNumber}) already exists for this job card.`,
              },
              { status: 409 }
            );
          }
          if (attempt < 3) continue;
        }
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { success: false, message: "Unable to generate invoice." },
        { status: 500 }
      );
    }

    if ("error" in created) {
      return NextResponse.json(
        { success: false, message: created.error },
        { status: created.status }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: created.invoice.replacesInvoiceId
          ? "Replacement invoice generated successfully."
          : "Invoice generated successfully.",
        data: created.invoice,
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
          message:
            "An active invoice already exists for this job card or duplicate invoice number generated.",
        },
        { status: 409 }
      );
    }

    console.error("Invoice create error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to generate invoice." },
      { status: 500 }
    );
  }
}
