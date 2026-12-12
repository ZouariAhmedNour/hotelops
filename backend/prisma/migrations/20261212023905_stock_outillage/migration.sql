-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "loanId" INTEGER;

-- CreateTable
CREATE TABLE "StockToolLoan" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "lotId" INTEGER,
    "quantity" DECIMAL(12,3) NOT NULL,
    "fromBinId" INTEGER NOT NULL,
    "borrowerId" INTEGER NOT NULL,
    "lentById" INTEGER,
    "ticketId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OUT',
    "loanedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" DATE NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "returnCondition" TEXT,
    "returnBinId" INTEGER,
    "receivedById" INTEGER,
    "notes" TEXT,
    "returnNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockToolLoan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockToolInspection" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "lotId" INTEGER,
    "type" TEXT NOT NULL DEFAULT 'CALIBRATION',
    "performedAt" DATE NOT NULL,
    "result" TEXT NOT NULL,
    "nextDueAt" DATE,
    "provider" TEXT,
    "certificateRef" TEXT,
    "notes" TEXT,
    "performedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockToolInspection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockToolLoan_status_dueAt_idx" ON "StockToolLoan"("status", "dueAt");

-- CreateIndex
CREATE INDEX "StockToolLoan_borrowerId_status_idx" ON "StockToolLoan"("borrowerId", "status");

-- CreateIndex
CREATE INDEX "StockToolLoan_itemId_status_idx" ON "StockToolLoan"("itemId", "status");

-- CreateIndex
CREATE INDEX "StockToolLoan_lotId_idx" ON "StockToolLoan"("lotId");

-- CreateIndex
CREATE INDEX "StockToolInspection_itemId_lotId_performedAt_idx" ON "StockToolInspection"("itemId", "lotId", "performedAt");

-- CreateIndex
CREATE INDEX "StockToolInspection_nextDueAt_idx" ON "StockToolInspection"("nextDueAt");

-- CreateIndex
CREATE INDEX "StockMovement_loanId_idx" ON "StockMovement"("loanId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "StockToolLoan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_fromBinId_fkey" FOREIGN KEY ("fromBinId") REFERENCES "StockBin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_returnBinId_fkey" FOREIGN KEY ("returnBinId") REFERENCES "StockBin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_borrowerId_fkey" FOREIGN KEY ("borrowerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_lentById_fkey" FOREIGN KEY ("lentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolLoan" ADD CONSTRAINT "StockToolLoan_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "MaintenanceTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolInspection" ADD CONSTRAINT "StockToolInspection_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolInspection" ADD CONSTRAINT "StockToolInspection_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockToolInspection" ADD CONSTRAINT "StockToolInspection_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
