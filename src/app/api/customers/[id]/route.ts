import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// GET CUSTOMER PROFILE & OWNED VEHICLES
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;

    const customer = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        nic: true,
        address: true,
        createdAt: true,
        updatedAt: true,
        vehicles: {
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
          select: {
            id: true,
            startDate: true,
            endDate: true,
            isCurrent: true,
            vehicle: {
              select: {
                id: true,
                registrationNo: true,
                make: true,
                model: true,
                year: true,
                chassisNumber: true,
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
            vehicle: {
              select: {
                id: true,
                registrationNo: true,
              },
            },
          },
        },
      },
    });

    if (!customer) {
      return NextResponse.json(
        { success: false, message: "Customer not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: customer,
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

    console.error("Customer detail error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load customer profile." },
      { status: 500 }
    );
  }
}

// UPDATE CUSTOMER DETAILS
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const name = String(body.name || "").trim();
    const phone = body.phone ? String(body.phone).trim() : null;
    const nic = body.nic ? String(body.nic).trim().toUpperCase() : null;
    const email = body.email ? String(body.email).trim().toLowerCase() : null;
    const address = body.address ? String(body.address).trim() : null;

    if (!name) {
      return NextResponse.json(
        { success: false, message: "Customer name is required." },
        { status: 400 }
      );
    }

    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { success: false, message: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        name,
        phone,
        nic,
        email,
        address,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        nic: true,
        address: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Customer updated successfully.",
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
          { success: false, message: "Customer not found." },
          { status: 404 }
        );
      }
      if (code === "P2002") {
        return NextResponse.json(
          {
            success: false,
            message: "A customer with this email or NIC already exists.",
          },
          { status: 409 }
        );
      }
    }

    console.error("Customer update error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update customer." },
      { status: 500 }
    );
  }
}
