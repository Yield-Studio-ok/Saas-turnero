ALTER TABLE "services" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "products" ADD COLUMN "deleted_at" TIMESTAMP(3);

CREATE INDEX "services_businessId_deleted_at_idx" ON "services"("businessId", "deleted_at");
CREATE INDEX "products_businessId_deleted_at_idx" ON "products"("businessId", "deleted_at");
