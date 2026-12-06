-- CreateEnum
CREATE TYPE "billing_payment_link_status" AS ENUM ('CREATED', 'PAID', 'EXPIRED', 'CANCELLED');

-- AlterTable
ALTER TABLE "billing_bill" ADD COLUMN     "package_id" UUID,
ADD COLUMN     "package_name" TEXT,
ADD COLUMN     "package_includes" JSONB,
ADD COLUMN     "package_valid_until" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "billing_bill_item" ADD COLUMN     "included_in_package" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "billing_package" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "tax_name" TEXT,
    "tax_rate_basis_points" INTEGER NOT NULL DEFAULT 0,
    "validity_days" INTEGER NOT NULL DEFAULT 30,
    "exclusions" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_package_service" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_package_service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_payment_link" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "status" "billing_payment_link_status" NOT NULL DEFAULT 'CREATED',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_ref" TEXT,
    "url" TEXT,
    "not_sent_reason" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "payment_id" UUID,
    "gateway_payment_ref" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "billing_payment_link_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "billing_package_branch_id_code_key" ON "billing_package"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "billing_package_service_package_id_service_id_key" ON "billing_package_service"("package_id", "service_id");

-- CreateIndex
CREATE INDEX "billing_payment_link_bill_id_idx" ON "billing_payment_link"("bill_id");

-- CreateIndex
CREATE INDEX "billing_payment_link_branch_id_status_expires_at_idx" ON "billing_payment_link"("branch_id", "status", "expires_at");

-- AddForeignKey
ALTER TABLE "billing_package_service" ADD CONSTRAINT "billing_package_service_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "billing_package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_payment_link" ADD CONSTRAINT "billing_payment_link_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "billing_bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
