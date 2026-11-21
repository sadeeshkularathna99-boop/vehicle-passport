import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// LIST & SEARCH CUSTOMERS
export async function GET(request: Request) {
  try {
    const prisma = getPrisma();
    const { searchParams } = new URL(request.url);

    const q = (searchParams.get("q") || "").trim();
    const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number(searchParams.get("limit") || "12") || 12)
    );
    const skip = (page - 1) * limit;

    const where = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
            { nic: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [total, customers] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          nic: true,
          address: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              vehicles: true,
            },
          },
          vehicles: {
            where: { isCurrent: true },
            orderBy: { startDate: "desc" },
            select: {
              id: true,
              startDate: true,
              vehicle: {
                select: {
                  id: true,
                  registrationNo: true,
                  make: true,
                  model: true,
                  year: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: customers,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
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

    console.error("Customer list error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load customers." },
      { status: 500 }
    );
  }
}

// CREATE CUSTOMER
export async function POST(request: Request) {
  try {
    const prisma = getPrisma();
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

    const customer = await prisma.user.create({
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

    return NextResponse.json(
      {
        success: true,
        message: "Customer created successfully.",
        data: customer,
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

    console.error("Customer create error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to create customer." },
      { status: 500 }
    );
  }
}
