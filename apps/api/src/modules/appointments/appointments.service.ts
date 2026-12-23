import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateAppointmentDto } from "./dto/create-appointment.dto";
import {
  bookingDayOfWeek,
  calculateAvailableSlots,
  canBookTimeSlot,
  isTimeRange,
  timeToMinutes,
} from "../../utils/availability.engine";
import { clipToSalonHours, getSalonHours } from "../../utils/salon-hours";
import { appointmentHasEnded } from "../../utils/salon-clock";
import {
  appointmentStart,
  enqueueWhatsAppNotifications,
  normalizeWhatsAppPhone,
  reminderDueAt,
} from "./appointment-notification-queue";
import { lockEmployeeSchedule } from "../../utils/employee-schedule-lock";
import type { AuthUser } from "../auth/auth.types";

import { awardPoints, creditPoints, redeemReward } from "../rewards/rewards.service";

export const COMPLETED_STATUSES = [
  "completed",
  "completado",
  "completada",
  "finalizado",
  "finalizada",
];
const CANCELLED_STATUSES = ["cancelado", "cancelada", "cancelled", "canceled"];
const ACTIVE_APPOINTMENT_STATUS = {
  notIn: CANCELLED_STATUSES,
  mode: "insensitive",
} satisfies Prisma.StringFilter;

const TIME_RANGE_FIELDS = { startTime: true, endTime: true } as const;
const localClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Buenos_Aires",
  dateStyle: "short",
  timeStyle: "short",
});

export type AppointmentManagementAccess = { appointmentId: string; businessId: string };
type AppointmentActor = AuthUser | AppointmentManagementAccess | undefined;

function appointmentDuration(
  appointment: { startTime: string; endTime: string },
  fallbackDuration: number,
) {
  return isTimeRange(appointment)
    ? timeToMinutes(appointment.endTime) - timeToMinutes(appointment.startTime)
    : fallbackDuration;
}

function canManageByLink({
  date,
  startTime,
  status,
}: {
  date: string;
  startTime: string;
  status: string;
}) {
  return (
    ![...COMPLETED_STATUSES, ...CANCELLED_STATUSES].includes(status.toLowerCase()) &&
    `${date} ${startTime}` > localClock.format(new Date())
  );
}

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

  private async getStaffScope(
    user: AuthUser | undefined,
    businessId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!user) throw new UnauthorizedException();
    if (typeof businessId !== "string" || !businessId) {
      throw new BadRequestException("businessId is required");
    }

    if (user.role === "employee" && user.tenantId === businessId && user.email) {
      const employees = await db.employee.findMany({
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
      const business = await db.business.findFirst({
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

    if (dto.status && COMPLETED_STATUSES.includes(dto.status.toLowerCase())) {
      throw new BadRequestException("Registrá el cierre de la visita desde la agenda.");
    }
    return this.createAppointment(dto);
  }

  private async loadAvailability(
    db: Prisma.TransactionClient,
    businessId: string,
    employeeId: string,
    date: string,
    dayOfWeek: number,
    excludeAppointmentId?: string,
  ) {
    const [workingHours, appointments, blocks, salonHours] = await Promise.all([
      db.schedule.findMany({
        where: { businessId, employeeId, dayOfWeek },
        select: TIME_RANGE_FIELDS,
      }),
      db.appointment.findMany({
        where: {
          ...this.businessAppointments(businessId),
          id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
          employeeId,
          date,
          status: ACTIVE_APPOINTMENT_STATUS,
        },
        select: TIME_RANGE_FIELDS,
      }),
      db.employeeBlock.findMany({
        where: { businessId, employeeId, date },
        select: TIME_RANGE_FIELDS,
      }),
      getSalonHours(db, businessId),
    ]);
    return { workingHours: clipToSalonHours(workingHours, salonHours), appointments, blocks };
  }

  private async getBookableService(
    db: Prisma.TransactionClient,
    businessId: string,
    serviceId: string,
  ) {
    const service = await db.service.findUnique({
      where: { id: serviceId, businessId, deletedAt: null },
      select: { duration: true, price: true },
    });
    if (!service) throw new NotFoundException("Service not found in this business");
    return service;
  }

  private async resolveEmployeeService(
    db: Prisma.TransactionClient,
    businessId: string,
    employeeId: string,
    serviceId: string,
  ) {
    const service = await this.getBookableService(db, businessId, serviceId);
    const activeAssignments = await db.employeeService.findMany({
      where: { businessId, serviceId, isActive: true },
      select: { employeeId: true, customDuration: true, customPrice: true },
    });

    if (activeAssignments.length === 0) {
      return { allowed: true, duration: service.duration, price: service.price };
    }

    const assignment = activeAssignments.find((entry) => entry.employeeId === employeeId);
    if (!assignment) {
      return { allowed: false, duration: service.duration, price: service.price };
    }

    return {
      allowed: true,
      duration: assignment.customDuration ?? service.duration,
      price: assignment.customPrice ?? service.price,
    };
  }

  async createAppointment(
    dto: CreateAppointmentDto & { rewardId?: string; quotedRewardCost?: number },
    customerAccountId?: string,
  ) {
    const businessId = this.getBookingBusinessId(dto);
    const { employeeId, serviceId, date, startTime, endTime } = dto;
    if (dto.whatsappOptIn && !normalizeWhatsAppPhone(dto.customerPhone)) {
      throw new BadRequestException(
        "Para avisos por WhatsApp, ingresá un teléfono con código de país.",
      );
    }
    if (!employeeId || !serviceId) {
      throw new BadRequestException("employeeId and serviceId are required");
    }

    const dayOfWeek = bookingDayOfWeek(date);
    const slot = { startTime, endTime };
    if (!Number.isFinite(dayOfWeek) || !isTimeRange(slot)) {
      throw new BadRequestException("A valid date and time range are required");
    }

    return this.prisma.$transaction(
      async (tx) => {
        const business = await tx.business.findUnique({
          where: { id: businessId },
          select: { id: true },
        });
        if (!business) throw new NotFoundException("Business not found");
        await lockEmployeeSchedule(tx, businessId, employeeId);

        const resolved = await this.resolveEmployeeService(tx, businessId, employeeId, serviceId);
        if (!resolved.allowed) {
          throw new BadRequestException("El profesional seleccionado no realiza este servicio.");
        }
        if (timeToMinutes(endTime) - timeToMinutes(startTime) !== resolved.duration) {
          throw new BadRequestException("The time range must match the service duration");
        }

        const availability = await this.loadAvailability(
          tx,
          businessId,
          employeeId,
          date,
          dayOfWeek,
        );
        if (!canBookTimeSlot(slot, availability)) {
          throw new ConflictException("The selected time slot is unavailable");
        }

        if (dto.rewardId && !customerAccountId) throw new ForbiddenException();
        const redemption =
          dto.rewardId && customerAccountId
            ? await redeemReward(
                tx,
                businessId,
                customerAccountId,
                dto.rewardId,
                dto.quotedRewardCost,
              )
            : {};
        const appointment = await tx.appointment.create({
          data: {
            date,
            startTime,
            endTime,
            customerAccountId,
            ...redemption,
            status: dto.status || "confirmed",
            customerName: dto.customerName || "Guest",
            customerEmail: dto.customerEmail || "guest@example.com",
            customerPhone: dto.customerPhone || null,
            notes: dto.notes || null,
            agreedPrice: resolved.price,
            expectedPaymentMethod: dto.expectedPaymentMethod,
            businessId,
            employeeId,
            serviceId,
          },
          include: { service: true, employee: true },
        });
        if (dto.whatsappOptIn) await enqueueWhatsAppNotifications(tx, appointment);
        if (appointment.redeemedPoints && customerAccountId) {
          await tx.rewardMovement.create({
            data: {
              businessId,
              accountId: customerAccountId,
              appointmentId: appointment.id,
              kind: "redemption",
              points: -appointment.redeemedPoints,
            },
          });
        }
        return {
          ...appointment,
          effectiveDuration: resolved.duration,
          effectivePrice: resolved.price,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async getAvailableSlots(date: string, employeeId: string, serviceId: string) {
    const dayOfWeek = bookingDayOfWeek(date);
    if (!Number.isFinite(dayOfWeek) || !employeeId || !serviceId) {
      throw new BadRequestException("A valid date, employeeId and serviceId are required");
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { businessId: true },
    });
    if (!employee) throw new NotFoundException("Employee not found");

    const resolved = await this.resolveEmployeeService(
      this.prisma,
      employee.businessId,
      employeeId,
      serviceId,
    );
    if (!resolved.allowed) return [];
    const availability = await this.loadAvailability(
      this.prisma,
      employee.businessId,
      employeeId,
      date,
      dayOfWeek,
    );
    return calculateAvailableSlots({ ...availability, serviceDuration: resolved.duration });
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
        status: ACTIVE_APPOINTMENT_STATUS,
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

    const appointments = await this.prisma.appointment.findMany({
      where: {
        ...this.businessAppointments(businessId),
        employeeId: scope.employee?.id ?? employeeId,
        date,
      },
      include: { service: true, employee: true },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
    if (appointments.length === 0) return appointments;

    const overrides = await this.prisma.employeeService.findMany({
      where: {
        businessId,
        isActive: true,
        employeeId: { in: [...new Set(appointments.map((a) => a.employeeId))] },
        serviceId: { in: [...new Set(appointments.map((a) => a.serviceId))] },
      },
      select: { employeeId: true, serviceId: true, customDuration: true, customPrice: true },
    });
    const overrideByPair = new Map(
      overrides.map((entry) => [`${entry.employeeId}:${entry.serviceId}`, entry]),
    );
    return appointments.map((appointment) => {
      const override = overrideByPair.get(`${appointment.employeeId}:${appointment.serviceId}`);
      return {
        ...appointment,
        effectiveDuration: appointmentDuration(
          appointment,
          override?.customDuration ?? appointment.service.duration,
        ),
        effectivePrice:
          appointment.agreedPrice ?? override?.customPrice ?? appointment.service.price,
      };
    });
  }

  private async findAppointmentForStaff(
    user: AuthUser | undefined,
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const appointment = await db.appointment.findUnique({
      where: { id },
      select: { businessId: true },
    });
    if (!appointment) throw new NotFoundException("Appointment not found");

    const scope = await this.getStaffScope(user, appointment.businessId, db);
    const scopedAppointment = await db.appointment.findUnique({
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

  private async findManagedAppointment(
    access: AppointmentManagementAccess,
    db: Prisma.TransactionClient,
  ) {
    const appointment = await db.appointment.findUnique({
      where: { id: access.appointmentId, ...this.businessAppointments(access.businessId) },
      include: {
        service: true,
        employee: { select: { name: true } },
        business: { select: { name: true } },
      },
    });
    if (!appointment) throw new NotFoundException("No encontramos el turno de este enlace.");
    return appointment;
  }

  async getManagedAppointment(access: AppointmentManagementAccess) {
    const appointment = await this.findManagedAppointment(access, this.prisma);
    const { date, startTime, endTime, status, business, employee, service } = appointment;
    return {
      date,
      startTime,
      endTime,
      status,
      business,
      employee,
      service: { name: service.name },
      canManage: canManageByLink(appointment),
    };
  }

  async getManagedAppointmentSlots(access: AppointmentManagementAccess, date: string) {
    const appointment = await this.findManagedAppointment(access, this.prisma);
    if (!canManageByLink(appointment))
      throw new ConflictException("El turno ya no se puede modificar.");
    const day = bookingDayOfWeek(date);
    if (!Number.isFinite(day)) throw new BadRequestException("Fecha inválida.");
    const { businessId, employeeId, serviceId } = appointment;
    const resolved = await this.resolveEmployeeService(
      this.prisma,
      businessId,
      employeeId,
      serviceId,
    );
    if (!resolved.allowed) return [];
    const bookedDuration = appointmentDuration(appointment, resolved.duration);
    const availability = await this.loadAvailability(
      this.prisma,
      businessId,
      employeeId,
      date,
      day,
      appointment.id,
    );
    const now = localClock.format(new Date());
    return calculateAvailableSlots({ ...availability, serviceDuration: bookedDuration }).filter(
      ({ startTime }) => `${date} ${startTime}` > now,
    );
  }

  private async lockedAppointment(
    tx: Prisma.TransactionClient,
    user: AppointmentActor,
    id: string,
    customerAllowed: boolean,
  ) {
    await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;
    if (user && "appointmentId" in user) {
      if (user.appointmentId !== id) throw new ForbiddenException();
      return this.findManagedAppointment(user, tx);
    }
    if (customerAllowed && user?.role === "user") {
      const appointment = await tx.appointment.findFirst({
        where: { id, customerAccountId: user.uid },
        include: { service: true },
      });
      if (!appointment) throw new NotFoundException("Appointment not found");
      return appointment;
    }
    return this.findAppointmentForStaff(user, id, tx);
  }

  async completeAppointment(
    user: AuthUser | undefined,
    id: string,
    updateData: { status: string; paidAmount: number; tip?: number; actualPaymentMethod: string },
  ) {
    if (!COMPLETED_STATUSES.includes(updateData.status.toLowerCase()))
      throw new BadRequestException("Estado de finalización inválido.");
    return this.prisma.$transaction(async (tx) => {
      const appointment = await this.lockedAppointment(tx, user, id, false);
      const status = appointment.status.toLowerCase();
      if (COMPLETED_STATUSES.includes(status)) return appointment;
      if (CANCELLED_STATUSES.includes(status))
        throw new ConflictException("El turno ya fue cancelado.");
      const completedAt = new Date();
      if (!appointmentHasEnded(appointment, completedAt)) {
        throw new ConflictException("Solo podés completar el turno después de la visita.");
      }
      if (appointment.customerAccountId) {
        await awardPoints(
          tx,
          appointment.businessId,
          appointment.customerAccountId,
          id,
          "visitPoints",
        );
      }
      return tx.appointment.update({
        where: { id },
        data: { ...updateData, completedAt, status: "completed" },
      });
    });
  }

  async cancelAppointment(user: AppointmentActor, id: string, reason?: string) {
    return this.prisma.$transaction(async (tx) => {
      const appointment = await this.lockedAppointment(tx, user, id, false);
      const status = appointment.status.toLowerCase();
      if (CANCELLED_STATUSES.includes(status)) return appointment;
      if (user && "appointmentId" in user && !canManageByLink(appointment)) {
        throw new ConflictException("El turno ya no se puede modificar.");
      }
      if (COMPLETED_STATUSES.includes(status))
        throw new ConflictException("El turno ya fue completado.");
      if (appointment.customerAccountId && appointment.redeemedPoints) {
        await creditPoints(
          tx,
          appointment.businessId,
          appointment.customerAccountId,
          id,
          "refund",
          appointment.redeemedPoints,
        );
      }
      // Preserve the existing cancellation credit independently of the local points balance.
      if (appointment.customerEmail) {
        const customer = await tx.user.findUnique({ where: { email: appointment.customerEmail } });
        if (customer) {
          let creditPrice = appointment.agreedPrice;
          if (creditPrice == null) {
            const assignment = await tx.employeeService.findUnique({
              where: {
                employeeId_serviceId: {
                  employeeId: appointment.employeeId,
                  serviceId: appointment.serviceId,
                },
              },
              select: { isActive: true, customPrice: true },
            });
            creditPrice =
              assignment?.isActive && assignment.customPrice != null
                ? assignment.customPrice
                : appointment.service.price;
          }
          await tx.user.update({
            where: { id: customer.id },
            data: { credits: { increment: Math.round(creditPrice) } },
          });
        }
      }
      return tx.appointment.update({
        where: { id },
        data: { status: "cancelled", cancellationReason: reason },
      });
    });
  }

  async reschedule(
    user: AppointmentActor,
    id: string,
    slot: { date: string; startTime: string; endTime: string },
  ) {
    const day = bookingDayOfWeek(slot.date);
    if (!Number.isFinite(day) || !isTimeRange(slot))
      throw new BadRequestException("Fecha u horario inválidos.");
    return this.prisma.$transaction(async (tx) => {
      const appointment = await this.lockedAppointment(tx, user, id, true);
      const { businessId, employeeId, serviceId } = appointment;
      if (
        user &&
        "appointmentId" in user &&
        (!canManageByLink(appointment) ||
          `${slot.date} ${slot.startTime}` <= localClock.format(new Date()))
      ) {
        throw new ConflictException("El turno o el horario elegido ya no se puede modificar.");
      }
      if (
        [...CANCELLED_STATUSES, ...COMPLETED_STATUSES].includes(appointment.status.toLowerCase())
      ) {
        throw new ConflictException("El turno ya finalizó.");
      }
      await lockEmployeeSchedule(tx, businessId, employeeId);
      const resolved = await this.resolveEmployeeService(tx, businessId, employeeId, serviceId);
      if (!resolved.allowed) {
        throw new BadRequestException("El profesional seleccionado no realiza este servicio.");
      }
      const bookedDuration = appointmentDuration(appointment, resolved.duration);
      if (timeToMinutes(slot.endTime) - timeToMinutes(slot.startTime) !== bookedDuration) {
        throw new BadRequestException("La duración debe coincidir con el servicio.");
      }
      const availability = await this.loadAvailability(
        tx,
        businessId,
        employeeId,
        slot.date,
        day,
        id,
      );
      if (!canBookTimeSlot(slot, availability))
        throw new ConflictException("El horario ya no está disponible.");
      const updated = await tx.appointment.update({
        where: { id },
        data: { date: slot.date, startTime: slot.startTime, endTime: slot.endTime },
      });
      if (
        slot.date !== appointment.date ||
        slot.startTime !== appointment.startTime ||
        slot.endTime !== appointment.endTime
      ) {
        await tx.appointmentNotification.updateMany({
          where: { appointmentId: id, kind: "reminder" },
          data: {
            dueAt: reminderDueAt(appointmentStart(slot.date, slot.startTime)),
            leaseUntil: null,
            processedAt: null,
            deliveryStatus: null,
            attempts: 0,
            generation: { increment: 1 },
          },
        });
      }
      return updated;
    });
  }

  async getAppointmentById(user: AuthUser | undefined, id: string) {
    return this.findAppointmentForStaff(user, id);
  }
}
