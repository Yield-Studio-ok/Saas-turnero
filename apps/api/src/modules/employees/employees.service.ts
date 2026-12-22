import {
  BadRequestException,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CreateEmployeeDto } from "./dto/create-employee.dto";
import { UpdateEmployeeDto } from "./dto/update-employee.dto";
import { FirebaseService } from "../auth/firebase.service";
import { UpdateEmployeeServicesDto } from "./dto/update-employee-services.dto";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

const EMPLOYEE_SERVICE_FIELDS = {
  id: true,
  businessId: true,
  employeeId: true,
  serviceId: true,
  customDuration: true,
  customPrice: true,
  isActive: true,
} as const;

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseService,
  ) {}

  private async checkBusinessOwnership(userId: string, businessId: string) {
    if (!businessId) throw new BadRequestException("A business ID is required");
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { owner: { select: { firebaseUid: true } } },
    });
    if (!business) throw new NotFoundException("Business not found");
    if (business.ownerId !== userId && business.owner.firebaseUid !== userId) {
      throw new ForbiddenException("You do not have permission to manage this Business");
    }
  }

  private async assertCanManageBusiness(user: AuthUser | undefined, businessId: string) {
    if (!user || (user.role !== "owner" && user.role !== "superadmin")) {
      throw new ForbiddenException(
        "Solo el dueño o administrador del local puede configurar servicios por profesional.",
      );
    }
    if (!businessId) throw new BadRequestException("A business ID is required");
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { owner: { select: { firebaseUid: true } } },
    });
    if (!business) throw new NotFoundException("Business not found");
    if (
      user.role !== "superadmin" &&
      business.ownerId !== user.uid &&
      business.owner.firebaseUid !== user.uid
    ) {
      throw new ForbiddenException("You do not have permission to manage this Business");
    }
  }

  async create(userId: string, createEmployeeDto: CreateEmployeeDto) {
    await this.checkBusinessOwnership(userId, createEmployeeDto.businessId);
    const { email, ...employee } = createEmployeeDto;
    return this.prisma.employee.create({
      data: { ...employee, email: email?.trim().toLowerCase() },
    });
  }

  async findAllByBusiness(userId: string, businessId: string) {
    await this.checkBusinessOwnership(userId, businessId);
    return this.prisma.employee.findMany({
      where: { businessId },
      include: {
        shifts: { where: { clockOut: null }, take: 1 },
        employeeServices: {
          where: { service: { deletedAt: null } },
          select: EMPLOYEE_SERVICE_FIELDS,
        },
      },
    });
  }

  async invite(userId: string, id: string) {
    const employee = await this.findOne(userId, id);
    const email = employee.email?.trim().toLowerCase();
    if (!email)
      throw new BadRequestException("El empleado necesita un correo para recibir acceso.");

    const assignments = await this.prisma.employee.count({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (assignments !== 1) {
      throw new BadRequestException("El correo debe corresponder a una sola asignación.");
    }

    await this.firebase.prepareEmployeeInvitation(email);
    return { email };
  }

  async findPublicByBusiness(businessId: string) {
    if (!businessId) throw new BadRequestException("A business ID is required");
    return this.prisma.employee.findMany({
      where: { businessId },
      select: {
        id: true,
        name: true,
        employeeServices: {
          where: { isActive: true, service: { deletedAt: null } },
          select: {
            serviceId: true,
            customDuration: true,
            customPrice: true,
            isActive: true,
          },
        },
      },
    });
  }

  async getEmployeeServices(user: AuthUser | undefined, employeeId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, businessId: true },
    });
    if (!employee) throw new NotFoundException("Employee not found");
    await this.assertCanManageBusiness(user, employee.businessId);

    return this.prisma.employeeService.findMany({
      where: {
        businessId: employee.businessId,
        employeeId: employee.id,
        service: { deletedAt: null },
      },
      select: EMPLOYEE_SERVICE_FIELDS,
    });
  }

  async updateEmployeeServices(
    user: AuthUser | undefined,
    employeeId: string,
    dto: UpdateEmployeeServicesDto,
  ) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, businessId: true },
    });
    if (!employee) throw new NotFoundException("Employee not found");
    await this.assertCanManageBusiness(user, employee.businessId);

    const serviceIds = dto.assignments.map((assignment) => assignment.serviceId);
    if (new Set(serviceIds).size !== serviceIds.length) {
      throw new BadRequestException("Duplicate serviceId in assignments");
    }

    if (serviceIds.length > 0) {
      const validServices = await this.prisma.service.findMany({
        where: { id: { in: serviceIds }, businessId: employee.businessId, deletedAt: null },
        select: { id: true },
      });
      if (validServices.length !== serviceIds.length) {
        throw new BadRequestException("Uno o más servicios no pertenecen a este negocio.");
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.employeeService.updateMany({
        where: {
          businessId: employee.businessId,
          employeeId: employee.id,
          ...(serviceIds.length > 0 ? { serviceId: { notIn: serviceIds } } : {}),
        },
        data: { isActive: false },
      });

      for (const assignment of dto.assignments) {
        await tx.employeeService.upsert({
          where: {
            employeeId_serviceId: {
              employeeId: employee.id,
              serviceId: assignment.serviceId,
            },
          },
          create: {
            businessId: employee.businessId,
            employeeId: employee.id,
            serviceId: assignment.serviceId,
            customDuration: assignment.customDuration ?? null,
            customPrice: assignment.customPrice ?? null,
            isActive: assignment.isActive,
          },
          update: {
            businessId: employee.businessId,
            customDuration: assignment.customDuration ?? null,
            customPrice: assignment.customPrice ?? null,
            isActive: assignment.isActive,
          },
        });
      }

      return tx.employeeService.findMany({
        where: {
          businessId: employee.businessId,
          employeeId: employee.id,
          service: { deletedAt: null },
        },
        select: EMPLOYEE_SERVICE_FIELDS,
      });
    });
  }

  async findOne(userId: string, id: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException("Employee not found");
    await this.checkBusinessOwnership(userId, employee.businessId);
    return employee;
  }

  async update(userId: string, id: string, updateEmployeeDto: UpdateEmployeeDto) {
    const employee = await this.findOne(userId, id); // validates ownership
    if (updateEmployeeDto.businessId && updateEmployeeDto.businessId !== employee.businessId) {
      await this.checkBusinessOwnership(userId, updateEmployeeDto.businessId);
    }
    return this.prisma.employee.update({
      where: { id },
      data: { ...updateEmployeeDto, email: updateEmployeeDto.email?.trim().toLowerCase() },
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id); // validates ownership
    return this.prisma.employee.delete({ where: { id } });
  }
  async toggleShift(userId: string, id: string) {
    await this.findOne(userId, id);

    const activeShift = await this.prisma.shift.findFirst({
      where: { employeeId: id, clockOut: null },
      orderBy: { clockIn: "desc" },
    });

    if (activeShift) {
      return this.prisma.shift.update({
        where: { id: activeShift.id },
        data: { clockOut: new Date() },
      });
    } else {
      return this.prisma.shift.create({
        data: { employeeId: id },
      });
    }
  }
}
