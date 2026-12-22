import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { bookingDayOfWeek, isTimeRange, TimeSlot } from "../../utils/availability.engine";
import type { Prisma } from "@prisma/client";
import { getSalonHours } from "../../utils/salon-hours";
import { lockEmployeeSchedule } from "../../utils/employee-schedule-lock";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import { CreateScheduleDto } from "./dto/create-schedule.dto";
import { UpdateScheduleDto } from "./dto/update-schedule.dto";
import { CreateBlockDto } from "./dto/create-block.dto";
import { ReplaceScheduleDto } from "./dto/replace-schedule.dto";

@Injectable()
export class SchedulesService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireScope(user: AuthUser, businessId: string, employeeId?: string) {
    if (user.role === "employee" && !user.tenantId) {
      throw new ForbiddenException("You do not have access to manage this schedule");
    }
    if (!businessId) throw new BadRequestException("businessId is required");

    if (user.role === "employee" && user.tenantId === businessId && user.email) {
      const employees = await this.prisma.employee.findMany({
        where: {
          id: user.employeeId,
          businessId,
          email: { equals: user.email, mode: "insensitive" },
        },
        select: { id: true },
        take: 2,
      });
      if (employees.length === 1 && (!employeeId || employeeId === employees[0].id)) {
        return { businessId, employeeId: employees[0].id };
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
      if (business) return { businessId, employeeId };
    }

    throw new ForbiddenException("You do not have access to manage this schedule");
  }

  private validateTimeRange(range: TimeSlot) {
    if (!isTimeRange(range)) {
      throw new BadRequestException(
        "Indicá una franja horaria válida. El fin debe ser posterior al inicio.",
      );
    }
  }

  private async requireInsideSalonHours(
    tx: Prisma.TransactionClient,
    businessId: string,
    ranges: TimeSlot[],
  ) {
    if (!ranges.length) return;
    const hours = await getSalonHours(tx, businessId);
    if (
      hours &&
      ranges.some(
        ({ startTime, endTime }) => startTime < hours.startTime || endTime > hours.endTime,
      )
    ) {
      throw new BadRequestException(
        `La disponibilidad debe quedar entre ${hours.startTime} y ${hours.endTime}, dentro del horario del salón.`,
      );
    }
  }

  async create(user: AuthUser, dto: CreateScheduleDto) {
    const { businessId, employeeId } = dto;
    await this.requireScope(user, businessId, employeeId);
    this.validateTimeRange(dto);
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeSchedule(tx, businessId, employeeId);
      await this.requireInsideSalonHours(tx, businessId, [dto]);
      return tx.schedule.create({ data: dto });
    });
  }

  async bulkCreate(user: AuthUser, dtos: CreateScheduleDto[]) {
    if (!dtos.length) return { count: 0 };
    const businessId = dtos[0].businessId;
    if (dtos.some((dto) => dto.businessId !== businessId)) {
      throw new BadRequestException("All schedules must belong to the same business");
    }
    const employeeIds = [...new Set(dtos.map((dto) => dto.employeeId))].sort();
    const scope = await this.requireScope(user, businessId);
    if (scope.employeeId && employeeIds.some((id) => id !== scope.employeeId)) {
      throw new ForbiddenException("You do not have access to manage this schedule");
    }
    dtos.forEach((dto) => this.validateTimeRange(dto));

    return this.prisma.$transaction(async (tx) => {
      for (const id of employeeIds) {
        await lockEmployeeSchedule(tx, businessId, id);
      }
      await this.requireInsideSalonHours(tx, businessId, dtos);
      return tx.schedule.createMany({ data: dtos });
    });
  }

  async replace(user: AuthUser, employeeId: string, { businessId, ranges }: ReplaceScheduleDto) {
    await this.requireScope(user, businessId, employeeId);
    ranges.forEach((range) => this.validateTimeRange(range));
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeSchedule(tx, businessId, employeeId);
      await this.requireInsideSalonHours(tx, businessId, ranges);
      await tx.schedule.deleteMany({ where: { businessId, employeeId } });
      if (ranges.length) {
        await tx.schedule.createMany({
          data: ranges.map((range) => ({ ...range, businessId, employeeId })),
        });
      }
      return tx.schedule.findMany({
        where: { businessId, employeeId },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      });
    });
  }

  async findAllByBusiness(user: AuthUser, businessId: string, employeeId?: string) {
    const scope = await this.requireScope(user, businessId, employeeId);
    return this.prisma.schedule.findMany({
      where: { ...scope, employee: { businessId } },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    });
  }

  async findOne(user: AuthUser, id: string) {
    const schedule = await this.prisma.schedule.findUnique({ where: { id } });
    if (!schedule) throw new NotFoundException("Schedule not found");
    await this.requireScope(user, schedule.businessId, schedule.employeeId);
    return schedule;
  }

  async update(user: AuthUser, id: string, dto: UpdateScheduleDto) {
    const schedule = await this.findOne(user, id);
    const businessId = dto.businessId ?? schedule.businessId;
    const employeeId = dto.employeeId ?? schedule.employeeId;
    await this.requireScope(user, businessId, employeeId);
    const locks = new Map([
      [schedule.employeeId, schedule.businessId],
      [employeeId, businessId],
    ]);
    return this.prisma.$transaction(async (tx) => {
      for (const target of [...locks.keys()].sort()) {
        await lockEmployeeSchedule(tx, locks.get(target)!, target);
      }
      const current = await tx.schedule.findUnique({
        where: { id, businessId: schedule.businessId, employeeId: schedule.employeeId },
      });
      if (!current) throw new NotFoundException("Schedule not found");
      const range = {
        startTime: dto.startTime ?? current.startTime,
        endTime: dto.endTime ?? current.endTime,
      };
      this.validateTimeRange(range);
      await this.requireInsideSalonHours(tx, businessId, [range]);
      return tx.schedule.update({ where: { id }, data: { ...dto, businessId, employeeId } });
    });
  }

  async remove(user: AuthUser, id: string) {
    const { businessId, employeeId } = await this.findOne(user, id);
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeSchedule(tx, businessId, employeeId);
      return tx.schedule.delete({ where: { id, businessId, employeeId } });
    });
  }

  async createBlock(user: AuthUser, dto: CreateBlockDto) {
    const { businessId, employeeId } = dto;
    await this.requireScope(user, businessId, employeeId);
    this.validateTimeRange(dto);
    if (!Number.isFinite(bookingDayOfWeek(dto.date))) {
      throw new BadRequestException("Indicá una fecha válida para el bloqueo.");
    }
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeSchedule(tx, businessId, employeeId);
      return tx.employeeBlock.create({
        data: { ...dto, reason: dto.reason || "Bloqueo personal" },
      });
    });
  }

  async getBlocks(user: AuthUser, employeeId?: string, businessId?: string, date?: string) {
    const scope = await this.requireScope(user, businessId ?? user.tenantId ?? "", employeeId);
    return this.prisma.employeeBlock.findMany({
      where: { ...scope, date, employee: { businessId: scope.businessId } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });
  }

  async deleteBlock(user: AuthUser, id: string) {
    const block = await this.prisma.employeeBlock.findUnique({ where: { id } });
    if (!block) throw new NotFoundException("Block not found");
    const { businessId, employeeId } = block;
    await this.requireScope(user, businessId, employeeId);
    return this.prisma.$transaction(async (tx) => {
      await lockEmployeeSchedule(tx, businessId, employeeId);
      return tx.employeeBlock.delete({ where: { id, businessId, employeeId } });
    });
  }
}
