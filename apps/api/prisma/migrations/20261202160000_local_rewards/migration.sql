ALTER TABLE "businesses"
  ADD COLUMN "loyaltyActive" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "visitPoints" INTEGER NOT NULL DEFAULT 0 CHECK ("visitPoints" >= 0),
  ADD COLUMN "reviewPoints" INTEGER NOT NULL DEFAULT 0 CHECK ("reviewPoints" >= 0);

ALTER TABLE "appointments"
  ADD COLUMN "customerAccountId" TEXT,
  ADD COLUMN "redeemedRewardId" TEXT,
  ADD COLUMN "redeemedRewardName" TEXT,
  ADD COLUMN "redeemedPoints" INTEGER NOT NULL DEFAULT 0 CHECK ("redeemedPoints" >= 0);

CREATE TABLE "rewards" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "businesses"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "cost" INTEGER NOT NULL CHECK ("cost" > 0),
  "active" BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX "rewards_businessId_active_idx" ON "rewards"("businessId", "active");

CREATE TABLE "reward_balances" (
  "businessId" TEXT NOT NULL REFERENCES "businesses"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "accountId" TEXT NOT NULL,
  "points" INTEGER NOT NULL DEFAULT 0 CHECK ("points" >= 0),
  PRIMARY KEY ("businessId", "accountId")
);

CREATE TABLE "reward_movements" (
  "businessId" TEXT NOT NULL REFERENCES "businesses"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "accountId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL REFERENCES "appointments"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("appointmentId", "kind")
);
CREATE INDEX "reward_movements_businessId_accountId_idx" ON "reward_movements"("businessId", "accountId");
