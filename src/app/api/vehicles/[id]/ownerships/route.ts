import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

function parseDateInput(raw: unknown): Date | null {
  if (!raw) {
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12)
    );
  }
  const text = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// ASSIGN OWNER OR TRANSFER VEHICLE OWNERSHIP (ATOMIC, PRESERVES HISTORY)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id: vehicleId } = await params;
    const body = await request.json();

    const startDate = parseDateInput(body.startDate);
    if (!startDate) {
      return NextResponse.json(
        { success: false, message: "Please provide a valid start date." },
        { status: 400 }
      );
    }

    const mode: "existing" | "new" =
      body.mode === "new" || (!body.userId && body.customer)
        ? "new"
        : "existing";

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        id: true,
        ownerships: {
          where: { isCurrent: true },
          select: { id: true, userId: true },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json(
        { success: false, message: "Vehicle not found." },
        { status: 404 }
      );
    }

    if (mode === "existing") {
      const userId = String(body.userId || "").trim();
      if (!userId) {
        return NextResponse.json(
          { success: false, message: "Please select a customer." },
          { status: 400 }
        );
      }

      const customer = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!customer) {
        return NextResponse.json(
          { success: false, message: "Selected customer was not found." },
          { status: 404 }
        );
      }

      const alreadyCurrent = vehicle.ownerships.some(
        (o) => o.userId === userId
      );
      if (alreadyCurrent) {
        return NextResponse.json(
          {
            success: false,
            message: "This customer is already the current owner of this vehicle.",
          },
          { status: 400 }
        );
      }

      const createdOwnership = await prisma.$transaction(async (tx) => {
        await tx.vehicleOwnership.updateMany({
          where: {
            vehicleId,
            isCurrent: true,
          },
          data: {
            isCurrent: false,
            endDate: startDate,
          },
        });

        return tx.vehicleOwnership.create({
          data: {
            vehicleId,
            userId,
            startDate,
            endDate: null,
            isCurrent: true,
          },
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
        });
      });

      return NextResponse.json(
        {
          success: true,
          message:
            vehicle.ownerships.length > 0
              ? "Vehicle ownership transferred successfully."
              : "Owner assigned successfully.",
          data: createdOwnership,
        },
        { status: 201 }
      );
    }

    // mode === "new": create customer + close active ownership + create new ownership atomically
    const c = body.customer ?? {};
    const name = String(c.name || "").trim();
    const phone = c.phone ? String(c.phone).trim() : null;
    const nic = c.nic ? String(c.nic).trim().toUpperCase() : null;
    const email = c.email ? String(c.email).trim().toLowerCase() : null;
    const address = c.address ? String(c.address).trim() : null;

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

    const createdOwnership = await prisma.$transaction(async (tx) => {
      const newCustomer = await tx.user.create({
        data: {
          name,
          phone,
          nic,
          email,
          address,
        },
        select: { id: true },
      });

      await tx.vehicleOwnership.updateMany({
        where: {
          vehicleId,
          isCurrent: true,
        },
        data: {
          isCurrent: false,
          endDate: startDate,
        },
      });

      return tx.vehicleOwnership.create({
        data: {
          vehicleId,
          userId: newCustomer.id,
          startDate,
          endDate: null,
          isCurrent: true,
        },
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
      });
    });

    return NextResponse.json(
      {
        success: true,
        message:
          vehicle.ownerships.length > 0
            ? "New customer created and ownership transferred successfully."
            : "New customer created and assigned as owner.",
        data: createdOwnership,
      },
      { status: 201 }
    );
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

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "A customer with this email or NIC already exists.",
        },
        { status: 409 }
      );
    }

    console.error("Vehicle ownership error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update vehicle ownership." },
      { status: 500 }
    );
  }
}
