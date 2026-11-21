
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  const vehicle = await prisma.vehicle.upsert({
    where: {
      registrationNo: "KD9213",
    },
    update: {},
    create: {
      registrationNo: "KD9213",
      make: "Toyota",
      model: "Aqua",
      year: 2018,
    },
  });

  console.log("Test vehicle created or already exists:", vehicle);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
