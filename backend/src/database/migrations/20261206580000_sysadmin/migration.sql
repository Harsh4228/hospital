-- CreateEnum
CREATE TYPE "sysadmin_announcement_kind" AS ENUM ('GENERAL', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "sysadmin_announcement_severity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "sysadmin_backup_type" AS ENUM ('FULL', 'INCREMENTAL', 'RESTORE_TEST');

-- CreateEnum
CREATE TYPE "sysadmin_backup_status" AS ENUM ('SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "sysadmin_announcement" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" "sysadmin_announcement_kind" NOT NULL DEFAULT 'GENERAL',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "severity" "sysadmin_announcement_severity" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "audience_role_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sysadmin_announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sysadmin_backup_run" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "ran_at" TIMESTAMPTZ(3) NOT NULL,
    "type" "sysadmin_backup_type" NOT NULL,
    "status" "sysadmin_backup_status" NOT NULL,
    "size_mb" INTEGER,
    "location" TEXT,
    "note" TEXT,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "sysadmin_backup_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sysadmin_announcement_hospital_id_starts_at_idx" ON "sysadmin_announcement"("hospital_id", "starts_at");

-- CreateIndex
CREATE INDEX "sysadmin_backup_run_hospital_id_ran_at_idx" ON "sysadmin_backup_run"("hospital_id", "ran_at");

-- CreateIndex
CREATE INDEX "sysadmin_backup_run_hospital_id_type_status_ran_at_idx" ON "sysadmin_backup_run"("hospital_id", "type", "status", "ran_at");
