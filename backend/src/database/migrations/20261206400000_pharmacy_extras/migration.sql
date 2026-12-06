-- Pharmacy extras (wave 4): controlled-drug register, returns to the supplier, drug schedules.

-- CreateEnum
CREATE TYPE "pharmacy_drug_schedule" AS ENUM ('H', 'H1', 'X', 'NDPS');

-- CreateEnum
CREATE TYPE "pharmacy_register_entry_type" AS ENUM ('PURCHASE', 'DISPENSE', 'SALE', 'RETURN', 'ADJUSTMENT', 'WASTAGE', 'SUPPLIER_RETURN');

-- CreateEnum
CREATE TYPE "pharmacy_supplier_return_status" AS ENUM ('DRAFT', 'SENT', 'CREDITED');

-- AlterEnum
ALTER TYPE "pharmacy_movement_type" ADD VALUE 'SUPPLIER_RETURN';

-- AlterTable
ALTER TABLE "pharmacy_medicine" ADD COLUMN "schedule" "pharmacy_drug_schedule";

-- CreateTable
CREATE TABLE "pharmacy_controlled_register" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "schedule" "pharmacy_drug_schedule" NOT NULL,
    "entry_type" "pharmacy_register_entry_type" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "batch_balance_after" INTEGER NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_number" TEXT NOT NULL,
    "patient_id" UUID,
    "prescriber_name" TEXT,
    "prescriber_registration_number" TEXT,
    "witness_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_controlled_register_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_supplier_return" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "pharmacy_supplier_return_status" NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "total_minor" INTEGER NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "sent_by" UUID,
    "credit_amount_minor" INTEGER,
    "credit_note_number" TEXT,
    "credited_at" TIMESTAMPTZ(3),
    "credited_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_supplier_return_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_supplier_return_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_supplier_return_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pharmacy_controlled_register_branch_id_medicine_id_created_at_idx" ON "pharmacy_controlled_register"("branch_id", "medicine_id", "created_at");

-- CreateIndex
CREATE INDEX "pharmacy_controlled_register_batch_id_created_at_idx" ON "pharmacy_controlled_register"("batch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_supplier_return_branch_id_return_number_key" ON "pharmacy_supplier_return"("branch_id", "return_number");

-- CreateIndex
CREATE INDEX "pharmacy_supplier_return_branch_id_status_created_at_idx" ON "pharmacy_supplier_return"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "pharmacy_supplier_return_line_return_id_idx" ON "pharmacy_supplier_return_line"("return_id");

-- CreateIndex
CREATE INDEX "pharmacy_supplier_return_line_batch_id_idx" ON "pharmacy_supplier_return_line"("batch_id");

-- AddForeignKey
ALTER TABLE "pharmacy_controlled_register" ADD CONSTRAINT "pharmacy_controlled_register_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_controlled_register" ADD CONSTRAINT "pharmacy_controlled_register_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_supplier_return_line" ADD CONSTRAINT "pharmacy_supplier_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "pharmacy_supplier_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_supplier_return_line" ADD CONSTRAINT "pharmacy_supplier_return_line_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_supplier_return_line" ADD CONSTRAINT "pharmacy_supplier_return_line_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pharmacy_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A batch never goes below zero, so neither does its running balance in the register.
ALTER TABLE "pharmacy_controlled_register"
  ADD CONSTRAINT "pharmacy_controlled_register_balance_non_negative" CHECK ("batch_balance_after" >= 0);

ALTER TABLE "pharmacy_supplier_return_line"
  ADD CONSTRAINT "pharmacy_supplier_return_line_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "pharmacy_supplier_return"
  ADD CONSTRAINT "pharmacy_supplier_return_credit_non_negative" CHECK ("credit_amount_minor" IS NULL OR "credit_amount_minor" >= 0);

-- AlterEnum
ALTER TYPE "pharmacy_adjustment_kind" ADD VALUE 'WASTAGE';

-- AlterTable
ALTER TABLE "pharmacy_adjustment" ADD COLUMN "witness_id" UUID;
