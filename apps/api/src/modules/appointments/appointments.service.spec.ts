import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService } from "./appointments.service";
import { AppointmentsController } from "./appointments.controller";

const owner = { uid: "owner-1", email: "owner@fixture.test", role: "owner", tenantId: "biz-1" };
const employee: AuthUser = {
  uid: "user-juan",
  email: "juan@fixture.test",
  role: "employee",
  tenantId: "biz-1",
  employeeId: "emp-1",
};
const request = { user: owner } as Request;

describe("Appointments", () => {
  let service: AppointmentsService;
  let controller: AppointmentsController;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      appointment: {
        findUnique: jest.fn().mockResolvedValue({
          id: "appointment-123",
          businessId: "biz-1",
          employeeId: "emp-1",
          serviceId: "srv-1",
          date: "2026-09-15",
          startTime: "10:00",
          endTime: "11:00",
          status: "confirmed",
          customerEmail: "cliente@test.com",
          service: { id: "srv-1", price: 1500 },
        }),
        update: jest.fn().mockImplementation(({ where, data }) => ({
          id: where.id,
          ...data,
        })),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }) => ({
          id: "appt-new-1",
          ...data,
        })),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: "emp-1" }]),
      $transaction: jest.fn().mockImplementation(async (callback) => {
        return callback(mockPrisma);
      }),
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: "user-1", email: "cliente@test.com", credits: 0 }),
        update: jest.fn().mockResolvedValue({ id: "user-1", credits: 1500 }),
      },
      service: {
        create: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({
          id: "srv-1",
          name: "Corte de Pelo",
          price: 2500,
          duration: 30,
          businessId: "biz-1",
        }),
      },
      employee: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([{ id: "emp-1", name: "Juan Barbero" }]),
        findUnique: jest.fn().mockResolvedValue({
          id: "emp-1",
          name: "Lucas Barber",
          businessId: "biz-1",
        }),
        findFirst: jest.fn().mockResolvedValue({
          id: "emp-1",
          name: "Lucas Barber",
          businessId: "biz-1",
        }),
      },
      schedule: {
        findMany: jest.fn().mockResolvedValue([{ startTime: "09:00", endTime: "20:00" }]),
      },
      employeeBlock: { findMany: jest.fn().mockResolvedValue([]) },
      employeeService: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      business: {
        findUnique: jest.fn().mockResolvedValue({ id: "biz-1" }),
        findFirst: jest.fn().mockResolvedValue({
          id: "biz-1",
          name: "Barberia Central",
        }),
      },
    };

    service = new AppointmentsService(mockPrisma as any);
    controller = new AppointmentsController(service);
  });

  describe("AppointmentsService.cancelAppointment", () => {
    it("should update appointment status to cancelled", async () => {
      const result = await service.cancelAppointment(owner, "appointment-123");

      expect(mockPrisma.appointment.findUnique).toHaveBeenLastCalledWith({
        where: {
          id: "appointment-123",
          businessId: "biz-1",
          employee: { businessId: "biz-1" },
          service: { businessId: "biz-1" },
          employeeId: undefined,
        },
        include: { service: true },
      });
      expect(mockPrisma.appointment.update).toHaveBeenCalledWith({
        where: { id: "appointment-123" },
        data: {
          status: "cancelled",
          cancellationReason: undefined,
        },
      });
      expect(result.status).toBe("cancelled");
      expect(result.id).toBe("appointment-123");
    });

    it("should store cancellationReason if provided", async () => {
      const result = await service.cancelAppointment(
        owner,
        "appointment-123",
        "Cliente reprogramo",
      );

      expect(mockPrisma.appointment.update).toHaveBeenCalledWith({
        where: { id: "appointment-123" },
        data: {
          status: "cancelled",
          cancellationReason: "Cliente reprogramo",
        },
      });
      expect(result.cancellationReason).toBe("Cliente reprogramo");
    });

    it("should throw NotFoundException when appointment does not exist", async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(null);

      await expect(service.cancelAppointment(owner, "non-existent-id")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should not cancel appointments for another business", async () => {
      mockPrisma.business.findFirst.mockResolvedValue(null);

      await expect(service.cancelAppointment(owner, "appointment-123")).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.appointment.update).not.toHaveBeenCalled();
    });
  });

  describe("AppointmentsController routes", () => {
    it("cancelAppointment PATCH should delegate to service", async () => {
      const result = await controller.cancelAppointment(request, "appointment-123", {
        reason: "test",
      });
      expect(result.status).toBe("cancelled");
    });

    it("cancelAppointmentPost POST should delegate to service", async () => {
      const result = await controller.cancelAppointmentPost(request, "appointment-123");
      expect(result.status).toBe("cancelled");
    });

    it("cancelAppointmentDelete DELETE should delegate to service", async () => {
      const result = await controller.cancelAppointmentDelete(request, "appointment-123");
      expect(result.status).toBe("cancelled");
    });

    it("updateOrCancel PATCH should delegate to service", async () => {
      const result = await controller.updateOrCancel(request, "appointment-123");
      expect(result.status).toBe("cancelled");
    });
  });

  describe("AppointmentsService.createAppointment (Ticket 22)", () => {
    it("should create an appointment with clean DTO and extended valid fields", async () => {
      const dto = {
        businessId: "biz-1",
        serviceId: "srv-1",
        employeeId: "emp-1",
        date: "2026-10-10",
        startTime: "10:00",
        endTime: "10:30",
        customerName: "Juan Perez",
        customerEmail: "juan@example.com",
        customerPhone: "+5491122334455",
        notes: "Corte clasico",
        status: "confirmed",
        duration: 30,
        price: 2500,
      };

      const result = await service.createAppointment(dto);

      expect(mockPrisma.service.findUnique).toHaveBeenCalledWith({
        where: { id: "srv-1", businessId: "biz-1", deletedAt: null },
        select: { duration: true, price: true },
      });
      expect(mockPrisma.appointment.create).toHaveBeenCalledWith({
        data: {
          date: "2026-10-10",
          startTime: "10:00",
          endTime: "10:30",
          status: "confirmed",
          customerName: "Juan Perez",
          customerEmail: "juan@example.com",
          customerPhone: "+5491122334455",
          notes: "Corte clasico",
          agreedPrice: 2500,
          businessId: "biz-1",
          employeeId: "emp-1",
          serviceId: "srv-1",
        },
        include: {
          employee: true,
          service: true,
        },
      });
      expect(result.id).toBe("appt-new-1");
      expect(result.status).toBe("confirmed");
      expect(result.notes).toBe("Corte clasico");
    });

    it.each(["business", "service", "employee"])(
      "rejects a missing or out-of-scope %s before writing any records",
      async (model) => {
        if (model === "employee") {
          mockPrisma.$queryRaw.mockResolvedValue([]);
        } else {
          mockPrisma[model].findUnique.mockResolvedValue(null);
        }
        await expect(
          service.createAppointment({
            businessId: "biz-1",
            serviceId: "srv-1",
            serviceName: "Supuesto servicio local",
            employeeId: "emp-1",
            employeeName: "Supuesto profesional local",
            date: "2026-10-10",
            startTime: "11:00",
            endTime: "11:30",
            customerName: "Maria Garcia",
            customerEmail: "maria@example.com",
          }),
        ).rejects.toThrow(NotFoundException);
        expect(mockPrisma.appointment.create).not.toHaveBeenCalled();
        expect(mockPrisma.service.create).not.toHaveBeenCalled();
        expect(mockPrisma.employee.create).not.toHaveBeenCalled();
      },
    );
  });

  describe("Shared availability", () => {
    const dto = {
      businessId: "biz-1",
      employeeId: "emp-1",
      serviceId: "srv-1",
      date: "2026-10-12",
      startTime: "09:00",
      endTime: "10:00",
      customerName: "Ana",
      customerEmail: "ana@fixture.test",
    };

    beforeEach(() => {
      mockPrisma.service.findUnique.mockResolvedValue({ duration: 60 });
      mockPrisma.schedule.findMany.mockResolvedValue([{ startTime: "09:00", endTime: "12:00" }]);
    });

    it("applies the same blocks and service duration to slot lookup and both write routes", async () => {
      mockPrisma.employeeBlock.findMany.mockResolvedValue([
        { startTime: "09:30", endTime: "11:00" },
      ]);

      await expect(
        service.getAvailableSlots(dto.date, dto.employeeId, dto.serviceId),
      ).resolves.toEqual([{ startTime: "11:00", endTime: "12:00" }]);
      await expect(service.createAppointment(dto)).rejects.toThrow(ConflictException);
      await expect(service.createStaffAppointment(owner, dto)).rejects.toThrow(ConflictException);
      await expect(service.createAppointment({ ...dto, endTime: "09:30" })).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrisma.appointment.create).not.toHaveBeenCalled();
    });

    it("offers the owner's extension and applies salon closing to both write routes", async () => {
      mockPrisma.business.findUnique.mockResolvedValue({
        id: "biz-1",
        openingTime: "10:00",
        closingTime: "23:00",
      });
      mockPrisma.service.findUnique.mockResolvedValue({ duration: 30 });
      mockPrisma.schedule.findMany.mockResolvedValue([{ startTime: "14:00", endTime: "22:00" }]);
      const extended = { ...dto, startTime: "21:30", endTime: "22:00" };
      const slots = await service.getAvailableSlots(
        extended.date,
        extended.employeeId,
        extended.serviceId,
      );
      expect(slots).toContainEqual({ startTime: "21:30", endTime: "22:00" });
      await expect(service.createAppointment(extended)).resolves.toMatchObject({
        startTime: "21:30",
      });
      await expect(service.createStaffAppointment(owner, extended)).resolves.toMatchObject({
        startTime: "21:30",
      });

      mockPrisma.schedule.findMany.mockResolvedValue([{ startTime: "14:00", endTime: "24:00" }]);
      const afterClose = { ...dto, startTime: "22:45", endTime: "23:15" };
      await expect(service.createAppointment(afterClose)).rejects.toThrow(ConflictException);
      await expect(service.createStaffAppointment(owner, afterClose)).rejects.toThrow(
        ConflictException,
      );
    });

    it("loads Monday's working hours after acquiring the employee row lock before booking", async () => {
      await expect(service.createStaffAppointment(owner, dto)).resolves.toMatchObject({
        startTime: dto.startTime,
      });
      expect(mockPrisma.schedule.findMany).toHaveBeenCalledWith({
        where: { businessId: "biz-1", employeeId: "emp-1", dayOfWeek: 1 },
        select: { startTime: true, endTime: true },
      });
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.schedule.findMany.mock.invocationCallOrder[0],
      );
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.appointment.create.mock.invocationCallOrder[0],
      );
    });
  });

  describe("Agenda scope", () => {
    const date = "2026-10-10";

    it("always includes the employee and both business relationships in the query", async () => {
      await service.getAppointmentsByBusiness(employee, "biz-1", date);

      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith({
        where: {
          date,
          businessId: "biz-1",
          employeeId: "emp-1",
          employee: { businessId: "biz-1" },
          service: { businessId: "biz-1" },
        },
        include: { employee: true, service: true },
        orderBy: [{ date: "asc" }, { startTime: "asc" }],
      });
    });

    it("forbids choosing a different business or employee in the query", async () => {
      await expect(service.getAppointmentsByBusiness(employee, "biz-spa", date)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.getAppointmentsByBusiness(employee, "biz-1", date, "emp-colleague"),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.appointment.findMany).not.toHaveBeenCalled();
    });
  });

  describe("Payment method at completion (TURN-148)", () => {
    it("records the actual payment method at close even when it differs from the expected one", async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: "appt-past-1",
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-1",
        date: "2026-01-15",
        startTime: "10:00",
        endTime: "11:00",
        status: "confirmed",
        expectedPaymentMethod: "transfer",
        customerAccountId: null,
        service: { id: "srv-1", price: 2500 },
      });

      const completed = await service.completeAppointment(owner, "appt-past-1", {
        status: "completed",
        paidAmount: 2500,
        tip: 200,
        actualPaymentMethod: "cash",
      });

      expect(completed).toMatchObject({
        status: "completed",
        paidAmount: 2500,
        tip: 200,
        actualPaymentMethod: "cash",
      });
    });

    it("rejects completing an appointment before the visit has ended", async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: "appt-future-1",
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-1",
        date: "2099-05-01",
        startTime: "15:00",
        endTime: "16:00",
        status: "confirmed",
        expectedPaymentMethod: "card",
        customerAccountId: null,
        service: { id: "srv-1", price: 2500 },
      });

      await expect(
        service.completeAppointment(owner, "appt-future-1", {
          status: "completed",
          paidAmount: 2500,
          actualPaymentMethod: "card",
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe("EmployeeService assignments (TURN-140)", () => {
    const baseDto = {
      businessId: "biz-1",
      employeeId: "emp-1",
      serviceId: "srv-color",
      date: "2026-10-12",
      startTime: "09:00",
      endTime: "10:00",
      customerName: "Lucía",
      customerEmail: "lucia@fixture.test",
    };

    beforeEach(() => {
      mockPrisma.service.findUnique.mockResolvedValue({ duration: 60, price: 15000 });
      mockPrisma.schedule.findMany.mockResolvedValue([{ startTime: "09:00", endTime: "12:00" }]);
    });

    it("keeps backwards compatibility when a service has no active EmployeeService assignments", async () => {
      mockPrisma.employeeService.findMany.mockResolvedValue([]);

      const slots = await service.getAvailableSlots(baseDto.date, "emp-any", "srv-color");
      expect(slots).toEqual([
        { startTime: "09:00", endTime: "10:00" },
        { startTime: "10:00", endTime: "11:00" },
        { startTime: "11:00", endTime: "12:00" },
      ]);

      const created = await service.createAppointment(baseDto);
      expect(created.effectiveDuration).toBe(60);
      expect(created.effectivePrice).toBe(15000);
    });

    it("applies customDuration and customPrice for enabled professionals in slots and booking", async () => {
      mockPrisma.employeeService.findMany.mockResolvedValue([
        { employeeId: "emp-1", customDuration: 90, customPrice: 25000 },
      ]);

      const slots = await service.getAvailableSlots(baseDto.date, "emp-1", "srv-color");
      expect(slots).toEqual([
        { startTime: "09:00", endTime: "10:30" },
        { startTime: "10:30", endTime: "12:00" },
      ]);

      await expect(service.createAppointment(baseDto)).rejects.toThrow(BadRequestException);

      const created = await service.createAppointment({ ...baseDto, endTime: "10:30" });
      expect(created.effectiveDuration).toBe(90);
      expect(created.effectivePrice).toBe(25000);
    });

    it("falls back to base duration/price when an assignment leaves overrides null", async () => {
      mockPrisma.employeeService.findMany.mockResolvedValue([
        { employeeId: "emp-1", customDuration: null, customPrice: 22000 },
      ]);

      const created = await service.createAppointment(baseDto);
      expect(created.effectiveDuration).toBe(60);
      expect(created.effectivePrice).toBe(22000);
    });

    it("filters out and rejects unenabled professionals once a service has active assignments", async () => {
      mockPrisma.employeeService.findMany.mockResolvedValue([
        { employeeId: "emp-colorista", customDuration: 90, customPrice: 25000 },
      ]);

      await expect(service.getAvailableSlots(baseDto.date, "emp-1", "srv-color")).resolves.toEqual(
        [],
      );
      await expect(service.createAppointment(baseDto)).rejects.toThrow(BadRequestException);
      await expect(service.createStaffAppointment(owner, baseDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrisma.appointment.create).not.toHaveBeenCalled();
    });

    it("uses customDuration when rescheduling an existing appointment", async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: "appt-1",
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-color",
        date: "2026-10-12",
        startTime: "09:00",
        endTime: "10:30",
        status: "confirmed",
        service: { id: "srv-color", duration: 60, price: 15000 },
      });
      mockPrisma.appointmentNotification = {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      };
      mockPrisma.employeeService.findMany.mockResolvedValue([
        { employeeId: "emp-1", customDuration: 90, customPrice: 25000 },
      ]);

      await expect(
        service.reschedule(owner, "appt-1", {
          date: "2026-10-12",
          startTime: "10:00",
          endTime: "11:00",
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.reschedule(owner, "appt-1", {
          date: "2026-10-12",
          startTime: "10:30",
          endTime: "12:00",
        }),
      ).resolves.toMatchObject({ startTime: "10:30", endTime: "12:00" });
    });
  });

  describe("Cross-ticket integration: TURN-139 x TURN-140 (agreed price & reschedule duration)", () => {
    it("freezes agreedPrice and booked duration across agenda, reschedule, public link slots, and cancellation after EmployeeService changes", async () => {
      const futureDate = "2099-05-04";
      const baseService = { id: "srv-color", name: "Coloración", duration: 45, price: 12000 };
      let currentOverride = {
        employeeId: "emp-1",
        serviceId: "srv-color",
        isActive: true,
        customDuration: 60,
        customPrice: 15000,
      };
      let storedAppointment: any = null;

      mockPrisma.service.findUnique.mockResolvedValue(baseService);
      mockPrisma.schedule.findMany.mockResolvedValue([{ startTime: "09:00", endTime: "12:00" }]);
      mockPrisma.employeeService.findMany.mockImplementation(() =>
        Promise.resolve([currentOverride]),
      );
      mockPrisma.employeeService.findUnique.mockImplementation(() =>
        Promise.resolve(currentOverride),
      );
      mockPrisma.appointmentNotification = {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      };
      mockPrisma.appointment.create.mockImplementation(({ data }: { data: any }) => {
        storedAppointment = {
          id: "appt-cross-1",
          ...data,
          service: baseService,
          employee: { id: "emp-1", name: "Juan Barbero" },
          business: { id: "biz-1", name: "Barberia Central" },
        };
        return Promise.resolve({ ...storedAppointment });
      });
      mockPrisma.appointment.findMany.mockImplementation(({ where }: { where: any }) => {
        if (!storedAppointment) return Promise.resolve([]);
        if (where.id?.not === storedAppointment.id) return Promise.resolve([]);
        return Promise.resolve([{ ...storedAppointment }]);
      });
      mockPrisma.appointment.findUnique.mockImplementation(({ where }: { where: any }) => {
        if (!storedAppointment || where.id !== storedAppointment.id) return Promise.resolve(null);
        return Promise.resolve({ ...storedAppointment });
      });
      mockPrisma.appointment.update.mockImplementation(({ data }: { data: any }) => {
        storedAppointment = { ...storedAppointment, ...data };
        return Promise.resolve({ ...storedAppointment });
      });

      // 1) Reservar servicio con tarifa/duración personalizada (60 min / $15.000) -> persiste agreedPrice: 15000
      const created = await service.createAppointment({
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-color",
        date: futureDate,
        startTime: "09:00",
        endTime: "10:00",
        customerName: "Lucía",
        customerEmail: "cliente@test.com",
      });
      expect(created.agreedPrice).toBe(15000);
      expect(created.effectivePrice).toBe(15000);
      expect(created.effectiveDuration).toBe(60);
      expect(mockPrisma.appointment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ agreedPrice: 15000 }),
        }),
      );

      // 2) Cambiar el EmployeeService del profesional a 90 min / $25.000
      currentOverride = {
        ...currentOverride,
        customDuration: 90,
        customPrice: 25000,
      };

      // 3) Consultar agenda -> el turno existente conserva effectivePrice: 15000 y effectiveDuration: 60
      const agenda = await service.getAppointmentsByBusiness(owner, "biz-1", futureDate);
      expect(agenda).toHaveLength(1);
      expect(agenda[0]).toMatchObject({
        id: "appt-cross-1",
        effectivePrice: 15000,
        effectiveDuration: 60,
      });

      // 4) getManagedAppointmentSlots ofrece slots de 60 min; 90 min da 400 y 60 min reprograma tanto desde recepción como por enlace público
      const publicLinkAccess = { appointmentId: created.id, businessId: "biz-1" };
      const managedSlots = await service.getManagedAppointmentSlots(publicLinkAccess, futureDate);
      expect(managedSlots).toEqual([
        { startTime: "09:00", endTime: "10:00" },
        { startTime: "10:00", endTime: "11:00" },
        { startTime: "11:00", endTime: "12:00" },
      ]);

      await expect(
        service.reschedule(owner, created.id, {
          date: futureDate,
          startTime: "10:00",
          endTime: "11:30",
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.reschedule(owner, created.id, {
          date: futureDate,
          startTime: "10:00",
          endTime: "11:00",
        }),
      ).resolves.toMatchObject({
        date: futureDate,
        startTime: "10:00",
        endTime: "11:00",
      });

      await expect(
        service.reschedule(publicLinkAccess, created.id, {
          date: futureDate,
          startTime: "10:00",
          endTime: "11:30",
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.reschedule(publicLinkAccess, created.id, {
          date: futureDate,
          startTime: "11:00",
          endTime: "12:00",
        }),
      ).resolves.toMatchObject({
        date: futureDate,
        startTime: "11:00",
        endTime: "12:00",
        agreedPrice: 15000,
      });

      // 5) Cancelar el turno -> acredita $15.000 (precio pactado), NO $25.000
      await service.cancelAppointment(owner, created.id);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: "user-1" },
        data: { credits: { increment: 15000 } },
      });
    });
  });
});
