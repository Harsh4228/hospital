-- CreateEnum
CREATE TYPE "assets_category" AS ENUM ('MEDICAL_EQUIPMENT', 'IT', 'FURNITURE', 'VEHICLE', 'ELECTRICAL', 'OTHER');

-- CreateEnum
CREATE TYPE "assets_status" AS ENUM ('IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_ORDER', 'CONDEMNED');

-- CreateEnum
CREATE TYPE "assets_breakdown_status" AS ENUM ('OPEN', 'ASSIGNED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "assets_calibration_result" AS ENUM ('PASS', 'FAIL');

-- CreateTable
CREATE TABLE "assets_asset" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "asset_tag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "assets_category" NOT NULL,
    "make" TEXT,
    "model" TEXT,
    "serial_number" TEXT,
    "department_id" UUID,
    "location" TEXT,
    "supplier" TEXT,
    "purchase_date" DATE,
    "cost_paise" INTEGER NOT NULL DEFAULT 0,
    "salvage_paise" INTEGER NOT NULL DEFAULT 0,
    "useful_life_years" INTEGER,
    "warranty_ends_on" DATE,
    "amc_ends_on" DATE,
    "status" "assets_status" NOT NULL DEFAULT 'IN_USE',
    "condemned_at" TIMESTAMPTZ(3),
    "condemned_by" UUID,
    "condemn_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "assets_asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets_pm_schedule" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "frequency_days" INTEGER NOT NULL,
    "next_due_on" DATE NOT NULL,
    "last_done_on" DATE,
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "assets_pm_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets_pm_visit" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "done_on" DATE NOT NULL,
    "results" JSONB NOT NULL DEFAULT '[]',
    "vendor" TEXT,
    "cost_paise" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "assets_pm_visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets_breakdown" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "status" "assets_breakdown_status" NOT NULL DEFAULT 'OPEN',
    "reported_at" TIMESTAMPTZ(3) NOT NULL,
    "reported_by" UUID NOT NULL,
    "assigned_to" TEXT,
    "assigned_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by" UUID,
    "resolution" TEXT,
    "vendor" TEXT,
    "cost_paise" INTEGER NOT NULL DEFAULT 0,
    "downtime_minutes" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "assets_breakdown_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets_calibration" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "calibrated_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "agency" TEXT,
    "certificate_number" TEXT,
    "result" "assets_calibration_result" NOT NULL,
    "notes" TEXT,
    "storage_key" TEXT,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "assets_calibration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assets_asset_branch_id_asset_tag_key" ON "assets_asset"("branch_id", "asset_tag");

-- CreateIndex
CREATE INDEX "assets_asset_branch_id_status_idx" ON "assets_asset"("branch_id", "status");

-- CreateIndex
CREATE INDEX "assets_asset_branch_id_name_idx" ON "assets_asset"("branch_id", "name");

-- CreateIndex
CREATE INDEX "assets_pm_schedule_branch_id_is_active_next_due_on_idx" ON "assets_pm_schedule"("branch_id", "is_active", "next_due_on");

-- CreateIndex
CREATE INDEX "assets_pm_schedule_asset_id_idx" ON "assets_pm_schedule"("asset_id");

-- CreateIndex
CREATE INDEX "assets_pm_visit_schedule_id_done_on_idx" ON "assets_pm_visit"("schedule_id", "done_on");

-- CreateIndex
CREATE INDEX "assets_pm_visit_asset_id_done_on_idx" ON "assets_pm_visit"("asset_id", "done_on");

-- CreateIndex
CREATE INDEX "assets_breakdown_branch_id_status_reported_at_idx" ON "assets_breakdown"("branch_id", "status", "reported_at");

-- CreateIndex
CREATE INDEX "assets_breakdown_asset_id_reported_at_idx" ON "assets_breakdown"("asset_id", "reported_at");

-- CreateIndex
CREATE INDEX "assets_calibration_asset_id_calibrated_on_idx" ON "assets_calibration"("asset_id", "calibrated_on");

-- CreateIndex
CREATE INDEX "assets_calibration_branch_id_due_on_idx" ON "assets_calibration"("branch_id", "due_on");

-- AddForeignKey
ALTER TABLE "assets_pm_schedule" ADD CONSTRAINT "assets_pm_schedule_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets_pm_visit" ADD CONSTRAINT "assets_pm_visit_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "assets_pm_schedule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets_pm_visit" ADD CONSTRAINT "assets_pm_visit_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets_breakdown" ADD CONSTRAINT "assets_breakdown_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets_calibration" ADD CONSTRAINT "assets_calibration_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
