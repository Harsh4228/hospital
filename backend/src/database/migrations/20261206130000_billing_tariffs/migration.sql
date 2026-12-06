-- AlterEnum
ALTER TYPE "billing_payment_mode" ADD VALUE 'CHEQUE' BEFORE 'ADVANCE';

-- CreateEnum
CREATE TYPE "billing_payer_kind" AS ENUM ('SELF', 'CORPORATE', 'INSURANCE', 'SCHEME');

-- AlterTable
ALTER TABLE "billing_bill" ADD COLUMN     "tariff_id" UUID,
ADD COLUMN     "tariff_name" TEXT,
ADD COLUMN     "tariff_override_reason" TEXT,
ADD COLUMN     "payer_kind" "billing_payer_kind" NOT NULL DEFAULT 'SELF',
ADD COLUMN     "payer_name" TEXT,
ADD COLUMN     "corporate_id" UUID,
ADD COLUMN     "payer_share_minor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "credited_minor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "billing_tariff" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "payer_kind" "billing_payer_kind" NOT NULL DEFAULT 'SELF',
    "categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "corporate_id" UUID,
    "payer_share_basis_points" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_tariff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_tariff_rate" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "tariff_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_tariff_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_corporate" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "gstin" TEXT,
    "address" TEXT,
    "credit_days" INTEGER NOT NULL DEFAULT 30,
    "credit_limit_minor" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_corporate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_credit_note" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "credit_note_number" TEXT NOT NULL,
    "bill_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_credit_note_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "billing_tariff_branch_id_code_key" ON "billing_tariff"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "billing_tariff_rate_tariff_id_service_id_key" ON "billing_tariff_rate"("tariff_id", "service_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_corporate_branch_id_code_key" ON "billing_corporate"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "billing_credit_note_branch_id_credit_note_number_key" ON "billing_credit_note"("branch_id", "credit_note_number");

-- CreateIndex
CREATE INDEX "billing_credit_note_bill_id_idx" ON "billing_credit_note"("bill_id");

-- CreateIndex
CREATE INDEX "billing_credit_note_branch_id_issued_at_idx" ON "billing_credit_note"("branch_id", "issued_at");

-- AddForeignKey
ALTER TABLE "billing_tariff_rate" ADD CONSTRAINT "billing_tariff_rate_tariff_id_fkey" FOREIGN KEY ("tariff_id") REFERENCES "billing_tariff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_credit_note" ADD CONSTRAINT "billing_credit_note_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "billing_bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
