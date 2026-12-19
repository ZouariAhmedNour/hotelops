-- AlterTable
ALTER TABLE "StockCount" ADD COLUMN     "assignedToId" INTEGER;

-- CreateIndex
CREATE INDEX "StockCount_assignedToId_status_idx" ON "StockCount"("assignedToId", "status");

-- AddForeignKey
ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
