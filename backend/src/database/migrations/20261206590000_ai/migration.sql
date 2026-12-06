-- CreateEnum
CREATE TYPE "ai_feature" AS ENUM ('DISCHARGE_SUMMARY', 'CONSULT_NOTE', 'LAB_EXPLANATION');

-- CreateEnum
CREATE TYPE "ai_request_status" AS ENUM ('SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "ai_request_log" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "feature" "ai_feature" NOT NULL,
    "user_id" UUID NOT NULL,
    "patient_id" UUID,
    "source_id" UUID,
    "model" TEXT NOT NULL,
    "status" "ai_request_status" NOT NULL,
    "error_code" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "latency_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "ai_request_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_request_log_branch_id_created_at_idx" ON "ai_request_log"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_request_log_branch_id_feature_created_at_idx" ON "ai_request_log"("branch_id", "feature", "created_at");
