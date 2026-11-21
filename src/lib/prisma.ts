import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

type MockServiceRecord = {
  id: string;
  vehicleId: string;
  garageName: string;
  serviceDate: Date;
  mileage: number | null;
  description: string;
  partsReplaced: string | null;
  labourCost: string | null;
  partsCost: string | null;
  invoiceNumber: string | null;
  status: "DRAFT" | "VERIFIED" | "OWNER_NOTE";
  createdAt: Date;
  updatedAt: Date;
};

type MockVehicle = {
  id: string;
  registrationNo: string;
  make: string | null;
  model: string | null;
  year: number | null;
  chassisNumber: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockStore = {
  vehicles: MockVehicle[];
  serviceRecords: MockServiceRecord[];
};

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  mockStore?: MockStore;
};

function getMockStore(): MockStore {
  if (!globalForPrisma.mockStore) {
    const now = new Date();
    const seedVehicleId = "seed-vehicle-kd9213";
    globalForPrisma.mockStore = {
      vehicles: [
        {
          id: seedVehicleId,
          registrationNo: "KD9213",
          make: "Toyota",
          model: "Aqua",
          year: 2018,
          chassisNumber: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      serviceRecords: [],
    };
  }
  return globalForPrisma.mockStore;
}

function createMockPrisma(): PrismaClient {
  console.warn("[AI Studio] Database not connected — using in-memory mock");

  const vehicleDelegate = {
    findMany: async () => getMockStore().vehicles,
    findFirst: async (args?: { where?: { id?: string; registrationNo?: string } }) =>
      vehicleDelegate.findUnique(args ?? {}),
    findUnique: async (args?: {
      where?: { id?: string; registrationNo?: string };
      select?: {
        serviceRecords?: { take?: number };
      };
    }) => {
      const store = getMockStore();
      const where = args?.where ?? {};
      const found = store.vehicles.find(
        (v) =>
          (where.id && v.id === where.id) ||
          (where.registrationNo && v.registrationNo === where.registrationNo)
      );
      if (!found) return null;

      let records = store.serviceRecords
        .filter((r) => r.vehicleId === found.id)
        .sort((a, b) => b.serviceDate.getTime() - a.serviceDate.getTime());

      const take = args?.select?.serviceRecords?.take;
      if (typeof take === "number") {
        records = records.slice(0, take);
      }

      return {
        ...found,
        serviceRecords: records,
        ownerships: [],
      };
    },
    create: async (args: {
      data: {
        registrationNo: string;
        make?: string | null;
        model?: string | null;
        year?: number | null;
        chassisNumber?: string | null;
      };
    }) => {
      const store = getMockStore();
      const duplicate = store.vehicles.find(
        (v) =>
          v.registrationNo === args.data.registrationNo ||
          (args.data.chassisNumber &&
            v.chassisNumber === args.data.chassisNumber)
      );
      if (duplicate) {
        const err = new Error("Unique constraint failed") as Error & {
          code?: string;
        };
        err.code = "P2002";
        throw err;
      }
      const now = new Date();
      const created: MockVehicle = {
        id: `veh_${crypto.randomUUID().slice(0, 12)}`,
        registrationNo: args.data.registrationNo,
        make: args.data.make ?? null,
        model: args.data.model ?? null,
        year: args.data.year ?? null,
        chassisNumber: args.data.chassisNumber ?? null,
        createdAt: now,
        updatedAt: now,
      };
      store.vehicles.push(created);
      return created;
    },
    update: async (args?: { data?: Record<string, unknown> }) => args?.data ?? {},
    delete: async () => ({}),
  };

  const serviceRecordDelegate = {
    findMany: async () => getMockStore().serviceRecords,
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (args: {
      data: {
        vehicleId: string;
        garageName: string;
        description: string;
        serviceDate?: Date;
        mileage?: number | null;
        partsReplaced?: string | null;
        labourCost?: number | null;
        partsCost?: number | null;
        invoiceNumber?: string | null;
        status?: "DRAFT" | "VERIFIED" | "OWNER_NOTE";
      };
    }) => {
      const store = getMockStore();
      const now = new Date();
      const created: MockServiceRecord = {
        id: `srv_${crypto.randomUUID().slice(0, 12)}`,
        vehicleId: args.data.vehicleId,
        garageName: args.data.garageName,
        description: args.data.description,
        serviceDate: args.data.serviceDate ?? now,
        mileage: args.data.mileage ?? null,
        partsReplaced: args.data.partsReplaced ?? null,
        labourCost:
          args.data.labourCost != null ? String(args.data.labourCost) : null,
        partsCost:
          args.data.partsCost != null ? String(args.data.partsCost) : null,
        invoiceNumber: args.data.invoiceNumber ?? null,
        status: args.data.status ?? "DRAFT",
        createdAt: now,
        updatedAt: now,
      };
      store.serviceRecords.push(created);
      return created;
    },
    update: async (args?: { data?: Record<string, unknown> }) => args?.data ?? {},
    delete: async () => ({}),
  };

  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    delete: async () => ({}),
  };

  const delegates: Record<string, unknown> = {
    vehicle: vehicleDelegate,
    serviceRecord: serviceRecordDelegate,
    $disconnect: async () => undefined,
    $connect: async () => undefined,
  };

  return new Proxy(delegates, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      return noOp;
    },
  }) as unknown as PrismaClient;
}

function initPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return createMockPrisma();
  }
  try {
    const adapter = new PrismaPg({ connectionString });
    return new PrismaClient({ adapter });
  } catch {
    return createMockPrisma();
  }
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? initPrisma();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
