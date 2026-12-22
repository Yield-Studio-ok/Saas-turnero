CREATE TABLE "employee_services" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "employee_id" TEXT NOT NULL,
  "service_id" TEXT NOT NULL,
  "custom_duration" INTEGER,
  "custom_price" DOUBLE PRECISION,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "employee_services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_services_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "employee_services_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "employee_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "employee_services_employee_id_service_id_key"
  ON "employee_services"("employee_id", "service_id");

CREATE INDEX "employee_services_business_id_service_id_is_active_idx"
  ON "employee_services"("business_id", "service_id", "is_active");

CREATE INDEX "employee_services_business_id_employee_id_is_active_idx"
  ON "employee_services"("business_id", "employee_id", "is_active");
