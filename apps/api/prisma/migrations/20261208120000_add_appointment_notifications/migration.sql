CREATE TABLE "appointment_notifications" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "due_at" TIMESTAMP(3) NOT NULL,
    "lease_until" TIMESTAMP(3),
    "processed_at" TIMESTAMP(3),
    "delivery_status" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "appointment_notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointment_notifications_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "appointment_notifications_appointment_id_kind_key" ON "appointment_notifications"("appointment_id", "kind");
CREATE INDEX "appointment_notifications_processed_at_due_at_idx" ON "appointment_notifications"("processed_at", "due_at");
