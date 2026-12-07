-- Existing environments may have received product_sales through db push.
CREATE TABLE IF NOT EXISTS "product_sales" (
  "id" TEXT PRIMARY KEY,
  "product_id" TEXT,
  "business_id" TEXT NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "employee_id" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "unit_price" DOUBLE PRECISION NOT NULL,
  "total" DOUBLE PRECISION NOT NULL,
  "payment_method" TEXT NOT NULL,
  "client_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE "product_sales"
  ADD COLUMN IF NOT EXISTS "receipt_id" TEXT,
  ADD COLUMN IF NOT EXISTS "product_name" TEXT,
  ALTER COLUMN "employee_id" DROP NOT NULL,
  ALTER COLUMN "product_id" DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS "product_sales_product_id_fkey",
  DROP CONSTRAINT IF EXISTS "product_sales_employee_id_fkey";

UPDATE "product_sales" AS s
SET "receipt_id" = COALESCE(s."receipt_id", s."id"),
    "product_name" = COALESCE(s."product_name", p."name")
FROM "products" AS p
WHERE p."id" = s."product_id";

UPDATE "product_sales" SET "receipt_id" = "id" WHERE "receipt_id" IS NULL;

ALTER TABLE "product_sales"
  ALTER COLUMN "receipt_id" SET NOT NULL,
  ADD CONSTRAINT "product_sales_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "product_sales_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "product_sales_business_id_created_at_idx" ON "product_sales"("business_id", "created_at");
