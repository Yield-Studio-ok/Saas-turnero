CREATE TABLE "finance_expenses" (
  "id" TEXT PRIMARY KEY,
  "business_id" TEXT NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "concept" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount" > 0),
  "reference" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "finance_expenses_business_id_date_idx" ON "finance_expenses"("business_id", "date");
