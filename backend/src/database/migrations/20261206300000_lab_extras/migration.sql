-- Lab extras: test packages / panels and outsourced test tracking.

-- AlterTable
ALTER TABLE "lab_order_item" ADD COLUMN     "package_id" UUID,
ADD COLUMN     "package_name" TEXT,
ADD COLUMN     "outsource_lab_name" TEXT,
ADD COLUMN     "outsourced_at" TIMESTAMPTZ(3),
ADD COLUMN     "outsourced_by" UUID,
ADD COLUMN     "outsource_expected_at" TIMESTAMPTZ(3),
ADD COLUMN     "outsource_reference" TEXT,
ADD COLUMN     "outsource_received_at" TIMESTAMPTZ(3),
ADD COLUMN     "outsource_received_by" UUID;

-- CreateTable
CREATE TABLE "lab_package" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_package_test" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "test_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "lab_package_test_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lab_order_item_branch_id_outsourced_at_outsource_received_a_idx" ON "lab_order_item"("branch_id", "outsourced_at", "outsource_received_at");

-- CreateIndex
CREATE INDEX "lab_package_branch_id_is_active_idx" ON "lab_package"("branch_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "lab_package_branch_id_service_id_key" ON "lab_package"("branch_id", "service_id");

-- CreateIndex
CREATE INDEX "lab_package_test_branch_id_test_id_idx" ON "lab_package_test"("branch_id", "test_id");

-- CreateIndex
CREATE UNIQUE INDEX "lab_package_test_package_id_test_id_key" ON "lab_package_test"("package_id", "test_id");

-- AddForeignKey
ALTER TABLE "lab_package_test" ADD CONSTRAINT "lab_package_test_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "lab_package"("id") ON DELETE CASCADE ON UPDATE CASCADE;
