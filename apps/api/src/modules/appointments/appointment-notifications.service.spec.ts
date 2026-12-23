import { BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { bookingDayOfWeek } from "../../utils/availability.engine";
import { AppointmentManagementService } from "./appointment-management.service";
import {
  appointmentStart,
  enqueueWhatsAppNotifications,
  normalizeWhatsAppPhone,
  reminderDueAt,
  reminderLeadMs,
} from "./appointment-notification-queue";
import { AppointmentNotificationsService } from "./appointment-notifications.service";
import { AppointmentsService } from "./appointments.service";

type NotificationJob = {
  id: string;
  appointmentId: string;
  kind: "confirmation" | "reminder";
  dueAt: Date;
  leaseUntil: Date | null;
  processedAt: Date | null;
  deliveryStatus: string | null;
  attempts: number;
};

type AppointmentRecord = {
  id: string;
  businessId: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  customerName: string;
  customerPhone: string | null;
  business: { name: string };
  service: { name: string };
};

const futureDate = (daysAhead = 7) =>
  new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);

function matchesAvailable(job: NotificationJob, where: any) {
  if (where.id && job.id !== where.id) return false;
  if (where.appointmentId && job.appointmentId !== where.appointmentId) return false;
  if (where.kind && job.kind !== where.kind) return false;
  if (where.processedAt === null && job.processedAt !== null) return false;
  if (where.dueAt?.lte && job.dueAt > where.dueAt.lte) return false;
  if (where.leaseUntil !== undefined && job.leaseUntil?.getTime() !== where.leaseUntil?.getTime()) {
    return false;
  }
  if (where.OR) {
    const leaseAllowed = where.OR.some((clause: any) => {
      if (clause.leaseUntil === null) return job.leaseUntil === null;
      if (clause.leaseUntil?.lte) {
        return job.leaseUntil !== null && job.leaseUntil <= clause.leaseUntil.lte;
      }
      return false;
    });
    if (!leaseAllowed) return false;
  }
  return true;
}

describe("AppointmentNotificationsService & queue (unit)", () => {
  let day: string;
  let jobs: NotificationJob[];
  let appointmentRecord: AppointmentRecord;
  let mockPrisma: any;
  let appointments: AppointmentsService;
  let management: AppointmentManagementService;

  const createWorker = (overrides: Record<string, string | undefined> = {}) => {
    const config = new ConfigService({
      WHATSAPP_DELIVERY_URL: "https://bridge.turnero.test/send",
      WHATSAPP_PUBLIC_WEB_URL: "https://turnero.example",
      WHATSAPP_DELIVERY_TOKEN: "bridge-secret",
      ...overrides,
    });
    return new AppointmentNotificationsService(mockPrisma, management, config);
  };

  beforeEach(() => {
    day = futureDate(7);
    jobs = [];
    appointmentRecord = {
      id: "appt-wa-1",
      businessId: "biz-1",
      date: day,
      startTime: "12:00",
      endTime: "12:30",
      status: "confirmed",
      customerName: "Inés Muñoz",
      customerPhone: "+54 9 351 555 1234",
      business: { name: "Salón Ejemplo" },
      service: { name: "Corte" },
    };

    mockPrisma = {
      business: {
        findUnique: jest.fn().mockResolvedValue({ id: "biz-1" }),
      },
      service: {
        findUnique: jest.fn().mockResolvedValue({ id: "srv-1", duration: 30, price: 100 }),
      },
      employeeService: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      schedule: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          if (where.dayOfWeek === bookingDayOfWeek(day)) {
            return Promise.resolve([{ startTime: "09:00", endTime: "18:00" }]);
          }
          return Promise.resolve([]);
        }),
      },
      employeeBlock: { findMany: jest.fn().mockResolvedValue([]) },
      appointment: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockImplementation(() => Promise.resolve({ ...appointmentRecord })),
        create: jest.fn().mockImplementation(({ data }) => {
          appointmentRecord = {
            ...appointmentRecord,
            id: "appt-wa-1",
            date: data.date,
            startTime: data.startTime,
            endTime: data.endTime,
            customerPhone: data.customerPhone,
          };
          return Promise.resolve({ ...appointmentRecord });
        }),
        update: jest.fn().mockImplementation(({ data }) => {
          appointmentRecord = { ...appointmentRecord, ...data };
          return Promise.resolve({ ...appointmentRecord });
        }),
      },
      appointmentNotification: {
        createMany: jest.fn().mockImplementation(({ data }) => {
          let count = 0;
          for (const item of data) {
            const exists = jobs.some(
              (existing) =>
                existing.appointmentId === item.appointmentId && existing.kind === item.kind,
            );
            if (!exists) {
              jobs.push({
                id: `notif-${item.kind}-${jobs.length + 1}`,
                appointmentId: item.appointmentId,
                kind: item.kind,
                dueAt: item.dueAt,
                leaseUntil: null,
                processedAt: null,
                deliveryStatus: null,
                attempts: 0,
              });
              count += 1;
            }
          }
          return Promise.resolve({ count });
        }),
        findMany: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve(
            jobs
              .filter((job) => matchesAvailable(job, where))
              .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
              .map((job) => ({ ...job })),
          ),
        ),
        findUniqueOrThrow: jest.fn().mockImplementation(({ where }) => {
          const job = jobs.find((item) => item.id === where.id);
          if (!job) throw new Error("Notification not found");
          return Promise.resolve({ ...job, appointment: { ...appointmentRecord } });
        }),
        updateMany: jest.fn().mockImplementation(({ where, data }) => {
          let count = 0;
          for (const job of jobs) {
            if (!matchesAvailable(job, where)) continue;
            if (data.dueAt !== undefined) job.dueAt = data.dueAt;
            if (data.leaseUntil !== undefined) job.leaseUntil = data.leaseUntil;
            if (data.processedAt !== undefined) job.processedAt = data.processedAt;
            if (data.deliveryStatus !== undefined) job.deliveryStatus = data.deliveryStatus;
            if (typeof data.attempts === "number") job.attempts = data.attempts;
            if (data.attempts?.increment) job.attempts += data.attempts.increment;
            if (data.attempts?.decrement) job.attempts -= data.attempts.decrement;
            count += 1;
          }
          return Promise.resolve({ count });
        }),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: "emp-1" }]),
      $transaction: jest.fn().mockImplementation(async (callback) => callback(mockPrisma)),
    };

    appointments = new AppointmentsService(mockPrisma);
    management = new AppointmentManagementService(
      new ConfigService({ JWT_SECRET: "notif-unit-secret" }),
      appointments,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("queue helpers and booking opt-in", () => {
    it("normalizes international WhatsApp numbers and rejects local numbers without country code", () => {
      expect(normalizeWhatsAppPhone("+54 9 351 555-1234")).toBe("5493515551234");
      expect(normalizeWhatsAppPhone("0054 9 11 2233-4455")).toBe("5491122334455");
      expect(normalizeWhatsAppPhone("5493515551234")).toBe("5493515551234");
      expect(normalizeWhatsAppPhone("3515551234")).toBeUndefined();
      expect(normalizeWhatsAppPhone("")).toBeUndefined();
    });

    it("enqueues confirmation immediately and reminder 24h before when booking with WhatsApp opt-in", async () => {
      await expect(
        appointments.createAppointment({
          businessId: "biz-1",
          employeeId: "emp-1",
          serviceId: "srv-1",
          date: day,
          startTime: "12:00",
          endTime: "12:30",
          customerName: "Inés Muñoz",
          customerEmail: "ines@cliente.test",
          customerPhone: "3515551234",
          whatsappOptIn: true,
        }),
      ).rejects.toThrow(BadRequestException);

      await appointments.createAppointment({
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-1",
        date: day,
        startTime: "12:00",
        endTime: "12:30",
        customerName: "Inés Muñoz",
        customerEmail: "ines@cliente.test",
        customerPhone: "+54 9 351 555 1234",
        whatsappOptIn: true,
      });

      expect(jobs).toHaveLength(2);
      const confirmation = jobs.find((job) => job.kind === "confirmation")!;
      const reminder = jobs.find((job) => job.kind === "reminder")!;
      const expectedStart = appointmentStart(day, "12:00");
      expect(confirmation.dueAt.getTime()).toBeLessThanOrEqual(Date.now());
      expect(reminder.dueAt.getTime()).toBe(expectedStart.getTime() - reminderLeadMs);
    });

    it("keeps a short-notice reminder at appointment start so it can adjust if rescheduled later", () => {
      const now = new Date("2026-12-21T10:00:00-03:00");
      const shortNoticeStart = new Date("2026-12-21T16:00:00-03:00");
      expect(reminderDueAt(shortNoticeStart, now).getTime()).toBe(shortNoticeStart.getTime());
    });
  });

  describe("idempotent delivery, retries and reschedule adjustment", () => {
    it("preserves the same Idempotency-Key across retries and readjusts reminder after reschedule", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const sentHeaders: Array<Record<string, string>> = [];
      const sentBodies: Array<Record<string, string>> = [];
      let callCount = 0;

      jest.spyOn(global, "fetch").mockImplementation((async (_url, init) => {
        callCount += 1;
        sentHeaders.push(init?.headers as Record<string, string>);
        sentBodies.push(JSON.parse(String(init?.body)));
        return { ok: callCount !== 1, status: callCount === 1 ? 503 : 200 } as Response;
      }) as typeof fetch);

      const worker = createWorker();
      const otherWorker = createWorker();
      const t0 = new Date();

      // Two concurrent workers claim the same job -> only one sends the first attempt (HTTP 503).
      await Promise.all([worker.deliverPending(t0), otherWorker.deliverPending(t0)]);
      expect(callCount).toBe(1);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      expect(confirmationJob.processedAt).toBeNull();
      expect(confirmationJob.attempts).toBe(1);
      expect(confirmationJob.dueAt.getTime()).toBe(t0.getTime() + 60_000);

      // Retry after backoff uses the exact same Idempotency-Key and marks delivered.
      const t1 = new Date(t0.getTime() + 61_000);
      await worker.deliverPending(t1);
      expect(callCount).toBe(2);
      expect(sentHeaders[0]["Idempotency-Key"]).toBe(confirmationJob.id);
      expect(sentHeaders[1]["Idempotency-Key"]).toBe(confirmationJob.id);
      expect(sentHeaders[1].Authorization).toBe("Bearer bridge-secret");
      expect(confirmationJob.deliveryStatus).toBe("delivered");
      expect(confirmationJob.processedAt).toEqual(t1);

      const manageToken = new URL(sentBodies[1].manageUrl).hash.slice(1);
      expect(management.access(manageToken)).toEqual({
        appointmentId: "appt-wa-1",
        businessId: "biz-1",
      });

      // Reschedule from 12:00 to 14:00 -> pending reminder moves to 24h before 14:00.
      await appointments.reschedule(
        { appointmentId: "appt-wa-1", businessId: "biz-1" },
        "appt-wa-1",
        { date: day, startTime: "14:00", endTime: "14:30" },
      );

      const originalReminderAt = appointmentStart(day, "12:00").getTime() - reminderLeadMs;
      const newReminderAt = appointmentStart(day, "14:00").getTime() - reminderLeadMs;

      // At the old reminder time, nothing is sent yet.
      await worker.deliverPending(new Date(originalReminderAt + 60_000));
      expect(callCount).toBe(2);

      // At the new reminder time, reminder is delivered once with the updated startTime.
      await worker.deliverPending(new Date(newReminderAt + 60_000));
      await worker.deliverPending(new Date(newReminderAt + 120_000));
      expect(callCount).toBe(3);
      expect(sentBodies[2]).toMatchObject({
        kind: "reminder",
        to: "5493515551234",
        startTime: "14:00",
      });
      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      expect(sentHeaders[2]["Idempotency-Key"]).toBe(`${reminderJob.id}:${day}T14:00`);
      expect(reminderJob.deliveryStatus).toBe("delivered");
    });

    it("keeps a rescheduled reminder pending when an in-flight delivery resolves 200 OK", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = new Date();
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const sentHeaders: Array<Record<string, string>> = [];
      const sentBodies: Array<Record<string, string>> = [];
      let resolveFirstFetch!: (response: Response) => void;
      let markFirstFetchStarted!: () => void;
      const firstFetchStarted = new Promise<void>((resolve) => {
        markFirstFetchStarted = resolve;
      });
      let callCount = 0;

      jest.spyOn(global, "fetch").mockImplementation(((_url, init) => {
        callCount += 1;
        sentHeaders.push(init?.headers as Record<string, string>);
        sentBodies.push(JSON.parse(String(init?.body)));
        if (callCount === 1) {
          markFirstFetchStarted();
          return new Promise<Response>((resolve) => {
            resolveFirstFetch = resolve;
          });
        }
        return Promise.resolve({ ok: true, status: 200 } as Response);
      }) as typeof fetch);

      const worker = createWorker();
      const originalReminderAt = appointmentStart(day, "12:00").getTime() - reminderLeadMs;
      const newReminderAt = appointmentStart(day, "15:00").getTime() - reminderLeadMs;

      const inFlight = worker.deliverPending(new Date(originalReminderAt + 60_000));
      await firstFetchStarted;

      await appointments.reschedule(
        { appointmentId: "appt-wa-1", businessId: "biz-1" },
        "appt-wa-1",
        { date: day, startTime: "15:00", endTime: "15:30" },
      );

      resolveFirstFetch({ ok: true, status: 200 } as Response);
      await inFlight;

      expect(reminderJob.processedAt).toBeNull();
      expect(reminderJob.leaseUntil).toBeNull();
      expect(reminderJob.deliveryStatus).toBeNull();
      expect(reminderJob.attempts).toBe(0);
      expect(reminderJob.dueAt.getTime()).toBe(newReminderAt);

      await worker.deliverPending(new Date(newReminderAt + 60_000));
      expect(callCount).toBe(2);
      expect(sentBodies[1]).toMatchObject({ kind: "reminder", startTime: "15:00" });
      expect(sentHeaders[0]["Idempotency-Key"]).toBe(`${reminderJob.id}:${day}T12:00`);
      expect(sentHeaders[1]["Idempotency-Key"]).toBe(`${reminderJob.id}:${day}T15:00`);
      expect(sentHeaders[1]["Idempotency-Key"]).not.toBe(sentHeaders[0]["Idempotency-Key"]);
      expect(reminderJob.deliveryStatus).toBe("delivered");
    });

    it.each([0, 5])(
      "does not overwrite rescheduled dueAt or mark failed when an in-flight 503 finishes after reschedule (prior attempts=%i)",
      async (priorAttempts) => {
        await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
        const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
        confirmationJob.processedAt = new Date();
        confirmationJob.deliveryStatus = "delivered";

        const reminderJob = jobs.find((job) => job.kind === "reminder")!;
        reminderJob.attempts = priorAttempts;

        let resolveFirstFetch!: (response: Response) => void;
        let markFirstFetchStarted!: () => void;
        const firstFetchStarted = new Promise<void>((resolve) => {
          markFirstFetchStarted = resolve;
        });

        jest.spyOn(global, "fetch").mockImplementation((() => {
          markFirstFetchStarted();
          return new Promise<Response>((resolve) => {
            resolveFirstFetch = resolve;
          });
        }) as typeof fetch);

        const worker = createWorker();
        const originalReminderAt = appointmentStart(day, "12:00").getTime() - reminderLeadMs;
        const newReminderAt = appointmentStart(day, "15:00").getTime() - reminderLeadMs;

        const inFlight = worker.deliverPending(new Date(originalReminderAt + 60_000));
        await firstFetchStarted;

        await appointments.reschedule(
          { appointmentId: "appt-wa-1", businessId: "biz-1" },
          "appt-wa-1",
          { date: day, startTime: "15:00", endTime: "15:30" },
        );

        resolveFirstFetch({ ok: false, status: 503 } as Response);
        await inFlight;

        expect(reminderJob.processedAt).toBeNull();
        expect(reminderJob.leaseUntil).toBeNull();
        expect(reminderJob.deliveryStatus).toBeNull();
        expect(reminderJob.attempts).toBe(0);
        expect(reminderJob.dueAt.getTime()).toBe(newReminderAt);
      },
    );

    it("postpones a reminder if appointment start moved later than job.dueAt", async () => {
      const dueNow = new Date();
      jobs.push({
        id: "notif-reminder-early",
        appointmentId: appointmentRecord.id,
        kind: "reminder",
        dueAt: dueNow,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch");

      const worker = createWorker();
      await worker.deliverPending(dueNow);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].attempts).toBe(0);
      expect(jobs[0].processedAt).toBeNull();
      expect(jobs[0].dueAt.getTime()).toBe(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs,
      );
    });

    it("skips cancelled appointments and marks failed after reaching maxAttempts", async () => {
      const now = new Date();
      appointmentRecord.status = "cancelled";
      jobs.push({
        id: "notif-cancelled",
        appointmentId: appointmentRecord.id,
        kind: "confirmation",
        dueAt: now,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);

      const worker = createWorker();
      await worker.deliverPending(now);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].deliveryStatus).toBe("skipped");

      // Active appointment at 5 prior attempts -> 6th attempt fails permanently.
      appointmentRecord.status = "confirmed";
      jobs.push({
        id: "notif-exhausted",
        appointmentId: appointmentRecord.id,
        kind: "reminder",
        dueAt: now,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 5,
      });
      // Advance clock past reminderAt so reminder is actually attempted.
      const reminderDueNow = new Date(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000,
      );
      await worker.deliverPending(reminderDueNow);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(jobs[1].deliveryStatus).toBe("failed");
      expect(jobs[1].processedAt).toEqual(reminderDueNow);
    });

    it("refuses insecure non-localhost HTTP bridge configuration without sending requests", async () => {
      const now = new Date();
      jobs.push({
        id: "notif-insecure",
        appointmentId: appointmentRecord.id,
        kind: "confirmation",
        dueAt: now,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch");

      const insecureWorker = createWorker({
        WHATSAPP_DELIVERY_URL: "http://bridge.external.test/send",
      });
      await insecureWorker.deliverPending(now);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].processedAt).toBeNull();
    });
  });
});
