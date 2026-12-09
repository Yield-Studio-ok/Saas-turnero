CREATE TABLE "client_work_notes" (
  "id" TEXT PRIMARY KEY,
  "business_id" TEXT NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "identity" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "author_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "client_work_notes_business_id_identity_created_at_idx"
  ON "client_work_notes"("business_id", "identity", "created_at");
