-- CreateEnum
CREATE TYPE "diet_texture" AS ENUM ('NORMAL', 'SOFT', 'MINCED', 'PUREED', 'LIQUID');

-- CreateEnum
CREATE TYPE "diet_meal" AS ENUM ('BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER');

-- CreateEnum
CREATE TYPE "diet_order_status" AS ENUM ('ACTIVE', 'SUPERSEDED', 'STOPPED');

-- CreateTable
CREATE TABLE "diet_type" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "daily_charge_minor" INTEGER,
    "service_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "diet_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_order" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "diet_type_id" UUID NOT NULL,
    "texture" "diet_texture" NOT NULL DEFAULT 'NORMAL',
    "restrictions" TEXT,
    "meals" "diet_meal"[],
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "status" "diet_order_status" NOT NULL DEFAULT 'ACTIVE',
    "ordered_by" UUID NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "ended_by" UUID,
    "end_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "diet_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diet_serving" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "admission_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "meal_date" DATE NOT NULL,
    "meal" "diet_meal" NOT NULL,
    "served_at" TIMESTAMPTZ(3) NOT NULL,
    "served_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "diet_serving_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "diet_type_branch_id_name_key" ON "diet_type"("branch_id", "name");

-- CreateIndex
CREATE INDEX "diet_order_admission_id_created_at_idx" ON "diet_order"("admission_id", "created_at");

-- CreateIndex
CREATE INDEX "diet_order_branch_id_status_idx" ON "diet_order"("branch_id", "status");

-- CreateIndex
CREATE INDEX "diet_order_patient_id_idx" ON "diet_order"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "diet_serving_admission_id_meal_date_meal_key" ON "diet_serving"("admission_id", "meal_date", "meal");

-- CreateIndex
CREATE INDEX "diet_serving_branch_id_meal_date_idx" ON "diet_serving"("branch_id", "meal_date");

-- CreateIndex
CREATE INDEX "diet_serving_patient_id_idx" ON "diet_serving"("patient_id");

-- AddForeignKey
ALTER TABLE "diet_order" ADD CONSTRAINT "diet_order_diet_type_id_fkey" FOREIGN KEY ("diet_type_id") REFERENCES "diet_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_serving" ADD CONSTRAINT "diet_serving_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "diet_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
