import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";
import {
  getStartOfTodayColombo,
  roundMoney,
  toMoneyNumber,
} from "@/lib/jobCards";

export async function GET() {
  try {
    const prisma = getPrisma();

    const startOfTodayColombo = getStartOfTodayColombo();

    const [
      totalVehicles,
      totalServiceRecords,
      totalCustomers,
      todaysJobs,
      pendingJobs,
      inProgressJobs,
      completedJobs,
      verifiedJobs,
      recentActivity,
      invoiceTotalsAgg,
      unpaidInvoices,
      partiallyPaidInvoices,
      paymentsReceivedAgg,
      refundsAgg,
    ] = await Promise.all([
      prisma.vehicle.count(),
      prisma.serviceRecord.count(),
      prisma.user.count(),
      prisma.jobCard.count({
        where: {
          createdAt: {
            gte: startOfTodayColombo,
          },
        },
      }),
      prisma.jobCard.count({
        where: { status: "DRAFT" },
      }),
      prisma.jobCard.count({
        where: { status: "IN_PROGRESS" },
      }),
      prisma.jobCard.count({
        where: { status: "COMPLETED" },
      }),
      prisma.jobCard.count({
        where: { status: "VERIFIED" },
      }),
      prisma.serviceRecord.findMany({
        orderBy: [{ serviceDate: "desc" }, { createdAt: "desc" }],
        take: 5,
        select: {
          id: true,
          garageName: true,
          serviceDate: true,
          mileage: true,
          description: true,
          status: true,
          vehicle: {
            select: {
              id: true,
              registrationNo: true,
              make: true,
              model: true,
            },
          },
        },
      }),
      prisma.invoice.aggregate({
        where: {
          status: { not: "CANCELLED" },
        },
        _sum: {
          grandTotal: true,
          balanceDue: true,
        },
      }),
      prisma.invoice.count({
        where: {
          status: { not: "CANCELLED" },
          paymentStatus: "UNPAID",
        },
      }),
      prisma.invoice.count({
        where: {
          status: { not: "CANCELLED" },
          paymentStatus: "PARTIALLY_PAID",
        },
      }),
      prisma.payment.aggregate({
        where: { isRefund: false },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { isRefund: true },
        _sum: { amount: true },
      }),
    ]);

    const totalInvoicedAmount = roundMoney(
      toMoneyNumber(invoiceTotalsAgg._sum.grandTotal)
    );
    const outstandingBalances = roundMoney(
      toMoneyNumber(invoiceTotalsAgg._sum.balanceDue)
    );
    const totalPaymentsReceived = roundMoney(
      Math.max(
        0,
        toMoneyNumber(paymentsReceivedAgg._sum.amount) -
          toMoneyNumber(refundsAgg._sum.amount)
      )
    );

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalVehicles,
          totalServiceRecords,
          totalCustomers,
          todaysJobs,
          pendingJobs,
          inProgressJobs,
          completedJobs,
          verifiedJobs,
          pendingDrafts: pendingJobs,
          totalInvoicedAmount,
          totalPaymentsReceived,
          outstandingBalances,
          unpaidInvoices,
          partiallyPaidInvoices,
        },
        recentActivity,
      },
    });
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return NextResponse.json(
        {
          success: false,
          code: "DATABASE_NOT_CONFIGURED",
          message: error.message,
        },
        { status: 503 }
      );
    }

    console.error("Dashboard load error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load dashboard statistics." },
      { status: 500 }
    );
  }
}
