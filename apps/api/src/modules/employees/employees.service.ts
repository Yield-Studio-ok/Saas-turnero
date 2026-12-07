import {
  BadRequestException,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CreateEmployeeDto } from "./dto/create-employee.dto";
import { UpdateEmployeeDto } from "./dto/update-employee.dto";
import { FirebaseService } from "../auth/firebase.service";
import { PrismaService } from "../../prisma/prisma.service";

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
      include: { shifts: { where: { clockOut: null }, take: 1 } },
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
      select: { id: true, name: true },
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
