-- CreateEnum
CREATE TYPE "accounts_nature" AS ENUM ('ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'EQUITY');

-- CreateEnum
CREATE TYPE "accounts_voucher_type" AS ENUM ('RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA');

-- CreateEnum
CREATE TYPE "accounts_voucher_status" AS ENUM ('POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "accounts_voucher_source" AS ENUM ('MANUAL', 'DAY_END', 'REVERSAL');

-- CreateTable
CREATE TABLE "accounts_group" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nature" "accounts_nature" NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "accounts_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts_ledger" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "system_key" TEXT,
    "cash_or_bank" BOOLEAN NOT NULL DEFAULT false,
    "opening_balance_minor" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "accounts_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts_voucher" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "voucher_number" TEXT NOT NULL,
    "type" "accounts_voucher_type" NOT NULL,
    "voucher_date" DATE NOT NULL,
    "narration" TEXT NOT NULL,
    "total_minor" INTEGER NOT NULL,
    "status" "accounts_voucher_status" NOT NULL DEFAULT 'POSTED',
    "source" "accounts_voucher_source" NOT NULL DEFAULT 'MANUAL',
    "day_end_date" DATE,
    "reversal_of_id" UUID,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(3),
    "reverse_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "accounts_voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts_voucher_line" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "ledger_id" UUID NOT NULL,
    "debit_minor" INTEGER NOT NULL DEFAULT 0,
    "credit_minor" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "accounts_voucher_line_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_group_branch_id_code_key" ON "accounts_group"("branch_id", "code");

-- CreateIndex
CREATE INDEX "accounts_ledger_group_id_idx" ON "accounts_ledger"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_ledger_branch_id_code_key" ON "accounts_ledger"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_ledger_branch_id_system_key_key" ON "accounts_ledger"("branch_id", "system_key");

-- CreateIndex
CREATE INDEX "accounts_voucher_branch_id_voucher_date_idx" ON "accounts_voucher"("branch_id", "voucher_date");

-- CreateIndex
CREATE INDEX "accounts_voucher_branch_id_day_end_date_idx" ON "accounts_voucher"("branch_id", "day_end_date");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_voucher_branch_id_voucher_number_key" ON "accounts_voucher"("branch_id", "voucher_number");

-- CreateIndex
CREATE INDEX "accounts_voucher_line_voucher_id_idx" ON "accounts_voucher_line"("voucher_id");

-- CreateIndex
CREATE INDEX "accounts_voucher_line_ledger_id_idx" ON "accounts_voucher_line"("ledger_id");

-- AddForeignKey
ALTER TABLE "accounts_ledger" ADD CONSTRAINT "accounts_ledger_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "accounts_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts_voucher_line" ADD CONSTRAINT "accounts_voucher_line_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "accounts_voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts_voucher_line" ADD CONSTRAINT "accounts_voucher_line_ledger_id_fkey" FOREIGN KEY ("ledger_id") REFERENCES "accounts_ledger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
