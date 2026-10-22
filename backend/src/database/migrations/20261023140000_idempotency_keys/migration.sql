-- CreateTable
CREATE TABLE "common_idempotency_key" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "common_idempotency_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "common_idempotency_key_expires_at_idx" ON "common_idempotency_key"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "common_idempotency_key_user_id_key_key" ON "common_idempotency_key"("user_id", "key");
