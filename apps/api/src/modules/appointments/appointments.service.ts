import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateAppointmentDto } from "./dto/create-appointment.dto";
import { calculateAvailableSlots, TimeSlot } from "../../utils/availability.engine";
import type { AuthUser } from "../auth/auth.types";

const CANCELLED_STATUSES = ["Cancelado", "cancelado", "cancelled", "CANCELLED"];

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private getBookingBusinessId(dto: CreateAppointmentDto) {
    const businessId = dto.businessId || dto.localId;
    if (!businessId || (dto.localId && dto.localId !== businessId)) {
      throw new BadRequestException("Provide one business ID");
    }
    return businessId;
  }

  private async getStaffScope(user: AuthUser | undefined, businessId?: string) {
    if (!user) throw new UnauthorizedException();
    if (typeof businessId !== "string" || !businessId) {
      throw new BadRequestException("businessId is required");
    }

    if (user.role === "employee" && user.tenantId === businessId && user.email) {
      const employees = await this.prisma.employee.findMany({
        where: {
          id: user.employeeId,
          businessId,
          email: { equals: user.email, mode: "insensitive" },
        },
        select: { id: true, name: true },
        take: 2,
      });
      if (employees.length === 1) {
        return { businessId, employee: employees[0] };
      }
    }

    if (user.role === "owner" || user.role === "superadmin") {
      const business = await this.prisma.business.findFirst({
        where: {
          id: businessId,
          ...(user.role === "owner" && {
            OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }],
          }),
        },
        select: { id: true },
      });
      if (business) return { businessId, employee: undefined };
    }

    throw new ForbiddenException("You do not have access to this business agenda");
  }

  private businessAppointments(businessId: string) {
    return { businessId, employee: { businessId }, service: { businessId } };
  }

  async getStaff(user: AuthUser | undefined, businessId: string) {
    const scope = await this.getStaffScope(user, businessId);
    if (scope.employee) return [scope.employee];

    return this.prisma.employee.findMany({
      where: { businessId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  async createStaffAppointment(user: AuthUser | undefined, dto: CreateAppointmentDto) {
    const scope = await this.getStaffScope(user, this.getBookingBusinessId(dto));
    if (scope.employee && dto.employeeId !== scope.employee.id) {
      throw new ForbiddenException("Employees can only book in their own agenda");
    }

    return this.createAppointment(dto);
  }

  async createAppointment(dto: CreateAppointmentDto) {
    const businessId = this.getBookingBusinessId(dto);
    const { employeeId, serviceId, date, startTime, endTime } = dto;
    if (!employeeId || !serviceId) {
      throw new BadRequestException("employeeId and serviceId are required");
    }

    const [reqStartH, reqStartM] = startTime.split(":").map(Number);
    const [reqEndH, reqEndM] = endTime.split(":").map(Number);
    const reqStartMin = reqStartH * 60 + reqStartM;
    const reqEndMin = reqEndH * 60 + reqEndM;

    return this.prisma.$transaction(async (tx) => {
      const [business, service, employee] = await Promise.all([
        tx.business.findUnique({ where: { id: businessId }, select: { id: true } }),
        tx.service.findUnique({
          where: { id: serviceId, businessId, deletedAt: null },
          select: { id: true },
        }),
        tx.employee.findUnique({
          where: { id: employeeId, businessId },
          select: { id: true },
        }),
      ]);
      if (!business) throw new NotFoundException("Business not found");
      if (!service) throw new NotFoundException("Service not found in this business");
      if (!employee) throw new NotFoundException("Employee not found in this business");

      const existingAppointments = await tx.appointment.findMany({
        where: {
          ...this.businessAppointments(businessId),
          employeeId,
          date,
          status: { notIn: CANCELLED_STATUSES },
        },
      });

      const hasOverlap = existingAppointments.some((app) => {
        const [appStartH, appStartM] = app.startTime.split(":").map(Number);
        const [appEndH, appEndM] = app.endTime.split(":").map(Number);
        const appStartMin = appStartH * 60 + appStartM;
        const appEndMin = appEndH * 60 + appEndM;
        return Math.max(reqStartMin, appStartMin) < Math.min(reqEndMin, appEndMin);
      });

      if (hasOverlap) {
        throw new BadRequestException(
          "The selected time slot overlaps with an existing appointment",
        );
      }

      return tx.appointment.create({
        data: {
          date,
          startTime,
          endTime,
          status: dto.status || "confirmed",
          customerName: dto.customerName || "Guest",
          customerEmail: dto.customerEmail || "guest@example.com",
          customerPhone: dto.customerPhone || null,
          notes: dto.notes || null,
          businessId,
          employeeId,
          serviceId,
        },
        include: { service: true, employee: true },
      });
    });
  }

  async getAvailableSlots(date: string, employeeId: string, serviceId: string) {
    if (!date || !employeeId || !serviceId) {
      throw new BadRequestException("date, employeeId and serviceId are required");
    }

    const employee = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundException("Employee not found");

    const service = await this.prisma.service.findUnique({
      where: { id: serviceId, businessId: employee.businessId, deletedAt: null },
    });
    if (!service) throw new NotFoundException("Service not found");

    const dateObj = new Date(date + "T12:00:00Z");
    const dayOfWeek = dateObj.getDay();

    const schedules = await this.prisma.schedule.findMany({
      where: { employeeId, businessId: employee.businessId, dayOfWeek },
    });

    if (schedules.length === 0) {
      return [];
    }

    const workingHours: TimeSlot[] = schedules.map((s) => ({
      startTime: s.startTime,
      endTime: s.endTime,
    }));

    const existingAppointmentsDoc = await this.prisma.appointment.findMany({
      where: {
        ...this.businessAppointments(employee.businessId),
        employeeId,
        date,
        status: { notIn: CANCELLED_STATUSES },
      },
    });

    const existingAppointments: TimeSlot[] = existingAppointmentsDoc.map((data) => ({
      startTime: data.startTime,
      endTime: data.endTime,
    }));

    const availableSlots = calculateAvailableSlots({
      workingHours,
      appointments: existingAppointments,
      serviceDuration: service.duration,
      slotInterval: service.duration,
    });

    return availableSlots;
  }

  async getBookedSlots(businessId: string, date: string, employeeId?: string) {
    if (typeof businessId !== "string" || !businessId || !date) {
      throw new BadRequestException("businessId and date are required");
    }

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true },
    });
    if (!business) throw new NotFoundException("Business not found");

    return this.prisma.appointment.findMany({
      where: {
        ...this.businessAppointments(businessId),
        employeeId,
        date,
        status: { notIn: CANCELLED_STATUSES },
      },
      select: { startTime: true, endTime: true },
      orderBy: { startTime: "asc" },
    });
  }

  async getAppointmentsByEmployeeAndDate(
    user: AuthUser | undefined,
    employeeId: string,
    date: string,
  ) {
    if (!employeeId || !date) {
      throw new BadRequestException("employeeId and date are required");
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { businessId: true },
    });
    if (!employee) throw new NotFoundException("Employee not found");

    return this.getAppointmentsByBusiness(user, employee.businessId, date, employeeId);
  }

  async getAppointmentsByBusiness(
    user: AuthUser | undefined,
    businessId: string,
    date?: string,
    employeeId?: string,
  ) {
    const scope = await this.getStaffScope(user, businessId);
    if (employeeId && scope.employee && employeeId !== scope.employee.id) {
      throw new ForbiddenException("You do not have access to this employee agenda");
    }

    return this.prisma.appointment.findMany({
      where: {
        ...this.businessAppointments(businessId),
        employeeId: scope.employee?.id ?? employeeId,
        date,
      },
      include: { service: true, employee: true },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
  }

  private async findAppointmentForStaff(user: AuthUser | undefined, id: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id },
      select: { businessId: true },
    });
    if (!appointment) throw new NotFoundException("Appointment not found");

    const scope = await this.getStaffScope(user, appointment.businessId);
    const scopedAppointment = await this.prisma.appointment.findUnique({
      where: {
        id,
        ...this.businessAppointments(scope.businessId),
        employeeId: scope.employee?.id,
      },
      include: { service: true },
    });
    if (!scopedAppointment) throw new NotFoundException("Appointment not found");

    return scopedAppointment;
  }

  async completeAppointment(
    user: AuthUser | undefined,
    id: string,
    updateData: { status: string; paidAmount?: number; tip?: number },
  ) {
    await this.findAppointmentForStaff(user, id);

    return this.prisma.appointment.update({
      where: { id },
      data: {
        status: updateData.status,
        paidAmount: updateData.paidAmount,
        tip: updateData.tip,
      },
    });
  }

  async cancelAppointment(user: AuthUser | undefined, id: string, reason?: string) {
    const appointment = await this.findAppointmentForStaff(user, id);

    const updated = await this.prisma.appointment.update({
      where: { id },
      data: {
        status: "cancelled",
        cancellationReason: reason,
      },
    });

    // Añadir creditos al usuario si existe
    if (appointment.customerEmail) {
      const customer = await this.prisma.user.findUnique({
        where: { email: appointment.customerEmail },
      });
      if (customer) {
        // sumamos creditos basados en el precio del servicio (o un monto fijo)
        const creditToAdd = appointment.service ? appointment.service.price : 10;
        await this.prisma.user.update({
          where: { id: customer.id },
          data: { credits: { increment: creditToAdd } },
        });
      }
    }

    // Mock envio de email
    console.log(`Simulando envio de email de cancelacion a: ${appointment.customerEmail}`);

    return updated;
  }

  async getAppointmentById(user: AuthUser | undefined, id: string) {
    return this.findAppointmentForStaff(user, id);
  }
}
