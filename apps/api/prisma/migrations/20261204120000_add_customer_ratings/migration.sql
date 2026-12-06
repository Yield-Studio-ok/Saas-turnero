-- Databases initialized with Prisma schema push may already have this table.
CREATE TABLE IF NOT EXISTS "customer_ratings" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "employee_id" TEXT,
    "customer_name" TEXT NOT NULL,
    "customer_email" TEXT,
    "customer_phone" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "punctuality" TEXT DEFAULT 'a_tiempo',
    "appointment_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_ratings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customer_ratings_business_id_fkey" FOREIGN KEY ("business_id")
        REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customer_ratings_employee_id_fkey" FOREIGN KEY ("employee_id")
        REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
