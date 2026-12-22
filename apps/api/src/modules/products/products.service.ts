import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";
import { randomUUID } from "node:crypto";
import { CreateCartSaleDto, CreateProductSaleDto } from "./dto/create-sale.dto";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class ProductsService {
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

  async create(userId: string, createProductDto: CreateProductDto) {
    await this.checkBusinessOwnership(userId, createProductDto.businessId);
    return this.prisma.product.create({ data: createProductDto });
  }

  async findAllByBusiness(userId: string, businessId: string, includeTrashed = false) {
    await this.checkBusinessOwnership(userId, businessId);
    return this.prisma.product.findMany({
      where: { businessId, ...(includeTrashed ? {} : { deletedAt: null }) },
    });
  }

  async findPublicByBusiness(businessId: string) {
    if (!businessId) throw new BadRequestException("A business ID is required");
    return this.prisma.product.findMany({
      where: { businessId, deletedAt: null },
      omit: { stock: true },
    });
  }

  async findOne(userId: string, id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found");
    await this.checkBusinessOwnership(userId, product.businessId);
    return product;
  }

  async update(userId: string, id: string, updateProductDto: UpdateProductDto) {
    const product = await this.findOne(userId, id);
    if (product.deletedAt) throw new ConflictException("Product is in the trash");
    if (updateProductDto.businessId && updateProductDto.businessId !== product.businessId) {
      await this.checkBusinessOwnership(userId, updateProductDto.businessId);
    }
    return this.prisma.product.update({
      where: { id, businessId: product.businessId, deletedAt: null },
      data: updateProductDto,
    });
  }

  async setTrashed(userId: string, id: string, trashed: boolean) {
    const product = await this.findOne(userId, id);
    await this.prisma.product.updateMany({
      where: { id, businessId: product.businessId, deletedAt: trashed ? null : { not: null } },
      data: { deletedAt: trashed ? new Date() : null },
    });
  }

  async remove(userId: string, id: string, fromTrash = false) {
    const product = await this.findOne(userId, id);
    if (!fromTrash) {
      return this.prisma.product.delete({ where: { id, businessId: product.businessId } });
    }
    const result = await this.prisma.product.deleteMany({
      where: { id, businessId: product.businessId, deletedAt: { not: null } },
    });
    if (!result.count) throw new ConflictException("Product is no longer in the trash");
    return result;
  }

  private async requireSalesAccess(user: AuthUser, businessId: string, employeeId?: string) {
    if (user.role === "employee") {
      if (user.tenantId !== businessId || !employeeId || !user.email) {
        throw new ForbiddenException("No tenés acceso a las ventas del local");
      }

      const employee = await this.prisma.employee.findFirst({
        where: {
          id: employeeId,
          businessId,
          email: { equals: user.email, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (!employee) throw new ForbiddenException("No tenés acceso a las ventas del local");
      return;
    }

    await this.checkBusinessOwnership(user.uid, businessId);
  }

  async findCounterProducts(user: AuthUser, businessId: string) {
    await this.requireSalesAccess(user, businessId, user.employeeId);
    return this.prisma.product.findMany({ where: { businessId, deletedAt: null } });
  }

  async registerSale(user: AuthUser, sale: CreateProductSaleDto) {
    const [line] = await this.registerCart(
      user,
      {
        businessId: sale.businessId,
        items: [{ productId: sale.productId, quantity: sale.quantity ?? 1 }],
        paymentMethod: sale.paymentMethod,
        clientName: sale.clientName,
      },
      sale.employeeId,
    );
    return line;
  }

  async registerCart(user: AuthUser, sale: CreateCartSaleDto, employeeId = user.employeeId) {
    const { businessId, paymentMethod, clientName } = sale;
    await this.requireSalesAccess(user, businessId, employeeId);
    const quantities = new Map<string, number>();
    for (const item of sale.items) {
      const quantity = (quantities.get(item.productId) ?? 0) + item.quantity;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647) {
        throw new BadRequestException("Cantidad inválida");
      }
      quantities.set(item.productId, quantity);
    }

    return this.prisma.$transaction(async (tx) => {
      if (
        employeeId &&
        !(await tx.employee.findFirst({
          where: { id: employeeId, businessId },
          select: { id: true },
        }))
      ) {
        throw new ForbiddenException("El vendedor no pertenece al local");
      }
      const receiptId = randomUUID();
      const lines = [];
      // Consistent row order prevents deadlocks between overlapping carts.
      for (const productId of [...quantities.keys()].sort()) {
        const quantity = quantities.get(productId)!;
        const changed = await tx.product.updateMany({
          where: { id: productId, businessId, deletedAt: null, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (changed.count !== 1) {
          throw new ConflictException(
            "Un producto ya no está disponible o no tiene stock suficiente",
          );
        }
        const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
        lines.push(
          await tx.productSale.create({
            data: {
              receiptId,
              productId,
              businessId,
              employeeId,
              quantity,
              paymentMethod,
              clientName,
              productName: product.name,
              unitPrice: product.price,
              total: Math.round(product.price * quantity * 100) / 100,
            },
            include: { product: true },
          }),
        );
      }
      return lines;
    });
  }

  async getShiftSales(user: AuthUser, employeeId = user.employeeId, businessId = user.tenantId) {
    if (!businessId) throw new ForbiddenException("No tenés acceso a las ventas del local");
    await this.requireSalesAccess(user, businessId, employeeId);

    return this.prisma.productSale.findMany({
      where: { employeeId, businessId },
      orderBy: { createdAt: "desc" },
      include: { product: true },
    });
  }
}
