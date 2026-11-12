-- CreateEnum
CREATE TYPE "billing_bill_source" AS ENUM ('MANUAL', 'OPD', 'IPD', 'PHARMACY');

-- AlterTable
ALTER TABLE "billing_bill" ADD COLUMN     "source" "billing_bill_source" NOT NULL DEFAULT 'MANUAL';

-- Existing bills: mark them by the record that made them.
UPDATE "billing_bill" b SET "source" = 'OPD' FROM "opd_visit" v WHERE v."bill_id" = b."id";
UPDATE "billing_bill" b SET "source" = 'OPD' FROM "lab_order" o WHERE o."bill_id" = b."id";
UPDATE "billing_bill" b SET "source" = 'IPD' FROM "ipd_admission" a WHERE a."bill_id" = b."id";
UPDATE "billing_bill" b SET "source" = 'PHARMACY' FROM "pharmacy_sale" s WHERE s."bill_id" = b."id";
