import { BadRequestException, ForbiddenException } from "@nestjs/common";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService } from "./appointments.service";
import { ClientRecordsService } from "./client-records.service";

const ownerA: AuthUser = {
  uid: "owner-a",
  email: "owner@salon-a.test",
  role: "owner",
  tenantId: "biz-a",
  name: "Carla Dueña",
};

const employeeA: AuthUser = {
  uid: "user-emp-a",
  email: "sofia@salon-a.test",
  role: "employee",
  tenantId: "biz-a",
  employeeId: "emp-a",
  name: "Sofía Colorista",
};

const ownerB: AuthUser = {
  uid: "owner-b",
  email: "owner@salon-b.test",
  role: "owner",
  tenantId: "biz-b",
  name: "Otro Dueño",
};

const customerUser: AuthUser = {
  uid: "cust-1",
  email: "clienta@mail.test",
  role: "user",
  name: "Lucía",
};

describe("ClientRecordsService", () => {
  let service: ClientRecordsService;
  let mockPrisma: any;
  let mockAppointments: jest.Mocked<Pick<AppointmentsService, "getAppointmentById">>;

  beforeEach(() => {
    mockPrisma = {
      $transaction: jest
        .fn()
        .mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      appointment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "appt-past-1",
            date: "2026-08-10",
            startTime: "10:00",
            employee: { name: "Sofía Colorista" },
            service: { name: "Balayage" },
          },
        ]),
      },
      clientWorkNote: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "note-1",
            text: "Fórmula: 7.1 + 8.0 en raíces con 20 vol, 35 min",
            authorName: "Sofía Colorista",
            createdAt: new Date("2026-08-10T15:00:00Z"),
          },
        ]),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "note-new",
            text: data.text,
            authorName: data.authorName,
            createdAt: new Date("2026-09-01T14:00:00Z"),
          }),
        ),
      },
    };

    mockAppointments = {
      getAppointmentById: jest.fn().mockResolvedValue({
        id: "appt-1",
        businessId: "biz-a",
        customerAccountId: "acct-lucia",
        customerEmail: "Lucia@Mail.test",
        customerName: "Lucía Gómez",
      } as any),
    };

    service = new ClientRecordsService(
      mockPrisma,
      mockAppointments as unknown as AppointmentsService,
    );
  });

  describe("authorization and business isolation", () => {
    it("rejects unauthenticated users and customers before reading appointment data", async () => {
      await expect(service.find(undefined, "appt-1")).rejects.toThrow(ForbiddenException);
      await expect(service.find(customerUser, "appt-1")).rejects.toThrow(ForbiddenException);
      await expect(service.add(customerUser, "appt-1", "Fórmula 6.1")).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockAppointments.getAppointmentById).not.toHaveBeenCalled();
    });

    it("propagates ForbiddenException when staff from another business requests the record", async () => {
      mockAppointments.getAppointmentById.mockRejectedValue(
        new ForbiddenException("You do not have access to this business agenda"),
      );

      await expect(service.find(ownerB, "appt-1")).rejects.toThrow(ForbiddenException);
      await expect(service.add(ownerB, "appt-1", "Nota intrusa")).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.appointment.findMany).not.toHaveBeenCalled();
      expect(mockPrisma.clientWorkNote.create).not.toHaveBeenCalled();
    });
  });

  describe("find (visit history + internal notes)", () => {
    it("queries visits and notes strictly scoped to the appointment businessId for an account identity", async () => {
      const result = await service.find(ownerA, "appt-1");

      expect(mockAppointments.getAppointmentById).toHaveBeenCalledWith(ownerA, "appt-1");
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            customerAccountId: "acct-lucia",
            businessId: "biz-a",
            employee: { businessId: "biz-a" },
            service: { businessId: "biz-a" },
          }),
        }),
      );
      expect(mockPrisma.clientWorkNote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { businessId: "biz-a", identity: "account:acct-lucia" },
        }),
      );
      expect(result.customerName).toBe("Lucía Gómez");
      expect(result.history).toHaveLength(1);
      expect(result.notes).toHaveLength(1);
    });

    it("falls back to normalized email identity when customer has no accountId", async () => {
      mockAppointments.getAppointmentById.mockResolvedValue({
        id: "appt-2",
        businessId: "biz-a",
        customerAccountId: null,
        customerEmail: "  Maria@Ejemplo.COM ",
        customerName: "María",
      } as any);

      await service.find(employeeA, "appt-2");

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            customerAccountId: null,
            customerEmail: { equals: "maria@ejemplo.com", mode: "insensitive" },
            businessId: "biz-a",
          }),
        }),
      );
      expect(mockPrisma.clientWorkNote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { businessId: "biz-a", identity: "email:maria@ejemplo.com" },
        }),
      );
    });

    it("scopes anonymous guest/placeholder emails strictly to the appointment identity", async () => {
      mockAppointments.getAppointmentById.mockResolvedValue({
        id: "appt-guest",
        businessId: "biz-a",
        customerAccountId: null,
        customerEmail: "54911223344@notificaciones.local",
        customerName: "Clienta Walk-in",
      } as any);

      await service.find(ownerA, "appt-guest");

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "appt-guest",
            businessId: "biz-a",
          }),
        }),
      );
      expect(mockPrisma.clientWorkNote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { businessId: "biz-a", identity: "appointment:appt-guest" },
        }),
      );
    });
  });

  describe("add (color formulas and work notes)", () => {
    it("saves trimmed internal work notes scoped to businessId and client identity", async () => {
      const note = await service.add(
        employeeA,
        "appt-1",
        "   Base 6.1 + 1/4 de 7.0 con oxidante 20 vol (35 min)   ",
      );

      expect(mockPrisma.clientWorkNote.create).toHaveBeenCalledWith({
        data: {
          businessId: "biz-a",
          identity: "account:acct-lucia",
          authorId: "user-emp-a",
          authorName: "Sofía Colorista",
          text: "Base 6.1 + 1/4 de 7.0 con oxidante 20 vol (35 min)",
        },
        select: { id: true, text: true, authorName: true, createdAt: true },
      });
      expect(note.text).toBe("Base 6.1 + 1/4 de 7.0 con oxidante 20 vol (35 min)");
    });

    it("rejects blank notes with BadRequestException", async () => {
      await expect(service.add(ownerA, "appt-1", "    ")).rejects.toThrow(BadRequestException);
      expect(mockPrisma.clientWorkNote.create).not.toHaveBeenCalled();
    });
  });
});
