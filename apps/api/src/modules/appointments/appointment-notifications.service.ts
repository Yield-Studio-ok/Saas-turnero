import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { AppointmentManagementService } from "./appointment-management.service";
import {
  appointmentStart,
  normalizeWhatsAppPhone,
  reminderLeadMs,
} from "./appointment-notification-queue";

const pollMs = 30_000;
const leaseMs = 60_000;
const maxAttempts = 6;

@Injectable()
export class AppointmentNotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppointmentNotificationsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly db: PrismaService,
    private readonly management: AppointmentManagementService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (!this.config.get("WHATSAPP_DELIVERY_URL")) return;
    this.timer = setInterval(() => void this.deliverPending(), pollMs);
    this.timer.unref();
    void this.deliverPending();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async deliverPending(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      const gateway = this.config.get<string>("WHATSAPP_DELIVERY_URL");
      const site = this.config.get<string>("WHATSAPP_PUBLIC_WEB_URL");
      if (!gateway || !site) return;
      const endpoint = new URL(gateway);
      const publicSite = new URL(site);
      const secret = this.config.get<string>("WHATSAPP_DELIVERY_TOKEN");
      const localhost = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
      if (
        (!localhost && (endpoint.protocol !== "https:" || !secret)) ||
        !["http:", "https:"].includes(endpoint.protocol) ||
        !["http:", "https:"].includes(publicSite.protocol)
      ) {
        this.logger.warn("Invalid WhatsApp bridge configuration.");
        return;
      }
      const available = {
        processedAt: null,
        dueAt: { lte: now },
        OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
      };
      const due = await this.db.appointmentNotification.findMany({
        where: available,
        orderBy: { dueAt: "asc" },
        take: 20,
      });
      for (const job of due) {
        const claimedAt = new Date();
        const leaseUntil = new Date(claimedAt.getTime() + leaseMs);
        const claim = await this.db.appointmentNotification.updateMany({
          where: { id: job.id, ...available },
          data: { leaseUntil, attempts: { increment: 1 } },
        });
        if (!claim.count) continue;
        const where = { id: job.id, leaseUntil };
        try {
          const notification = await this.db.appointmentNotification.findFirst({
            where,
            include: {
              appointment: { include: { business: true, service: true } },
            },
          });
          if (!notification) continue;
          const jobNow = new Date();
          const { appointment } = notification;
          const start = appointmentStart(appointment.date, appointment.startTime);
          const phone = normalizeWhatsAppPhone(appointment.customerPhone);
          if (
            !phone ||
            start <= jobNow ||
            !["confirmed", "confirmado"].includes(appointment.status.toLowerCase())
          ) {
            await this.db.appointmentNotification.updateMany({
              where,
              data: { processedAt: jobNow, deliveryStatus: "skipped", leaseUntil: null },
            });
            continue;
          }
          const reminderAt = new Date(start.getTime() - reminderLeadMs);
          if (job.kind === "reminder" && reminderAt > jobNow) {
            await this.db.appointmentNotification.updateMany({
              where,
              data: { dueAt: reminderAt, leaseUntil: null, attempts: { decrement: 1 } },
            });
            continue;
          }
          const link = new URL("/gestionar-turno", publicSite);
          link.hash = this.management.sign({
            appointmentId: appointment.id,
            businessId: appointment.businessId,
          });
          // Residual ms window between read and fetch; a concurrent reschedule increments generation so the current slot is still delivered.
          const response = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key":
                job.kind === "reminder" ? `${job.id}:g${notification.generation}` : job.id,
              ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
            },
            body: JSON.stringify({
              kind: job.kind,
              to: phone,
              recipient: appointment.customerName,
              business: appointment.business.name,
              service: appointment.service.name,
              date: appointment.date,
              startTime: appointment.startTime,
              manageUrl: link.href,
            }),
            redirect: "error",
            signal: AbortSignal.timeout(8_000),
          });
          if (!response.ok) throw new Error("WhatsApp bridge rejected the request");
          const settledAt = new Date();
          const delivered = await this.db.appointmentNotification.updateMany({
            where,
            data: { processedAt: settledAt, deliveryStatus: "delivered", leaseUntil: null },
          });
          if (!delivered.count) {
            this.logger.warn(
              `WhatsApp notification ${job.id} lost its lease after delivery; state left untouched.`,
            );
          }
        } catch {
          const settledAt = new Date();
          const failed = job.attempts + 1 >= maxAttempts;
          const retryAt = new Date(settledAt.getTime() + 60_000 * 2 ** job.attempts);
          await this.db.appointmentNotification.updateMany({
            where,
            data: failed
              ? { processedAt: settledAt, deliveryStatus: "failed", leaseUntil: null }
              : { dueAt: retryAt, leaseUntil: null },
          });
        }
      }
    } catch {
      this.logger.warn("Could not process the WhatsApp queue.");
    } finally {
      this.running = false;
    }
  }
}
