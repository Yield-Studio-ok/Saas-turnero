import { BadRequestException, Logger } from "@nestjs/common";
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
  generation: number;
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

const baseNow = new Date("2026-12-21T10:00:00-03:00");
const day = "2026-12-28";
const nextDay = "2026-12-29";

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
    jest.useFakeTimers();
    jest.setSystemTime(baseNow);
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

    const allowedDays = new Set([bookingDayOfWeek(day), bookingDayOfWeek(nextDay)]);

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
          if (allowedDays.has(where.dayOfWeek)) {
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
                generation: 0,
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
        findFirst: jest.fn().mockImplementation(({ where }) => {
          const job = jobs.find((item) => matchesAvailable(item, where));
          if (!job) return Promise.resolve(null);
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
            if (typeof data.generation === "number") job.generation = data.generation;
            if (data.generation?.increment) job.generation += data.generation.increment;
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
    jest.useRealTimers();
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
      const shortNoticeStart = new Date("2026-12-21T16:00:00-03:00");
      expect(reminderDueAt(shortNoticeStart, baseNow).getTime()).toBe(shortNoticeStart.getTime());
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

      // Two concurrent workers claim the same job -> only one sends the first attempt (HTTP 503).
      await Promise.all([worker.deliverPending(), otherWorker.deliverPending()]);
      expect(callCount).toBe(1);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      expect(confirmationJob.processedAt).toBeNull();
      expect(confirmationJob.attempts).toBe(1);
      expect(confirmationJob.dueAt.getTime()).toBe(baseNow.getTime() + 60_000);

      // Retry after backoff uses the exact same Idempotency-Key and marks delivered.
      const t1 = new Date(baseNow.getTime() + 61_000);
      jest.setSystemTime(t1);
      await worker.deliverPending();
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
      jest.setSystemTime(new Date(originalReminderAt + 60_000));
      await worker.deliverPending();
      expect(callCount).toBe(2);

      // At the new reminder time, reminder is delivered once with the updated startTime.
      jest.setSystemTime(new Date(newReminderAt + 60_000));
      await worker.deliverPending();
      jest.setSystemTime(new Date(newReminderAt + 120_000));
      await worker.deliverPending();
      expect(callCount).toBe(3);
      expect(sentBodies[2]).toMatchObject({
        kind: "reminder",
        to: "5493515551234",
        startTime: "14:00",
      });
      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      expect(sentHeaders[2]["Idempotency-Key"]).toBe(`${reminderJob.id}:g1`);
      expect(reminderJob.deliveryStatus).toBe("delivered");
    });

    it("aborts delivery without calling fetch when same-day earlier reschedule (12:00 -> 11:00) clears the lease between claim and read", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = baseNow;
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const fetchSpy = jest
        .spyOn(global, "fetch")
        .mockResolvedValue({ ok: true, status: 200 } as Response);

      // Moving earlier on the same day (12:00 -> 11:00) makes reminderAt <= claimTime,
      // so the reminderAt > jobNow guard cannot mask a missing leaseUntil check.
      const originalFindFirst = mockPrisma.appointmentNotification.findFirst;
      let injectedReschedule = false;
      mockPrisma.appointmentNotification.findFirst = jest.fn().mockImplementation(async (args) => {
        if (!injectedReschedule) {
          injectedReschedule = true;
          await appointments.reschedule(
            { appointmentId: "appt-wa-1", businessId: "biz-1" },
            "appt-wa-1",
            { date: day, startTime: "11:00", endTime: "11:30" },
          );
        }
        return originalFindFirst(args);
      });

      const worker = createWorker();
      const claimTime = new Date(appointmentStart(day, "12:00").getTime() - reminderLeadMs);

      jest.setSystemTime(claimTime);
      await worker.deliverPending();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(reminderJob.processedAt).toBeNull();
      expect(reminderJob.leaseUntil).toBeNull();
      expect(reminderJob.deliveryStatus).toBeNull();
      expect(reminderJob.attempts).toBe(0);
      expect(reminderJob.generation).toBe(1);
      expect(reminderJob.dueAt.getTime()).toBe(appointmentStart(day, "11:00").getTime());
    });

    it.each([
      { label: "200 OK", priorAttempts: 0, response: { ok: true, status: 200 } },
      { label: "retryable 503", priorAttempts: 0, response: { ok: false, status: 503 } },
      { label: "terminal 503", priorAttempts: 5, response: { ok: false, status: 503 } },
    ])(
      "keeps rescheduled reminder pending when an in-flight delivery resolves $label, then delivers the new slot",
      async ({ priorAttempts, response }) => {
        await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
        const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
        confirmationJob.processedAt = baseNow;
        confirmationJob.deliveryStatus = "delivered";

        const reminderJob = jobs.find((job) => job.kind === "reminder")!;
        reminderJob.attempts = priorAttempts;

        const sentHeaders: Array<Record<string, string>> = [];
        const sentBodies: Array<Record<string, string>> = [];
        let resolveFirstFetch!: (res: Response) => void;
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

        const warnSpy = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
        const worker = createWorker();
        const originalReminderAt = appointmentStart(day, "12:00").getTime() - reminderLeadMs;
        const newReminderAt = appointmentStart(day, "15:00").getTime() - reminderLeadMs;

        jest.setSystemTime(new Date(originalReminderAt + 60_000));
        const inFlight = worker.deliverPending();
        await firstFetchStarted;

        await appointments.reschedule(
          { appointmentId: "appt-wa-1", businessId: "biz-1" },
          "appt-wa-1",
          { date: day, startTime: "15:00", endTime: "15:30" },
        );

        resolveFirstFetch(response as Response);
        await inFlight;

        if (response.ok) {
          expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(reminderJob.id));
        }
        expect(reminderJob.processedAt).toBeNull();
        expect(reminderJob.leaseUntil).toBeNull();
        expect(reminderJob.deliveryStatus).toBeNull();
        expect(reminderJob.attempts).toBe(0);
        expect(reminderJob.generation).toBe(1);
        expect(reminderJob.dueAt.getTime()).toBe(newReminderAt);

        const secondDeliveryTime = new Date(newReminderAt + 60_000);
        jest.setSystemTime(secondDeliveryTime);
        await worker.deliverPending();

        expect(callCount).toBe(2);
        expect(sentBodies[1]).toMatchObject({
          kind: "reminder",
          to: "5493515551234",
          startTime: "15:00",
        });
        expect(sentHeaders[0]["Idempotency-Key"]).toBe(`${reminderJob.id}:g0`);
        expect(sentHeaders[1]["Idempotency-Key"]).toBe(`${reminderJob.id}:g1`);
        expect(sentHeaders[1]["Idempotency-Key"]).not.toBe(sentHeaders[0]["Idempotency-Key"]);
        expect(reminderJob.deliveryStatus).toBe("delivered");
        expect(reminderJob.processedAt).toEqual(secondDeliveryTime);
      },
    );

    it("delivers distinct generation keys (:g0, :g1, :g2) across sequential reschedules A (12:00) -> B (14:00) -> C (16:00)", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = baseNow;
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const sentHeaders: Array<Record<string, string>> = [];
      const sentBodies: Array<Record<string, string>> = [];
      jest.spyOn(global, "fetch").mockImplementation((async (_url, init) => {
        sentHeaders.push(init?.headers as Record<string, string>);
        sentBodies.push(JSON.parse(String(init?.body)));
        return { ok: true, status: 200 } as Response;
      }) as typeof fetch);

      const worker = createWorker();
      const actor = { appointmentId: "appt-wa-1", businessId: "biz-1" };

      jest.setSystemTime(
        new Date(appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000),
      );
      await worker.deliverPending();

      jest.setSystemTime(
        new Date(appointmentStart(day, "12:00").getTime() - reminderLeadMs + 120_000),
      );
      await appointments.reschedule(actor, "appt-wa-1", {
        date: day,
        startTime: "14:00",
        endTime: "14:30",
      });
      jest.setSystemTime(
        new Date(appointmentStart(day, "14:00").getTime() - reminderLeadMs + 60_000),
      );
      await worker.deliverPending();

      jest.setSystemTime(
        new Date(appointmentStart(day, "14:00").getTime() - reminderLeadMs + 120_000),
      );
      await appointments.reschedule(actor, "appt-wa-1", {
        date: day,
        startTime: "16:00",
        endTime: "16:30",
      });
      jest.setSystemTime(
        new Date(appointmentStart(day, "16:00").getTime() - reminderLeadMs + 60_000),
      );
      await worker.deliverPending();

      expect(sentBodies).toHaveLength(3);
      expect(sentBodies.map((body) => body.startTime)).toEqual(["12:00", "14:00", "16:00"]);
      expect(sentHeaders.map((headers) => headers["Idempotency-Key"])).toEqual([
        `${reminderJob.id}:g0`,
        `${reminderJob.id}:g1`,
        `${reminderJob.id}:g2`,
      ]);
      expect(new Set(sentHeaders.map((headers) => headers["Idempotency-Key"])).size).toBe(3);
      expect(reminderJob.deliveryStatus).toBe("delivered");
    });

    it("increments generation across A -> B -> A so returning to the original slot uses :g2 instead of :g0", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = baseNow;
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const sentHeaders: Array<Record<string, string>> = [];
      const sentBodies: Array<Record<string, string>> = [];
      jest.spyOn(global, "fetch").mockImplementation((async (_url, init) => {
        sentHeaders.push(init?.headers as Record<string, string>);
        sentBodies.push(JSON.parse(String(init?.body)));
        return { ok: true, status: 200 } as Response;
      }) as typeof fetch);

      const worker = createWorker();
      const actor = { appointmentId: "appt-wa-1", businessId: "biz-1" };

      await appointments.reschedule(actor, "appt-wa-1", {
        date: day,
        startTime: "14:00",
        endTime: "14:30",
      });
      expect(reminderJob.generation).toBe(1);

      await appointments.reschedule(actor, "appt-wa-1", {
        date: day,
        startTime: "12:00",
        endTime: "12:30",
      });
      expect(reminderJob.generation).toBe(2);

      jest.setSystemTime(
        new Date(appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000),
      );
      await worker.deliverPending();

      expect(sentBodies).toHaveLength(1);
      expect(sentBodies[0]).toMatchObject({ kind: "reminder", startTime: "12:00" });
      expect(sentHeaders[0]["Idempotency-Key"]).toBe(`${reminderJob.id}:g2`);
      expect(sentHeaders[0]["Idempotency-Key"]).not.toBe(`${reminderJob.id}:g0`);
      expect(reminderJob.deliveryStatus).toBe("delivered");
    });

    it("does not reset a delivered reminder or resend when rescheduling to the exact same slot", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = baseNow;
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const fetchSpy = jest
        .spyOn(global, "fetch")
        .mockResolvedValue({ ok: true, status: 200 } as Response);

      const worker = createWorker();
      const deliveredAt = new Date(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000,
      );
      jest.setSystemTime(deliveredAt);
      await worker.deliverPending();

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(reminderJob.deliveryStatus).toBe("delivered");
      expect(reminderJob.generation).toBe(0);

      jest.setSystemTime(new Date(deliveredAt.getTime() + 60_000));
      await appointments.reschedule(
        { appointmentId: "appt-wa-1", businessId: "biz-1" },
        "appt-wa-1",
        { date: day, startTime: "12:00", endTime: "12:30" },
      );

      expect(reminderJob.deliveryStatus).toBe("delivered");
      expect(reminderJob.processedAt).toEqual(deliveredAt);
      expect(reminderJob.generation).toBe(0);

      await worker.deliverPending();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("documents current <24h reschedule behavior after reminder delivery: dueAt moves to start and is skipped at start", async () => {
      await enqueueWhatsAppNotifications(mockPrisma, appointmentRecord);
      const confirmationJob = jobs.find((job) => job.kind === "confirmation")!;
      confirmationJob.processedAt = baseNow;
      confirmationJob.deliveryStatus = "delivered";

      const reminderJob = jobs.find((job) => job.kind === "reminder")!;
      const fetchSpy = jest
        .spyOn(global, "fetch")
        .mockResolvedValue({ ok: true, status: 200 } as Response);

      const worker = createWorker();
      const deliveredAt = new Date(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000,
      );
      jest.setSystemTime(deliveredAt);
      await worker.deliverPending();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(reminderJob.deliveryStatus).toBe("delivered");

      // Reschedule to tomorrow 11:00 (<24h from current clock): reminderDueAt sets dueAt = start.
      const rescheduleAt = new Date(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs + 3_600_000,
      );
      const newSlotStart = appointmentStart(day, "11:00");
      jest.setSystemTime(rescheduleAt);
      await appointments.reschedule(
        { appointmentId: "appt-wa-1", businessId: "biz-1" },
        "appt-wa-1",
        { date: day, startTime: "11:00", endTime: "11:30" },
      );

      expect(reminderJob.generation).toBe(1);
      expect(reminderJob.processedAt).toBeNull();
      expect(reminderJob.deliveryStatus).toBeNull();
      expect(reminderJob.dueAt.getTime()).toBe(newSlotStart.getTime());

      // Before start, deliverPending does not send anything.
      jest.setSystemTime(new Date(rescheduleAt.getTime() + 60_000));
      await worker.deliverPending();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(reminderJob.processedAt).toBeNull();

      // At start, start <= now holds so deliverPending marks it skipped without sending.
      jest.setSystemTime(newSlotStart);
      await worker.deliverPending();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(reminderJob.deliveryStatus).toBe("skipped");
      expect(reminderJob.processedAt).toEqual(newSlotStart);
    });

    it("postpones a reminder if appointment start moved later than job.dueAt", async () => {
      jobs.push({
        id: "notif-reminder-early",
        appointmentId: appointmentRecord.id,
        kind: "reminder",
        dueAt: baseNow,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
        generation: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch");

      const worker = createWorker();
      await worker.deliverPending();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].attempts).toBe(0);
      expect(jobs[0].processedAt).toBeNull();
      expect(jobs[0].dueAt.getTime()).toBe(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs,
      );
    });

    it("skips cancelled appointments and marks failed after reaching maxAttempts", async () => {
      appointmentRecord.status = "cancelled";
      jobs.push({
        id: "notif-cancelled",
        appointmentId: appointmentRecord.id,
        kind: "confirmation",
        dueAt: baseNow,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
        generation: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);

      const worker = createWorker();
      await worker.deliverPending();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].deliveryStatus).toBe("skipped");

      // Active appointment at 5 prior attempts -> 6th attempt fails permanently.
      appointmentRecord.status = "confirmed";
      jobs.push({
        id: "notif-exhausted",
        appointmentId: appointmentRecord.id,
        kind: "reminder",
        dueAt: baseNow,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 5,
        generation: 0,
      });
      // Advance clock past reminderAt so reminder is actually attempted.
      const reminderDueNow = new Date(
        appointmentStart(day, "12:00").getTime() - reminderLeadMs + 60_000,
      );
      jest.setSystemTime(reminderDueNow);
      await worker.deliverPending();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(jobs[1].deliveryStatus).toBe("failed");
      expect(jobs[1].processedAt).toEqual(reminderDueNow);
    });

    it("refuses insecure non-localhost HTTP bridge configuration without sending requests", async () => {
      jobs.push({
        id: "notif-insecure",
        appointmentId: appointmentRecord.id,
        kind: "confirmation",
        dueAt: baseNow,
        leaseUntil: null,
        processedAt: null,
        deliveryStatus: null,
        attempts: 0,
        generation: 0,
      });
      const fetchSpy = jest.spyOn(global, "fetch");

      const insecureWorker = createWorker({
        WHATSAPP_DELIVERY_URL: "http://bridge.external.test/send",
      });
      await insecureWorker.deliverPending();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(jobs[0].processedAt).toBeNull();
    });

    it("re-evaluates appointment start against the current clock per job when an earlier bridge call is slow", async () => {
      const batchStart = new Date(appointmentStart(day, "10:00").getTime() - 5_000);
      jest.setSystemTime(batchStart);

      jobs.push(
        {
          id: "notif-batch-1",
          appointmentId: "appt-wa-1",
          kind: "confirmation",
          dueAt: new Date(batchStart.getTime() - 1),
          leaseUntil: null,
          processedAt: null,
          deliveryStatus: null,
          attempts: 0,
          generation: 0,
        },
        {
          id: "notif-batch-2",
          appointmentId: "appt-wa-2",
          kind: "confirmation",
          dueAt: batchStart,
          leaseUntil: null,
          processedAt: null,
          deliveryStatus: null,
          attempts: 0,
          generation: 0,
        },
      );

      const originalFindFirst = mockPrisma.appointmentNotification.findFirst;
      mockPrisma.appointmentNotification.findFirst = jest.fn().mockImplementation(async (args) => {
        const result = await originalFindFirst(args);
        if (!result) return null;
        if (result.id === "notif-batch-2") {
          return {
            ...result,
            appointment: { ...appointmentRecord, id: "appt-wa-2", startTime: "10:00" },
          };
        }
        return result;
      });

      const fetchSpy = jest.spyOn(global, "fetch").mockImplementation((async () => {
        jest.advanceTimersByTime(6_000);
        return { ok: true, status: 200 } as Response;
      }) as typeof fetch);

      const worker = createWorker();
      await worker.deliverPending();

      const afterFirstCall = new Date(batchStart.getTime() + 6_000);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(jobs[0].deliveryStatus).toBe("delivered");
      expect(jobs[0].processedAt).toEqual(afterFirstCall);
      expect(jobs[1].deliveryStatus).toBe("skipped");
      expect(jobs[1].processedAt).toEqual(afterFirstCall);
    });
  });
});
