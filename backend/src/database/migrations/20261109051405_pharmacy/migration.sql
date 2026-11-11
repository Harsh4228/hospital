-- CreateEnum
CREATE TYPE "pharmacy_movement_type" AS ENUM ('RECEIPT', 'SALE', 'DISPENSE', 'RETURN', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "pharmacy_adjustment_kind" AS ENUM ('ADD', 'REMOVE', 'COUNT', 'WRITE_OFF_EXPIRED');

-- CreateEnum
CREATE TYPE "pharmacy_sale_status" AS ENUM ('COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "opd_prescription_item" ADD COLUMN     "medicine_id" UUID;

-- CreateTable
CREATE TABLE "pharmacy_medicine" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "generic_name" TEXT,
    "category" TEXT,
    "form" TEXT NOT NULL,
    "strength" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'unit',
    "price_minor" INTEGER NOT NULL,
    "tax_percent" INTEGER NOT NULL DEFAULT 0,
    "reorder_level" INTEGER NOT NULL DEFAULT 0,
    "quantity_on_hand" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_medicine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_batch" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_number" TEXT NOT NULL,
    "expiry_date" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL DEFAULT 0,
    "mrp_minor" INTEGER NOT NULL DEFAULT 0,
    "purchase_id" UUID,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_purchase" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "purchase_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "supplier_invoice_number" TEXT,
    "invoice_date" DATE,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_minor" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_purchase_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_number" TEXT NOT NULL,
    "expiry_date" DATE NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL,
    "mrp_minor" INTEGER NOT NULL DEFAULT 0,
    "line_total_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_purchase_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_sale" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_number" TEXT NOT NULL,
    "patient_id" UUID,
    "prescription_id" UUID,
    "bill_id" UUID,
    "status" "pharmacy_sale_status" NOT NULL DEFAULT 'COMPLETED',
    "subtotal_minor" INTEGER NOT NULL,
    "tax_minor" INTEGER NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_sale_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "prescription_item_id" UUID,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "tax_percent" INTEGER NOT NULL DEFAULT 0,
    "tax_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL,
    "substitution_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_sale_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_return" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_number" TEXT NOT NULL,
    "sale_id" UUID,
    "patient_id" UUID,
    "total_minor" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_return_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_return_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "refund_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_return_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_movement" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID,
    "type" "pharmacy_movement_type" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_number" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "pharmacy_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_adjustment" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "adjustment_number" TEXT NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID,
    "kind" "pharmacy_adjustment_kind" NOT NULL,
    "reason" TEXT NOT NULL,
    "quantity_change" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_adjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pharmacy_medicine_branch_id_is_active_idx" ON "pharmacy_medicine"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "pharmacy_medicine_hospital_id_idx" ON "pharmacy_medicine"("hospital_id");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_medicine_branch_id_code_key" ON "pharmacy_medicine"("branch_id", "code");

-- CreateIndex
CREATE INDEX "pharmacy_batch_medicine_id_expiry_date_idx" ON "pharmacy_batch"("medicine_id", "expiry_date");

-- CreateIndex
CREATE INDEX "pharmacy_batch_branch_id_expiry_date_idx" ON "pharmacy_batch"("branch_id", "expiry_date");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_branch_id_received_at_idx" ON "pharmacy_purchase"("branch_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_purchase_branch_id_purchase_number_key" ON "pharmacy_purchase"("branch_id", "purchase_number");

-- CreateIndex
CREATE INDEX "pharmacy_purchase_line_purchase_id_idx" ON "pharmacy_purchase_line"("purchase_id");

-- CreateIndex
CREATE INDEX "pharmacy_sale_branch_id_created_at_idx" ON "pharmacy_sale"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "pharmacy_sale_patient_id_created_at_idx" ON "pharmacy_sale"("patient_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_sale_branch_id_sale_number_key" ON "pharmacy_sale"("branch_id", "sale_number");

-- CreateIndex
CREATE INDEX "pharmacy_sale_line_sale_id_idx" ON "pharmacy_sale_line"("sale_id");

-- CreateIndex
CREATE INDEX "pharmacy_return_branch_id_created_at_idx" ON "pharmacy_return"("branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_return_branch_id_return_number_key" ON "pharmacy_return"("branch_id", "return_number");

-- CreateIndex
CREATE INDEX "pharmacy_return_line_return_id_idx" ON "pharmacy_return_line"("return_id");

-- CreateIndex
CREATE INDEX "pharmacy_movement_medicine_id_created_at_idx" ON "pharmacy_movement"("medicine_id", "created_at");

-- CreateIndex
CREATE INDEX "pharmacy_adjustment_medicine_id_created_at_idx" ON "pharmacy_adjustment"("medicine_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_adjustment_branch_id_adjustment_number_key" ON "pharmacy_adjustment"("branch_id", "adjustment_number");

-- AddForeignKey
ALTER TABLE "pharmacy_batch" ADD CONSTRAINT "pharmacy_batch_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_purchase_line" ADD CONSTRAINT "pharmacy_purchase_line_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "pharmacy_purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_purchase_line" ADD CONSTRAINT "pharmacy_purchase_line_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_sale_line" ADD CONSTRAINT "pharmacy_sale_line_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "pharmacy_sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_sale_line" ADD CONSTRAINT "pharmacy_sale_line_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_sale_line" ADD CONSTRAINT "pharmacy_sale_line_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_return" ADD CONSTRAINT "pharmacy_return_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "pharmacy_sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_return_line" ADD CONSTRAINT "pharmacy_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "pharmacy_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_return_line" ADD CONSTRAINT "pharmacy_return_line_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_return_line" ADD CONSTRAINT "pharmacy_return_line_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_movement" ADD CONSTRAINT "pharmacy_movement_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_movement" ADD CONSTRAINT "pharmacy_movement_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_batch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_adjustment" ADD CONSTRAINT "pharmacy_adjustment_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints for money and stock safety
ALTER TABLE "pharmacy_medicine"
  ADD CONSTRAINT "pharmacy_medicine_price_non_negative" CHECK ("price_minor" >= 0),
  ADD CONSTRAINT "pharmacy_medicine_tax_non_negative" CHECK ("tax_percent" >= 0),
  ADD CONSTRAINT "pharmacy_medicine_reorder_level_non_negative" CHECK ("reorder_level" >= 0),
  ADD CONSTRAINT "pharmacy_medicine_quantity_on_hand_non_negative" CHECK ("quantity_on_hand" >= 0);

ALTER TABLE "pharmacy_batch"
  ADD CONSTRAINT "pharmacy_batch_quantity_non_negative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "pharmacy_batch_unit_cost_non_negative" CHECK ("unit_cost_minor" >= 0),
  ADD CONSTRAINT "pharmacy_batch_mrp_non_negative" CHECK ("mrp_minor" >= 0);

ALTER TABLE "pharmacy_purchase"
  ADD CONSTRAINT "pharmacy_purchase_total_non_negative" CHECK ("total_minor" >= 0);

ALTER TABLE "pharmacy_purchase_line"
  ADD CONSTRAINT "pharmacy_purchase_line_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "pharmacy_purchase_line_unit_cost_non_negative" CHECK ("unit_cost_minor" >= 0),
  ADD CONSTRAINT "pharmacy_purchase_line_mrp_non_negative" CHECK ("mrp_minor" >= 0),
  ADD CONSTRAINT "pharmacy_purchase_line_total_non_negative" CHECK ("line_total_minor" >= 0);

ALTER TABLE "pharmacy_sale"
  ADD CONSTRAINT "pharmacy_sale_subtotal_non_negative" CHECK ("subtotal_minor" >= 0),
  ADD CONSTRAINT "pharmacy_sale_tax_non_negative" CHECK ("tax_minor" >= 0),
  ADD CONSTRAINT "pharmacy_sale_total_non_negative" CHECK ("total_minor" >= 0);

ALTER TABLE "pharmacy_sale_line"
  ADD CONSTRAINT "pharmacy_sale_line_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "pharmacy_sale_line_unit_price_non_negative" CHECK ("unit_price_minor" >= 0),
  ADD CONSTRAINT "pharmacy_sale_line_tax_percent_non_negative" CHECK ("tax_percent" >= 0),
  ADD CONSTRAINT "pharmacy_sale_line_tax_non_negative" CHECK ("tax_minor" >= 0),
  ADD CONSTRAINT "pharmacy_sale_line_total_non_negative" CHECK ("total_minor" >= 0);

ALTER TABLE "pharmacy_return"
  ADD CONSTRAINT "pharmacy_return_total_non_negative" CHECK ("total_minor" >= 0);

ALTER TABLE "pharmacy_return_line"
  ADD CONSTRAINT "pharmacy_return_line_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "pharmacy_return_line_refund_non_negative" CHECK ("refund_minor" >= 0);

ALTER TABLE "pharmacy_movement"
  ADD CONSTRAINT "pharmacy_movement_balance_after_non_negative" CHECK ("balance_after" >= 0);

