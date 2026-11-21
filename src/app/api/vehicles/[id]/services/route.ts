import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPrisma } from "@/lib/prisma";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const prisma = getPrisma();
    const { id } = await params;
    const body = await request.json();

    const garageName = String(body.garageName || "").trim();
    const description = String(body.description || "").trim();
    const partsReplaced = String(body.partsReplaced || "").trim();
    const invoiceNumber = String(body.invoiceNumber || "").trim();

    const mileage =
      body.mileage === "" || body.mileage == null
        ? null
        : Number(body.mileage);

    const labourCost =
      body.labourCost === "" || body.labourCost == null
        ? null
        : Number(body.labourCost);

    const partsCost =
      body.partsCost === "" || body.partsCost == null
        ? null
        : Number(body.partsCost);

    const dateText = String(body.serviceDate || "");
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);

    if (!garageName || !description || !dateMatch) {
      return NextResponse.json(
        {
          success: false,
          message: "Garage name, service date and description are required.",
        },
        { status: 400 }
      );
    }

    if (
      mileage !== null &&
      (!Number.isSafeInteger(mileage) || mileage < 0)
    ) {
      return NextResponse.json(
        { success: false, message: "Please enter valid mileage." },
        { status: 400 }
      );
    }

    for (const cost of [labourCost, partsCost]) {
      if (
        cost !== null &&
        (!Number.isFinite(cost) || cost < 0 || cost > 9999999999.99)
      ) {
        return NextResponse.json(
          { success: false, message: "Please enter valid costs." },
          { status: 400 }
        );
      }
    }

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);

    const serviceDate = new Date(Date.UTC(year, month - 1, day, 12));

    if (
      serviceDate.getUTCFullYear() !== year ||
      serviceDate.getUTCMonth() !== month - 1 ||
      serviceDate.getUTCDate() !== day
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid service date." },
        { status: 400 }
      );
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!vehicle) {
      return NextResponse.json(
        { success: false, message: "Vehicle not found." },
        { status: 404 }
      );
    }

    const serviceRecord = await prisma.serviceRecord.create({
      data: {
        vehicleId: id,
        garageName,
        description,
        serviceDate,
        mileage,
        partsReplaced: partsReplaced || null,
        labourCost,
        partsCost,
        invoiceNumber: invoiceNumber || null,
        status: "DRAFT",
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: "Service record saved successfully.",
        data: serviceRecord,
      },
      { status: 201 }
    );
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

    console.error("Service record error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to save service record." },
      { status: 500 }
    );
  }
}
