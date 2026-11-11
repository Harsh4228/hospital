-- CreateTable
CREATE TABLE "notifications_notification" (
    "id" UUID NOT NULL,
    "hospital_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "patient_id" UUID,
    "entity_id" UUID,
    "read_at" TIMESTAMPTZ(3),
    "acknowledged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" UUID,
    "updated_by" UUID,

    CONSTRAINT "notifications_notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_notification_user_id_read_at_created_at_idx" ON "notifications_notification"("user_id", "read_at", "created_at");

-- CreateIndex
CREATE INDEX "notifications_notification_user_id_kind_entity_id_idx" ON "notifications_notification"("user_id", "kind", "entity_id");
