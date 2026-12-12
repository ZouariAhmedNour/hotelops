-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "purchaseOrderId" INTEGER,
ADD COLUMN     "purchaseOrderLineId" INTEGER;

-- CreateTable
CREATE TABLE "StockPurchaseRequest" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "neededBy" DATE,
    "reason" TEXT NOT NULL DEFAULT 'OTHER',
    "ticketId" INTEGER,
    "supplierId" INTEGER,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" INTEGER,
    "decidedById" INTEGER,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "orderLineId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockPurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockPurchaseOrder" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "supplierId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL DEFAULT 'TND',
    "expectedAt" DATE,
    "notes" TEXT,
    "supplierRef" TEXT,
    "createdById" INTEGER,
    "approvedById" INTEGER,
    "approvedAt" TIMESTAMP(3),
    "sentById" INTEGER,
    "sentAt" TIMESTAMP(3),
    "closedById" INTEGER,
    "closedAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockPurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockPurchaseOrderLine" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "receivedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "unitPrice" DECIMAL(12,2),
    "supplierRef" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockPurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockPurchaseRequest_number_key" ON "StockPurchaseRequest"("number");

-- CreateIndex
CREATE INDEX "StockPurchaseRequest_status_createdAt_idx" ON "StockPurchaseRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "StockPurchaseRequest_itemId_status_idx" ON "StockPurchaseRequest"("itemId", "status");

-- CreateIndex
CREATE INDEX "StockPurchaseRequest_orderLineId_idx" ON "StockPurchaseRequest"("orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "StockPurchaseOrder_number_key" ON "StockPurchaseOrder"("number");

-- CreateIndex
CREATE INDEX "StockPurchaseOrder_status_createdAt_idx" ON "StockPurchaseOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "StockPurchaseOrder_supplierId_status_idx" ON "StockPurchaseOrder"("supplierId", "status");

-- CreateIndex
CREATE INDEX "StockPurchaseOrderLine_orderId_idx" ON "StockPurchaseOrderLine"("orderId");

-- CreateIndex
CREATE INDEX "StockPurchaseOrderLine_itemId_idx" ON "StockPurchaseOrderLine"("itemId");

-- CreateIndex
CREATE INDEX "StockMovement_purchaseOrderId_idx" ON "StockMovement"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "StockMovement_purchaseOrderLineId_idx" ON "StockMovement"("purchaseOrderLineId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "StockPurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "StockPurchaseOrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "MaintenanceTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseRequest" ADD CONSTRAINT "StockPurchaseRequest_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "StockPurchaseOrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrder" ADD CONSTRAINT "StockPurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrder" ADD CONSTRAINT "StockPurchaseOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrder" ADD CONSTRAINT "StockPurchaseOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrder" ADD CONSTRAINT "StockPurchaseOrder_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrder" ADD CONSTRAINT "StockPurchaseOrder_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrderLine" ADD CONSTRAINT "StockPurchaseOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "StockPurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockPurchaseOrderLine" ADD CONSTRAINT "StockPurchaseOrderLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
