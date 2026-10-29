-- CreateEnum
CREATE TYPE "billing_bill_status" AS ENUM ('DRAFT', 'FINAL', 'CANCELLED');

-- CreateEnum
CREATE TYPE "billing_payment_kind" AS ENUM ('PAYMENT', 'DEPOSIT', 'REFUND');

-- CreateEnum
CREATE TYPE "billing_payment_mode" AS ENUM ('CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'ADVANCE');

-- CreateTable
CREATE TABLE "billing_bill" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bill_number" TEXT,
    "patient_id" UUID NOT NULL,
    "status" "billing_bill_status" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "subtotal_minor" INTEGER NOT NULL DEFAULT 0,
    "discount_minor" INTEGER NOT NULL DEFAULT 0,
    "tax_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL DEFAULT 0,
    "paid_minor" INTEGER NOT NULL DEFAULT 0,
    "discount_reason" TEXT,
    "discount_approved_by" UUID,
    "finalised_at" TIMESTAMPTZ(3),
    "finalised_by" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_bill_item" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "service_id" UUID,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "discount_minor" INTEGER NOT NULL DEFAULT 0,
    "tax_name" TEXT,
    "tax_rate_basis_points" INTEGER NOT NULL DEFAULT 0,
    "tax_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_bill_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_payment" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "receipt_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "bill_id" UUID,
    "kind" "billing_payment_kind" NOT NULL,
    "mode" "billing_payment_mode" NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "billing_bill_branch_id_patient_id_created_at_idx" ON "billing_bill"("branch_id", "patient_id", "created_at");

-- CreateIndex
CREATE INDEX "billing_bill_branch_id_status_created_at_idx" ON "billing_bill"("branch_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "billing_bill_branch_id_bill_number_key" ON "billing_bill"("branch_id", "bill_number");

-- CreateIndex
CREATE INDEX "billing_bill_item_bill_id_idx" ON "billing_bill_item"("bill_id");

-- CreateIndex
CREATE INDEX "billing_payment_branch_id_patient_id_received_at_idx" ON "billing_payment"("branch_id", "patient_id", "received_at");

-- CreateIndex
CREATE INDEX "billing_payment_branch_id_received_at_idx" ON "billing_payment"("branch_id", "received_at");

-- CreateIndex
CREATE INDEX "billing_payment_bill_id_idx" ON "billing_payment"("bill_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_payment_branch_id_receipt_number_key" ON "billing_payment"("branch_id", "receipt_number");

-- AddForeignKey
ALTER TABLE "billing_bill_item" ADD CONSTRAINT "billing_bill_item_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "billing_bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_payment" ADD CONSTRAINT "billing_payment_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "billing_bill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Money and quantities can never go negative; a payment is never zero.
ALTER TABLE "billing_bill" ADD CONSTRAINT "billing_bill_amounts_check" CHECK (
  "subtotal_minor" >= 0 AND "discount_minor" >= 0 AND "discount_minor" <= "subtotal_minor"
  AND "tax_minor" >= 0 AND "total_minor" = "subtotal_minor" - "discount_minor" + "tax_minor"
  AND "paid_minor" >= 0 AND "paid_minor" <= "total_minor"
);
-- A draft has no bill number yet; a final bill always has one.
ALTER TABLE "billing_bill" ADD CONSTRAINT "billing_bill_number_check" CHECK ("status" <> 'DRAFT' OR "bill_number" IS NULL);
ALTER TABLE "billing_bill" ADD CONSTRAINT "billing_bill_final_number_check" CHECK ("status" <> 'FINAL' OR "bill_number" IS NOT NULL);
ALTER TABLE "billing_bill_item" ADD CONSTRAINT "billing_bill_item_amounts_check" CHECK (
  "quantity" > 0 AND "unit_price_minor" >= 0 AND "discount_minor" >= 0
  AND "discount_minor" <= "quantity" * "unit_price_minor" AND "tax_rate_basis_points" >= 0 AND "tax_minor" >= 0
  AND "total_minor" = "quantity" * "unit_price_minor" - "discount_minor" + "tax_minor"
);
ALTER TABLE "billing_payment" ADD CONSTRAINT "billing_payment_amount_check" CHECK ("amount_minor" > 0);
-- Payments settle a bill; deposits never have one.
ALTER TABLE "billing_payment" ADD CONSTRAINT "billing_payment_bill_check" CHECK (
  ("kind" <> 'PAYMENT' OR "bill_id" IS NOT NULL) AND ("kind" <> 'DEPOSIT' OR "bill_id" IS NULL)
);
