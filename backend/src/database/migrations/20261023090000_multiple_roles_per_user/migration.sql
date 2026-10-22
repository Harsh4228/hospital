-- A user can hold several roles; permissions are the union of all of them.
-- Existing users keep their current role as their first (and only) role.

-- CreateTable
CREATE TABLE "auth_user_role" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "auth_user_role_pkey" PRIMARY KEY ("user_id","role_id")
);

-- Copy each user's current role before the column goes.
INSERT INTO "auth_user_role" ("user_id", "role_id", "created_at", "created_by")
SELECT "id", "role_id", "created_at", "created_by" FROM "auth_user";

-- CreateIndex
CREATE INDEX "auth_user_role_role_id_idx" ON "auth_user_role"("role_id");

-- AddForeignKey
ALTER TABLE "auth_user_role" ADD CONSTRAINT "auth_user_role_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_user_role" ADD CONSTRAINT "auth_user_role_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "auth_role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "auth_user" DROP CONSTRAINT "auth_user_role_id_fkey";

-- DropIndex
DROP INDEX "auth_user_hospital_id_role_id_idx";

-- AlterTable
ALTER TABLE "auth_user" DROP COLUMN "role_id";
