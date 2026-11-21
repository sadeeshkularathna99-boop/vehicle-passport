
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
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
          orderBy: { startDate: "desc" },
          select: {
            id: true,
            startDate: true,
            endDate: true,
            isCurrent: true,
            user: {
              select: {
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
    console.error("Vehicle profile error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to load vehicle profile." },
      { status: 500 }
    );
  }
}
