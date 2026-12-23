import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import type { AuthUser } from "../auth/auth.types";
import { bookingDayOfWeek } from "../../utils/availability.engine";
import { AppointmentManagementController } from "./appointment-management.controller";
import { AppointmentManagementService } from "./appointment-management.service";
import { AppointmentsService } from "./appointments.service";

type StoredAppointment = {
  id: string;
  businessId: string;
  employeeId: string;
  serviceId: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  cancellationReason: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  customerAccountId: string | null;
  redeemedPoints: number;
  business: { name: string };
  employee: { name: string };
  service: { id: string; name: string; duration: number; price: number };
};

const futureDate = (daysAhead = 7) =>
  new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);

const owner: AuthUser = {
  uid: "owner-1",
  email: "duena@salon.test",
  role: "owner",
  tenantId: "biz-1",
};

describe("AppointmentManagementService & Controller (unit)", () => {
  let day: string;
  let store: Map<string, StoredAppointment>;
  let customerCredits: number;
  let mockPrisma: any;
  let appointments: AppointmentsService;
  let managementService: AppointmentManagementService;
  let controller: AppointmentManagementController;

  beforeEach(() => {
    day = futureDate(7);
    customerCredits = 0;
    store = new Map<string, StoredAppointment>([
      [
        "appt-target",
        {
          id: "appt-target",
          businessId: "biz-1",
          employeeId: "emp-1",
          serviceId: "srv-1",
          date: day,
          startTime: "09:30",
          endTime: "10:00",
          status: "confirmed",
          cancellationReason: null,
          customerName: "Inés Muñoz",
          customerEmail: "ines@cliente.test",
          customerPhone: "+54 9 351 555 1234",
          customerAccountId: null,
          redeemedPoints: 0,
          business: { name: "Salón Ejemplo" },
          employee: { name: "Ana" },
          service: { id: "srv-1", name: "Corte", duration: 30, price: 100 },
        },
      ],
      [
        "appt-busy",
        {
          id: "appt-busy",
          businessId: "biz-1",
          employeeId: "emp-1",
          serviceId: "srv-1",
          date: day,
          startTime: "10:00",
          endTime: "10:30",
          status: "confirmed",
          cancellationReason: null,
          customerName: "Sofía Paz",
          customerEmail: "sofia@cliente.test",
          customerPhone: "+54 9 351 555 9999",
          customerAccountId: null,
          redeemedPoints: 0,
          business: { name: "Salón Ejemplo" },
          employee: { name: "Ana" },
          service: { id: "srv-1", name: "Corte", duration: 30, price: 100 },
        },
      ],
      [
        "appt-other-biz",
        {
          id: "appt-other-biz",
          businessId: "biz-2",
          employeeId: "emp-2",
          serviceId: "srv-2",
          date: day,
          startTime: "09:30",
          endTime: "10:00",
          status: "confirmed",
          cancellationReason: null,
          customerName: "Otro Cliente",
          customerEmail: "otro@cliente.test",
          customerPhone: "+54 9 351 555 0000",
          customerAccountId: null,
          redeemedPoints: 0,
          business: { name: "Otro Salón" },
          employee: { name: "Luis" },
          service: { id: "srv-2", name: "Color", duration: 60, price: 250 },
        },
      ],
    ]);

    mockPrisma = {
      business: {
        findFirst: jest.fn().mockImplementation(({ where }) => {
          if (where.id === "biz-1" && (!where.OR || where.OR[0]?.ownerId === owner.uid)) {
            return Promise.resolve({ id: "biz-1" });
          }
          return Promise.resolve(null);
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: "biz-1",
          openingTime: "08:00",
          closingTime: "23:00",
        }),
      },
      service: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.id === "srv-1" && where.businessId === "biz-1") {
            return Promise.resolve({ id: "srv-1", duration: 30, price: 100 });
          }
          return Promise.resolve(null);
        }),
      },
      schedule: {
        findMany: jest.fn().mockImplementation(({ where }) => {
          if (
            where.businessId === "biz-1" &&
            where.employeeId === "emp-1" &&
            where.dayOfWeek === bookingDayOfWeek(day)
          ) {
            return Promise.resolve([{ startTime: "09:00", endTime: "12:00" }]);
          }
          return Promise.resolve([]);
        }),
      },
      employeeBlock: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      employeeService: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      appointment: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          const record = store.get(where.id);
          if (!record) return Promise.resolve(null);
          if (where.businessId && record.businessId !== where.businessId) {
            return Promise.resolve(null);
          }
          if (where.employeeId && record.employeeId !== where.employeeId) {
            return Promise.resolve(null);
          }
          return Promise.resolve({ ...record });
        }),
        findMany: jest.fn().mockImplementation(({ where }) => {
          const excludedId = where.id?.not;
          const activeOnly = Boolean(where.status?.notIn);
          const matches = [...store.values()]
            .filter((item) => item.businessId === where.businessId)
            .filter((item) => !where.employeeId || item.employeeId === where.employeeId)
            .filter((item) => !where.date || item.date === where.date)
            .filter((item) => !excludedId || item.id !== excludedId)
            .filter((item) => !activeOnly || item.status !== "cancelled")
            .map((item) => ({ startTime: item.startTime, endTime: item.endTime }));
          return Promise.resolve(matches);
        }),
        update: jest.fn().mockImplementation(({ where, data }) => {
          const current = store.get(where.id)!;
          const updated = { ...current, ...data };
          store.set(where.id, updated);
          return Promise.resolve({ ...updated });
        }),
      },
      appointmentNotification: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findUnique: jest.fn().mockImplementation(({ where }) => {
          if (where.email === "ines@cliente.test") {
            return Promise.resolve({
              id: "user-ines",
              email: "ines@cliente.test",
              credits: customerCredits,
            });
          }
          return Promise.resolve(null);
        }),
        update: jest.fn().mockImplementation(({ data }) => {
          customerCredits += data.credits.increment;
          return Promise.resolve({ id: "user-ines", credits: customerCredits });
        }),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: "emp-1" }]),
      $transaction: jest.fn().mockImplementation(async (callback) => callback(mockPrisma)),
    };

    appointments = new AppointmentsService(mockPrisma);
    const config = new ConfigService({ JWT_SECRET: "unit-test-secret" });
    managementService = new AppointmentManagementService(config, appointments);
    controller = new AppointmentManagementController(managementService, appointments);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("signed token authorization and expiry", () => {
    it("prepares a WhatsApp draft with a scoped token and rejects unauthorized or invalid phones", async () => {
      await expect(
        managementService.prepareWhatsApp({ ...owner, uid: "other-owner" }, "appt-target"),
      ).rejects.toThrow(ForbiddenException);

      const draft = await managementService.prepareWhatsApp(owner, "appt-target");
      expect(draft.phone).toBe("5493515551234");
      expect(draft.message).toContain("Inés Muñoz");
      expect(draft.message).toContain("Salón Ejemplo");
      expect(draft.message).toContain("Corte");
      expect(draft.message).toContain("09:30");
      expect(managementService.access(draft.token)).toEqual({
        appointmentId: "appt-target",
        businessId: "biz-1",
      });

      store.get("appt-target")!.customerPhone = "3515551234";
      await expect(managementService.prepareWhatsApp(owner, "appt-target")).rejects.toThrow(
        BadRequestException,
      );
    });

    it("rejects tampered tokens, wrong-secret tokens, and tokens expired after 30 days", () => {
      const token = managementService.sign({ appointmentId: "appt-target", businessId: "biz-1" });
      const tampered = `${token.slice(0, -4)}aaaa`;
      const wrongSecretToken = new JwtService({
        secret: "different-secret",
        signOptions: { audience: "appointment-management", expiresIn: 3600 },
      }).sign({ appointmentId: "appt-target", businessId: "biz-1" });

      expect(() => managementService.access(tampered)).toThrow(ForbiddenException);
      expect(() => managementService.access(wrongSecretToken)).toThrow(ForbiddenException);

      const expiredNow = Date.now() + 31 * 86_400_000;
      jest.spyOn(Date, "now").mockReturnValue(expiredNow);
      expect(() => managementService.access(token)).toThrow(
        "El enlace es inválido o venció. Pedile uno nuevo al local.",
      );
    });

    it("restricts operations strictly to the signed appointment and business", async () => {
      const token = managementService.sign({ appointmentId: "appt-target", businessId: "biz-1" });
      const details = await controller.details({ token });
      expect(details).toMatchObject({
        date: day,
        startTime: "09:30",
        status: "confirmed",
        canManage: true,
        business: { name: "Salón Ejemplo" },
      });

      const access = managementService.access(token);
      await expect(
        appointments.cancelAppointment(access, "appt-busy", "Intento cruzado"),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        appointments.reschedule(access, "appt-busy", {
          date: day,
          startTime: "10:30",
          endTime: "11:00",
        }),
      ).rejects.toThrow(ForbiddenException);

      const wrongBusinessToken = managementService.sign({
        appointmentId: "appt-target",
        businessId: "biz-2",
      });
      await expect(controller.details({ token: wrongBusinessToken })).rejects.toMatchObject({
        status: 404,
      });
      expect(store.get("appt-busy")?.status).toBe("confirmed");
      expect(store.get("appt-other-biz")?.status).toBe("confirmed");
    });
  });

  describe("reschedule integrity", () => {
    it("preserves the original slot when reschedule fails due to a conflict", async () => {
      const token = managementService.sign({ appointmentId: "appt-target", businessId: "biz-1" });

      await expect(
        controller.reschedule({
          token,
          date: day,
          startTime: "10:00",
          endTime: "10:30",
        }),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.appointment.update).not.toHaveBeenCalled();
      expect(mockPrisma.appointmentNotification.updateMany).not.toHaveBeenCalled();
      expect(store.get("appt-target")).toMatchObject({
        date: day,
        startTime: "09:30",
        endTime: "10:00",
        status: "confirmed",
      });
      expect(await controller.details({ token })).toMatchObject({
        startTime: "09:30",
        endTime: "10:00",
      });
    });

    it("moves the appointment to a free slot and readjusts the pending reminder 24h before", async () => {
      const token = managementService.sign({ appointmentId: "appt-target", businessId: "biz-1" });

      const available = await controller.slots({ token, date: day });
      expect(available.some((slot) => slot.startTime === "10:00")).toBe(false);
      expect(available.some((slot) => slot.startTime === "10:30")).toBe(true);

      const updated = await controller.reschedule({
        token,
        date: day,
        startTime: "10:30",
        endTime: "11:00",
      });

      expect(updated).toMatchObject({ date: day, startTime: "10:30", endTime: "11:00" });
      const expectedReminderAt = new Date(
        new Date(`${day}T10:30:00-03:00`).getTime() - 24 * 60 * 60 * 1000,
      );
      expect(mockPrisma.appointmentNotification.updateMany).toHaveBeenCalledWith({
        where: { appointmentId: "appt-target", kind: "reminder" },
        data: {
          dueAt: expectedReminderAt,
          leaseUntil: null,
          processedAt: null,
          deliveryStatus: null,
          attempts: 0,
          generation: { increment: 1 },
        },
      });
    });
  });

  describe("idempotent cancellation via signed link", () => {
    it("cancels once, releases the slot, and ignores duplicate retries without duplicating credits", async () => {
      const token = managementService.sign({ appointmentId: "appt-target", businessId: "biz-1" });

      const first = await controller.cancel({ token });
      const second = await controller.cancel({ token });

      expect(first).toMatchObject({ status: "cancelled", canManage: false });
      expect(second).toMatchObject({ status: "cancelled", canManage: false });
      expect(mockPrisma.appointment.update).toHaveBeenCalledTimes(1);
      expect(mockPrisma.appointment.update).toHaveBeenCalledWith({
        where: { id: "appt-target" },
        data: { status: "cancelled", cancellationReason: "Cancelado por el cliente" },
      });
      expect(mockPrisma.user.update).toHaveBeenCalledTimes(1);
      expect(customerCredits).toBe(100);
      expect(store.get("appt-busy")?.status).toBe("confirmed");
      expect(store.get("appt-other-biz")?.status).toBe("confirmed");
      await expect(managementService.prepareWhatsApp(owner, "appt-target")).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
