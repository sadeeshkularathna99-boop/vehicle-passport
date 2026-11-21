
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// SEARCH VEHICLE
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const registrationNo = searchParams
      .get("registrationNo")
      ?.toUpperCase()
      .replace(/[\s-]/g, "");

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
  } catch (error) {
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
