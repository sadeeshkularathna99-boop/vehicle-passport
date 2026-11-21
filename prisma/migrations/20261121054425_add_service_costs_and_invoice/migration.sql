-- AlterTable
ALTER TABLE "ServiceRecord" ADD COLUMN     "invoiceNumber" TEXT,
ADD COLUMN     "labourCost" DECIMAL(12,2),
ADD COLUMN     "partsCost" DECIMAL(12,2),
ADD COLUMN     "partsReplaced" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
