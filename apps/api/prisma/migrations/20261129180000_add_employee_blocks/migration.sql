-- Some databases already have this Prisma table from a schema push.
CREATE TABLE IF NOT EXISTS "employee_blocks" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_blocks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_blocks_business_id_fkey" FOREIGN KEY ("business_id")
        REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "employee_blocks_employee_id_fkey" FOREIGN KEY ("employee_id")
        REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
