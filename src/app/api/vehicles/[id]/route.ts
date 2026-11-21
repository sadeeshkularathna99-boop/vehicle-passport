import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      select: {
        id: true,
        registrationNo: true,
        make: true,
        model: true,
        year: true,
        chassisNumber: true,
        createdAt: true,

        serviceRecords: {
          orderBy: { serviceDate: "desc" },
          select: {
            id: true,
            garageName: true,
            serviceDate: true,
            mileage: true,
            description: true,
            partsReplaced: true,
            labourCost: true,
            partsCost: true,
            invoiceNumber: true,
            status: true,
          },
        },

        ownerships: {
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
          select: {
            id: true,
            startDate: true,
            endDate: true,
            isCurrent: true,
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

        invoices: {
          orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            invoiceNumber: true,
            issueDate: true,
            grandTotal: true,
            paidAmount: true,
            balanceDue: true,
            status: true,
            paymentStatus: true,
            customer: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json(
        { success: false, message: "Vehicle not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: vehicle,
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

    console.error("Vehicle profile error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load vehicle profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const registrationNo = String(body.registrationNo || "")
      .toUpperCase()
      .replace(/[\s-]/g, "");
    const make = String(body.make || "").trim();
    const model = String(body.model || "").trim();
    const year = Number(body.year);
    const chassisNumber = body.chassisNumber
      ? String(body.chassisNumber).trim().toUpperCase()
      : null;

    if (!registrationNo || !make || !model || !body.year) {
      return NextResponse.json(
        { success: false, message: "Please fill in all required fields." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(year) ||
      year < 1886 ||
      year > new Date().getFullYear() + 1
    ) {
      return NextResponse.json(
        { success: false, message: "Please enter a valid year." },
        { status: 400 }
      );
    }

    const updated = await prisma.vehicle.update({
      where: { id },
      data: {
        registrationNo,
        make,
        model,
        year,
        chassisNumber,
      },
      select: {
        id: true,
        registrationNo: true,
        make: true,
        model: true,
        year: true,
        chassisNumber: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Vehicle updated successfully.",
      data: updated,
    });
  } catch (error: unknown) {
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

    if (typeof error === "object" && error !== null && "code" in error) {
      const code = (error as { code?: string }).code;
      if (code === "P2025") {
        return NextResponse.json(
          { success: false, message: "Vehicle not found." },
          { status: 404 }
        );
      }
      if (code === "P2002") {
        return NextResponse.json(
          {
            success: false,
            message: "Registration number or chassis number already exists.",
          },
          { status: 409 }
        );
      }
    }

    console.error("Vehicle update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update vehicle." },
      { status: 500 }
    );
  }
}
