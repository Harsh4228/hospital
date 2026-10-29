-- Stock management: adjustments, storage locations, supplier details, tenant columns on line rows.

-- CreateEnum
CREATE TYPE "inventory_adjustment_kind" AS ENUM ('ADD', 'REMOVE', 'COUNT', 'WRITE_OFF_EXPIRED', 'ITEM_REMOVED');

-- CreateEnum
CREATE TYPE "inventory_adjustment_reason" AS ENUM ('OPENING_STOCK', 'FOUND', 'RETURNED', 'DAMAGED', 'EXPIRED', 'LOST', 'USED_NOT_RECORDED', 'COUNT_CORRECTION', 'ITEM_REMOVED', 'OTHER');

-- AlterEnum
ALTER TYPE "inventory_movement_type" ADD VALUE 'ADJUSTMENT';

-- AlterTable
ALTER TABLE "inventory_batch" ADD COLUMN     "location_id" UUID,
ADD COLUMN     "unit_cost_minor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
-- Line rows carry their tenant like every other table: copied from the indent they belong to.
ALTER TABLE "inventory_indent_line" ADD COLUMN "branch_id" UUID, ADD COLUMN "hospital_id" UUID;
UPDATE "inventory_indent_line" l SET "hospital_id" = i."hospital_id", "branch_id" = i."branch_id" FROM "inventory_indent" i WHERE i."id" = l."indent_id";
ALTER TABLE "inventory_indent_line" ALTER COLUMN "branch_id" SET NOT NULL, ALTER COLUMN "hospital_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "inventory_item" ADD COLUMN     "deleted_at" TIMESTAMPTZ(3),
ADD COLUMN     "location_id" UUID,
ADD COLUMN     "preferred_supplier_id" UUID,
ADD COLUMN     "reorder_quantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "inventory_purchase_line" ADD COLUMN "branch_id" UUID, ADD COLUMN "hospital_id" UUID;
UPDATE "inventory_purchase_line" l SET "hospital_id" = p."hospital_id", "branch_id" = p."branch_id" FROM "inventory_purchase" p WHERE p."id" = l."purchase_id";
ALTER TABLE "inventory_purchase_line" ALTER COLUMN "branch_id" SET NOT NULL, ALTER COLUMN "hospital_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "inventory_supplier" ADD COLUMN     "city" TEXT,
ADD COLUMN     "lead_time_days" INTEGER,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "payment_terms_days" INTEGER,
ADD COLUMN     "postal_code" TEXT,
ADD COLUMN     "state" TEXT;

-- CreateTable
CREATE TABLE "inventory_location" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_adjustment" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "adjustment_number" TEXT NOT NULL,
    "item_id" UUID NOT NULL,
    "kind" "inventory_adjustment_kind" NOT NULL,
    "reason" "inventory_adjustment_reason" NOT NULL,
    "note" TEXT,
    "quantity_change" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_location_hospital_id_idx" ON "inventory_location"("hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_location_branch_id_code_key" ON "inventory_location"("branch_id", "code");

-- CreateIndex
CREATE INDEX "inventory_adjustment_item_id_created_at_idx" ON "inventory_adjustment"("item_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustment_branch_id_adjustment_number_key" ON "inventory_adjustment"("branch_id", "adjustment_number");

-- CreateIndex
CREATE INDEX "inventory_batch_branch_id_expiry_date_idx" ON "inventory_batch"("branch_id", "expiry_date");

-- CreateIndex
CREATE INDEX "inventory_item_hospital_id_idx" ON "inventory_item"("hospital_id");

-- AddForeignKey
ALTER TABLE "inventory_adjustment" ADD CONSTRAINT "inventory_adjustment_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_preferred_supplier_id_fkey" FOREIGN KEY ("preferred_supplier_id") REFERENCES "inventory_supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batch" ADD CONSTRAINT "inventory_batch_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "inventory_location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Batches received before this migration: their cost comes from the purchase line they arrived on.
UPDATE "inventory_batch" b SET "unit_cost_minor" = l."unit_cost_minor"
FROM "inventory_purchase_line" l
WHERE l."purchase_id" = b."purchase_id" AND l."item_id" = b."item_id" AND l."batch_number" IS NOT DISTINCT FROM b."batch_number";

ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_reorder_quantity_check" CHECK ("reorder_quantity" >= 0);
ALTER TABLE "inventory_batch" ADD CONSTRAINT "inventory_batch_unit_cost_check" CHECK ("unit_cost_minor" >= 0);
