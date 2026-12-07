ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "expected_payment_method" TEXT,
  ADD COLUMN IF NOT EXISTS "actual_payment_method" TEXT,
  ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);
