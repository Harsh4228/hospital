-- CreateEnum
CREATE TYPE "cssd_set_status" AS ENUM ('AVAILABLE', 'ISSUED', 'DIRTY', 'IN_CYCLE', 'NEEDS_REPROCESSING');

-- CreateEnum
CREATE TYPE "cssd_method" AS ENUM ('STEAM', 'ETO', 'PLASMA');

-- CreateEnum
CREATE TYPE "cssd_indicator_result" AS ENUM ('PENDING', 'PASS', 'FAIL');

-- CreateEnum
CREATE TYPE "cssd_cycle_status" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "cssd_set" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contents" JSONB NOT NULL DEFAULT '[]',
    "department_id" UUID,
    "sterile_days" INTEGER NOT NULL DEFAULT 30,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "status" "cssd_set_status" NOT NULL DEFAULT 'DIRTY',
    "sterile_until" TIMESTAMPTZ(3),
    "last_cycle_id" UUID,
    "issued_to_department_id" UUID,
    "issued_at" TIMESTAMPTZ(3),
    "recalled_at" TIMESTAMPTZ(3),
    "recall_cycle_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "cssd_set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cssd_cycle" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cycle_number" TEXT NOT NULL,
    "sterilizer_name" TEXT NOT NULL,
    "load_number" TEXT NOT NULL,
    "method" "cssd_method" NOT NULL,
    "status" "cssd_cycle_status" NOT NULL DEFAULT 'IN_PROGRESS',
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "chemical_result" "cssd_indicator_result" NOT NULL DEFAULT 'PENDING',
    "biological_result" "cssd_indicator_result" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "failed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "cssd_cycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cssd_cycle_set" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "cycle_id" UUID NOT NULL,
    "set_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "cssd_cycle_set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cssd_issue" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "set_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "cycle_id" UUID,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "issued_by" UUID NOT NULL,
    "returned_at" TIMESTAMPTZ(3),
    "returned_by" UUID,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "cssd_issue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cssd_set_branch_id_code_key" ON "cssd_set"("branch_id", "code");

-- CreateIndex
CREATE INDEX "cssd_set_branch_id_status_idx" ON "cssd_set"("branch_id", "status");

-- CreateIndex
CREATE INDEX "cssd_set_last_cycle_id_idx" ON "cssd_set"("last_cycle_id");

-- CreateIndex
CREATE UNIQUE INDEX "cssd_cycle_branch_id_cycle_number_key" ON "cssd_cycle"("branch_id", "cycle_number");

-- CreateIndex
CREATE INDEX "cssd_cycle_branch_id_started_at_idx" ON "cssd_cycle"("branch_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "cssd_cycle_set_cycle_id_set_id_key" ON "cssd_cycle_set"("cycle_id", "set_id");

-- CreateIndex
CREATE INDEX "cssd_cycle_set_set_id_idx" ON "cssd_cycle_set"("set_id");

-- CreateIndex
CREATE INDEX "cssd_issue_set_id_issued_at_idx" ON "cssd_issue"("set_id", "issued_at");

-- CreateIndex
CREATE INDEX "cssd_issue_cycle_id_idx" ON "cssd_issue"("cycle_id");

-- AddForeignKey
ALTER TABLE "cssd_cycle_set" ADD CONSTRAINT "cssd_cycle_set_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "cssd_cycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cssd_cycle_set" ADD CONSTRAINT "cssd_cycle_set_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "cssd_set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cssd_issue" ADD CONSTRAINT "cssd_issue_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "cssd_set"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
