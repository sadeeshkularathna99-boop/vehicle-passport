import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

// SEARCH SINGLE VEHICLE OR LIST VEHICLES DIRECTORY
export async function GET(request: Request) {
  try {
    const prisma = getPrisma();
    const { searchParams } = new URL(request.url);

    const rawReg = searchParams.get("registrationNo");

    // Exact registration lookup (existing dashboard search behavior)
    if (rawReg !== null) {
      const registrationNo = rawReg.toUpperCase().replace(/[\s-]/g, "");

      if (!registrationNo) {
        return NextResponse.json(
          { success: false, message: "Registration number is required." },
          { status: 400 }
        );
      }

      const vehicle = await prisma.vehicle.findUnique({
        where: { registrationNo },
        select: {
          id: true,
          registrationNo: true,
          make: true,
          model: true,
          year: true,
          chassisNumber: true,
          serviceRecords: {
            orderBy: { serviceDate: "desc" },
            take: 5,
            select: {
              id: true,
              garageName: true,
              serviceDate: true,
              mileage: true,
              description: true,
              status: true,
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
    }

    // Directory listing & search
    const q = (searchParams.get("q") || "").trim();
    const normalizedQ = q.toUpperCase().replace(/[\s-]/g, "");
    const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
    const limit = Math.min(
      50,
      Math.max(1, Number(searchParams.get("limit") || "12") || 12)
    );
    const skip = (page - 1) * limit;

    const where = q
      ? {
          OR: [
            {
              registrationNo: {
                contains: normalizedQ || q,
                mode: "insensitive" as const,
              },
            },
            {
              make: {
                contains: q,
                mode: "insensitive" as const,
              },
            },
            {
              model: {
                contains: q,
                mode: "insensitive" as const,
              },
            },
            {
              chassisNumber: {
                contains: q,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {};

    const [total, vehicles] = await Promise.all([
      prisma.vehicle.count({ where }),
      prisma.vehicle.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          registrationNo: true,
          make: true,
          model: true,
          year: true,
          chassisNumber: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              serviceRecords: true,
              ownerships: true,
            },
          },
          serviceRecords: {
            orderBy: { serviceDate: "desc" },
            take: 1,
            select: {
              id: true,
              serviceDate: true,
              mileage: true,
              description: true,
              garageName: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: vehicles,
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

    console.error("Vehicle search error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to search vehicle." },
      { status: 500 }
    );
  }
}

// REGISTER VEHICLE
export async function POST(request: Request) {
  try {
    const prisma = getPrisma();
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

    const vehicle = await prisma.vehicle.create({
      data: {
        registrationNo,
        make,
        model,
        year,
        chassisNumber,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Vehicle registered successfully.",
        data: vehicle,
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
          message: "Registration number or chassis number already exists.",
        },
        { status: 409 }
      );
    }

    console.error("Vehicle registration error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to register vehicle." },
      { status: 500 }
    );
  }
}
