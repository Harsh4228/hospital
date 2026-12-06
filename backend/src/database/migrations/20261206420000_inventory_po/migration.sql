-- Inventory purchase orders (with approval), goods received against them, and vendor returns.

-- AlterEnum
ALTER TYPE "inventory_movement_type" ADD VALUE 'RETURN';

-- CreateEnum
CREATE TYPE "inventory_po_status" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "inventory_return_reason" AS ENUM ('DAMAGED', 'EXPIRED', 'WRONG_ITEM', 'QUALITY_ISSUE', 'EXCESS', 'OTHER');

-- AlterTable
ALTER TABLE "inventory_purchase" ADD COLUMN "purchase_order_id" UUID;

-- AlterTable
ALTER TABLE "inventory_purchase_line" ADD COLUMN "purchase_order_line_id" UUID;

-- CreateTable
CREATE TABLE "inventory_purchase_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "po_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "inventory_po_status" NOT NULL DEFAULT 'DRAFT',
    "expected_date" DATE,
    "notes" TEXT,
    "subtotal_minor" INTEGER NOT NULL,
    "tax_minor" INTEGER NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "submitted_at" TIMESTAMPTZ(3),
    "submitted_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "approved_by" UUID,
    "rejected_at" TIMESTAMPTZ(3),
    "rejected_by" UUID,
    "rejection_reason" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_purchase_order_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity_ordered" INTEGER NOT NULL,
    "quantity_received" INTEGER NOT NULL DEFAULT 0,
    "unit_rate_minor" INTEGER NOT NULL,
    "tax_rate_basis_points" INTEGER NOT NULL DEFAULT 0,
    "line_subtotal_minor" INTEGER NOT NULL,
    "line_tax_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_purchase_order_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_vendor_return" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "reason" "inventory_return_reason" NOT NULL,
    "note" TEXT,
    "total_minor" INTEGER NOT NULL,
    "returned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_vendor_return_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_vendor_return_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_vendor_return_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_purchase_order_branch_id_po_number_key" ON "inventory_purchase_order"("branch_id", "po_number");

-- CreateIndex
CREATE INDEX "inventory_purchase_order_branch_id_status_idx" ON "inventory_purchase_order"("branch_id", "status");

-- CreateIndex
CREATE INDEX "inventory_purchase_order_supplier_id_idx" ON "inventory_purchase_order"("supplier_id");

-- CreateIndex
CREATE INDEX "inventory_purchase_order_line_order_id_idx" ON "inventory_purchase_order_line"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_vendor_return_branch_id_return_number_key" ON "inventory_vendor_return"("branch_id", "return_number");

-- CreateIndex
CREATE INDEX "inventory_vendor_return_branch_id_returned_at_idx" ON "inventory_vendor_return"("branch_id", "returned_at");

-- CreateIndex
CREATE INDEX "inventory_vendor_return_line_return_id_idx" ON "inventory_vendor_return_line"("return_id");

-- AddForeignKey
ALTER TABLE "inventory_purchase" ADD CONSTRAINT "inventory_purchase_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "inventory_purchase_order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase_order" ADD CONSTRAINT "inventory_purchase_order_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "inventory_supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase_order_line" ADD CONSTRAINT "inventory_purchase_order_line_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "inventory_purchase_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase_order_line" ADD CONSTRAINT "inventory_purchase_order_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vendor_return" ADD CONSTRAINT "inventory_vendor_return_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "inventory_supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vendor_return_line" ADD CONSTRAINT "inventory_vendor_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "inventory_vendor_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vendor_return_line" ADD CONSTRAINT "inventory_vendor_return_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vendor_return_line" ADD CONSTRAINT "inventory_vendor_return_line_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
