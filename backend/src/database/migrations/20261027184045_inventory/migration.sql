-- CreateEnum
CREATE TYPE "inventory_category" AS ENUM ('CONSUMABLE', 'SURGICAL_INSTRUMENT', 'LINEN', 'EQUIPMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "inventory_indent_status" AS ENUM ('REQUESTED', 'PARTLY_ISSUED', 'ISSUED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "inventory_movement_type" AS ENUM ('RECEIPT', 'ISSUE');

-- CreateTable
CREATE TABLE "inventory_item" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "inventory_category" NOT NULL,
    "unit" TEXT NOT NULL,
    "reorder_level" INTEGER NOT NULL DEFAULT 0,
    "quantity_on_hand" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_batch" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "batch_number" TEXT,
    "expiry_date" DATE,
    "quantity" INTEGER NOT NULL,
    "purchase_id" UUID,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_supplier" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contact_person" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "gstin" TEXT,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_purchase" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "purchase_number" TEXT NOT NULL,
    "supplier_id" UUID NOT NULL,
    "supplier_invoice_number" TEXT,
    "invoice_date" DATE,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_minor" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_purchase_line" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "batch_number" TEXT,
    "expiry_date" DATE,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_purchase_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_indent" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "indent_number" TEXT NOT NULL,
    "department_id" UUID NOT NULL,
    "status" "inventory_indent_status" NOT NULL DEFAULT 'REQUESTED',
    "note" TEXT,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requested_by" UUID NOT NULL,
    "last_issued_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "inventory_indent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_indent_line" (
    "id" UUID NOT NULL,
    "indent_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity_requested" INTEGER NOT NULL,
    "quantity_issued" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_indent_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movement" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "batch_id" UUID,
    "type" "inventory_movement_type" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reference_id" UUID NOT NULL,
    "reference_number" TEXT NOT NULL,
    "department_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "inventory_movement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_item_branch_id_category_idx" ON "inventory_item"("branch_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_item_branch_id_code_key" ON "inventory_item"("branch_id", "code");

-- CreateIndex
CREATE INDEX "inventory_batch_item_id_expiry_date_idx" ON "inventory_batch"("item_id", "expiry_date");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_supplier_hospital_id_name_key" ON "inventory_supplier"("hospital_id", "name");

-- CreateIndex
CREATE INDEX "inventory_purchase_branch_id_received_at_idx" ON "inventory_purchase"("branch_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_purchase_branch_id_purchase_number_key" ON "inventory_purchase"("branch_id", "purchase_number");

-- CreateIndex
CREATE INDEX "inventory_purchase_line_purchase_id_idx" ON "inventory_purchase_line"("purchase_id");

-- CreateIndex
CREATE INDEX "inventory_indent_branch_id_status_idx" ON "inventory_indent"("branch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_indent_branch_id_indent_number_key" ON "inventory_indent"("branch_id", "indent_number");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_indent_line_indent_id_item_id_key" ON "inventory_indent_line"("indent_id", "item_id");

-- CreateIndex
CREATE INDEX "inventory_movement_item_id_created_at_idx" ON "inventory_movement"("item_id", "created_at");

-- AddForeignKey
ALTER TABLE "inventory_batch" ADD CONSTRAINT "inventory_batch_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase" ADD CONSTRAINT "inventory_purchase_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "inventory_supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase_line" ADD CONSTRAINT "inventory_purchase_line_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "inventory_purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_purchase_line" ADD CONSTRAINT "inventory_purchase_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_indent_line" ADD CONSTRAINT "inventory_indent_line_indent_id_fkey" FOREIGN KEY ("indent_id") REFERENCES "inventory_indent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_indent_line" ADD CONSTRAINT "inventory_indent_line_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movement" ADD CONSTRAINT "inventory_movement_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Stock can never go below zero, whatever the application does (issues also decrement
-- conditionally). Not expressible in the Prisma schema, so added here.
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_quantity_on_hand_check" CHECK ("quantity_on_hand" >= 0);
ALTER TABLE "inventory_batch" ADD CONSTRAINT "inventory_batch_quantity_check" CHECK ("quantity" >= 0);
