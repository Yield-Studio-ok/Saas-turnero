import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CreateServiceDto } from "./dto/create-service.dto";
import { UpdateServiceDto } from "./dto/update-service.dto";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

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

  async create(userId: string, createServiceDto: CreateServiceDto) {
    await this.checkBusinessOwnership(userId, createServiceDto.businessId);
    return this.prisma.service.create({ data: createServiceDto });
  }

  async findAllByBusiness(userId: string, businessId: string, includeTrashed = false) {
    await this.checkBusinessOwnership(userId, businessId);
    return this.prisma.service.findMany({
      where: { businessId, ...(includeTrashed ? {} : { deletedAt: null }) },
      include: {
        employeeServices: {
          select: {
            id: true,
            employeeId: true,
            customDuration: true,
            customPrice: true,
            isActive: true,
          },
        },
      },
    });
  }

  async findPublicByBusiness(businessId: string) {
    if (!businessId) throw new BadRequestException("A business ID is required");
    return this.prisma.service.findMany({
      where: { businessId, deletedAt: null },
      include: {
        employeeServices: {
          where: { isActive: true },
          select: {
            employeeId: true,
            customDuration: true,
            customPrice: true,
            isActive: true,
          },
        },
      },
    });
  }

  async findOne(userId: string, id: string) {
    const service = await this.prisma.service.findUnique({ where: { id } });
    if (!service) throw new NotFoundException("Service not found");
    await this.checkBusinessOwnership(userId, service.businessId);
    return service;
  }

  async update(userId: string, id: string, updateServiceDto: UpdateServiceDto) {
    const service = await this.findOne(userId, id);
    if (service.deletedAt) throw new ConflictException("Service is in the trash");
    if (updateServiceDto.businessId && updateServiceDto.businessId !== service.businessId) {
      await this.checkBusinessOwnership(userId, updateServiceDto.businessId);
    }
    return this.prisma.service.update({
      where: { id, businessId: service.businessId, deletedAt: null },
      data: updateServiceDto,
    });
  }

  async setTrashed(userId: string, id: string, trashed: boolean) {
    const service = await this.findOne(userId, id);
    await this.prisma.service.updateMany({
      where: { id, businessId: service.businessId, deletedAt: trashed ? null : { not: null } },
      data: { deletedAt: trashed ? new Date() : null },
    });
  }

  async remove(userId: string, id: string, fromTrash = false) {
    const service = await this.findOne(userId, id);
    if (!fromTrash) {
      return this.prisma.service.delete({ where: { id, businessId: service.businessId } });
    }
    const result = await this.prisma.service.deleteMany({
      where: { id, businessId: service.businessId, deletedAt: { not: null } },
    });
    if (!result.count) throw new ConflictException("Service is no longer in the trash");
    return result;
  }
}
