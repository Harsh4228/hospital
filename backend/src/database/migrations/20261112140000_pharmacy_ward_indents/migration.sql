-- CreateEnum
CREATE TYPE "pharmacy_indent_status" AS ENUM ('REQUESTED', 'DISPENSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "pharmacy_return_line" ADD COLUMN     "sale_line_id" UUID;

-- CreateTable
CREATE TABLE "pharmacy_indent" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "indent_number" TEXT NOT NULL,
    "admission_id" UUID NOT NULL,
    "admission_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "ward_name" TEXT NOT NULL,
    "bed_code" TEXT NOT NULL,
    "status" "pharmacy_indent_status" NOT NULL DEFAULT 'REQUESTED',
    "note" TEXT,
    "sale_id" UUID,
    "dispensed_at" TIMESTAMPTZ(3),
    "dispensed_by" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancel_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "pharmacy_indent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmacy_indent_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "indent_id" UUID NOT NULL,
    "medicine_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "dispensed_quantity" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmacy_indent_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pharmacy_indent_branch_id_status_created_at_idx" ON "pharmacy_indent"("branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "pharmacy_indent_admission_id_idx" ON "pharmacy_indent"("admission_id");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_indent_branch_id_indent_number_key" ON "pharmacy_indent"("branch_id", "indent_number");

-- CreateIndex
CREATE UNIQUE INDEX "pharmacy_indent_sale_id_key" ON "pharmacy_indent"("sale_id");

-- CreateIndex
CREATE INDEX "pharmacy_indent_line_indent_id_idx" ON "pharmacy_indent_line"("indent_id");

-- CreateIndex
CREATE INDEX "pharmacy_return_line_sale_line_id_idx" ON "pharmacy_return_line"("sale_line_id");

-- AddForeignKey
ALTER TABLE "pharmacy_indent_line" ADD CONSTRAINT "pharmacy_indent_line_indent_id_fkey" FOREIGN KEY ("indent_id") REFERENCES "pharmacy_indent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmacy_indent_line" ADD CONSTRAINT "pharmacy_indent_line_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmacy_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Quantities asked for are positive; what was dispensed is never more than was asked for.
ALTER TABLE "pharmacy_indent_line"
  ADD CONSTRAINT "pharmacy_indent_line_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "pharmacy_indent_line_dispensed_range" CHECK ("dispensed_quantity" >= 0 AND "dispensed_quantity" <= "quantity");
