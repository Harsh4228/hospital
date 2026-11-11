-- CreateEnum
CREATE TYPE "lab_sample_type" AS ENUM ('BLOOD', 'SERUM', 'PLASMA', 'URINE', 'STOOL', 'CSF', 'SWAB', 'SPUTUM', 'OTHER');

-- CreateEnum
CREATE TYPE "lab_order_status" AS ENUM ('ORDERED', 'COLLECTED', 'RESULT_ENTERED', 'VERIFIED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "lab_order_source" AS ENUM ('OPD', 'IPD', 'WALK_IN');

-- CreateEnum
CREATE TYPE "lab_result_flag" AS ENUM ('NORMAL', 'L', 'H', 'LL', 'HH');

-- CreateTable
CREATE TABLE "lab_test" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "sample_type" "lab_sample_type" NOT NULL,
    "turnaround_hours" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_test_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_test_parameter" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "test_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "decimal_places" INTEGER NOT NULL DEFAULT 1,
    "default_normal_low" DOUBLE PRECISION,
    "default_normal_high" DOUBLE PRECISION,
    "default_critical_low" DOUBLE PRECISION,
    "default_critical_high" DOUBLE PRECISION,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_test_parameter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_test_range" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "parameter_id" UUID NOT NULL,
    "gender" TEXT NOT NULL DEFAULT 'ANY',
    "min_age_months" INTEGER NOT NULL DEFAULT 0,
    "max_age_months" INTEGER NOT NULL DEFAULT 2400,
    "normal_low" DOUBLE PRECISION,
    "normal_high" DOUBLE PRECISION,
    "critical_low" DOUBLE PRECISION,
    "critical_high" DOUBLE PRECISION,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_test_range_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_sample" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sample_number" TEXT NOT NULL,
    "sample_type" "lab_sample_type" NOT NULL,
    "collected_by" UUID NOT NULL,
    "collected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_sample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "patient_id" UUID NOT NULL,
    "ordering_doctor_id" UUID,
    "source" "lab_order_source" NOT NULL,
    "source_id" UUID,
    "status" "lab_order_status" NOT NULL DEFAULT 'ORDERED',
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" UUID,
    "verified_at" TIMESTAMPTZ(3),
    "verified_by" UUID,
    "bill_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_order_item" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "test_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "test_name" TEXT NOT NULL,
    "sample_id" UUID,
    "status" "lab_order_status" NOT NULL DEFAULT 'ORDERED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_result" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "parameter_id" UUID NOT NULL,
    "parameter_name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "numeric_value" DOUBLE PRECISION,
    "unit" TEXT,
    "reference_range" TEXT,
    "flag" "lab_result_flag",
    "notes" TEXT,
    "is_corrected" BOOLEAN NOT NULL DEFAULT false,
    "correction_reason" TEXT,
    "previous_result_id" UUID,
    "entered_by" UUID NOT NULL,
    "entered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_result_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lab_test_service_id_key" ON "lab_test"("service_id");

-- CreateIndex
CREATE INDEX "lab_test_branch_id_is_active_idx" ON "lab_test"("branch_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "lab_test_branch_id_service_id_key" ON "lab_test"("branch_id", "service_id");

-- CreateIndex
CREATE INDEX "lab_test_parameter_branch_id_test_id_idx" ON "lab_test_parameter"("branch_id", "test_id");

-- CreateIndex
CREATE INDEX "lab_test_range_branch_id_parameter_id_idx" ON "lab_test_range"("branch_id", "parameter_id");

-- CreateIndex
CREATE INDEX "lab_sample_branch_id_collected_at_idx" ON "lab_sample"("branch_id", "collected_at");

-- CreateIndex
CREATE UNIQUE INDEX "lab_sample_branch_id_sample_number_key" ON "lab_sample"("branch_id", "sample_number");

-- CreateIndex
CREATE INDEX "lab_order_branch_id_patient_id_created_at_idx" ON "lab_order"("branch_id", "patient_id", "created_at");

-- CreateIndex
CREATE INDEX "lab_order_branch_id_status_created_at_idx" ON "lab_order"("branch_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "lab_order_branch_id_order_number_key" ON "lab_order"("branch_id", "order_number");

-- CreateIndex
CREATE INDEX "lab_order_item_branch_id_order_id_idx" ON "lab_order_item"("branch_id", "order_id");

-- CreateIndex
CREATE INDEX "lab_order_item_branch_id_sample_id_idx" ON "lab_order_item"("branch_id", "sample_id");

-- CreateIndex
CREATE INDEX "lab_result_branch_id_order_id_idx" ON "lab_result"("branch_id", "order_id");

-- CreateIndex
CREATE INDEX "lab_result_branch_id_order_item_id_idx" ON "lab_result"("branch_id", "order_item_id");

-- AddForeignKey
ALTER TABLE "lab_test_parameter" ADD CONSTRAINT "lab_test_parameter_test_id_fkey" FOREIGN KEY ("test_id") REFERENCES "lab_test"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_test_range" ADD CONSTRAINT "lab_test_range_parameter_id_fkey" FOREIGN KEY ("parameter_id") REFERENCES "lab_test_parameter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_order_item" ADD CONSTRAINT "lab_order_item_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "lab_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_order_item" ADD CONSTRAINT "lab_order_item_sample_id_fkey" FOREIGN KEY ("sample_id") REFERENCES "lab_sample"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_result" ADD CONSTRAINT "lab_result_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "lab_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_result" ADD CONSTRAINT "lab_result_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "lab_order_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_result" ADD CONSTRAINT "lab_result_parameter_id_fkey" FOREIGN KEY ("parameter_id") REFERENCES "lab_test_parameter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business CHECK constraints
ALTER TABLE "lab_test" ADD CONSTRAINT "lab_test_turnaround_hours_positive" CHECK ("turnaround_hours" IS NULL OR "turnaround_hours" > 0);
ALTER TABLE "lab_test_parameter" ADD CONSTRAINT "lab_test_parameter_decimal_places_range" CHECK ("decimal_places" >= 0 AND "decimal_places" <= 4);
ALTER TABLE "lab_test_range" ADD CONSTRAINT "lab_test_range_age_range" CHECK ("min_age_months" >= 0 AND "max_age_months" >= "min_age_months");
ALTER TABLE "lab_order" ADD CONSTRAINT "lab_order_cancelled_reason" CHECK ("status" != 'CANCELLED' OR "cancel_reason" IS NOT NULL);
ALTER TABLE "lab_result" ADD CONSTRAINT "lab_result_correction_reason" CHECK ("is_corrected" = false OR "correction_reason" IS NOT NULL);

