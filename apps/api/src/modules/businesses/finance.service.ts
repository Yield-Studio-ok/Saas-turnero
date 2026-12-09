import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { bookingDayOfWeek } from "../../utils/availability.engine";
import { salonLocalMinute } from "../../utils/salon-clock";
import type { AuthUser } from "../auth/auth.types";
import { COMPLETED_STATUSES } from "../appointments/appointments.service";

type Movement = {
  id: string;
  date: string;
  kind: "service" | "product" | "expense";
  concept: string;
  amountCents: number;
  detail?: string | null;
  paymentMethod?: string | null;
};

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async businessForOwner(user: AuthUser | undefined, businessId: string) {
    if (!user || (user.role !== "owner" && user.role !== "superadmin")) {
      throw new ForbiddenException("No tenés permiso para ver las finanzas.");
    }
    const business = await this.prisma.business.findFirst({
      where: {
        id: businessId,
        ...(user.role === "owner" && {
          OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }],
        }),
      },
      select: { id: true, name: true },
    });
    if (!business) throw new NotFoundException("No encontramos el local.");
    return business;
  }

  async createExpense(
    user: AuthUser | undefined,
    businessId: string,
    expense: {
      concept: string;
      category: string;
      amount: number;
      date: string;
      reference?: string;
    },
  ) {
    await this.businessForOwner(user, businessId);
    const concept = expense.concept.trim();
    const category = expense.category.trim();
    if (!concept || !category || !Number.isFinite(bookingDayOfWeek(expense.date))) {
      throw new BadRequestException("Ingresá un concepto, una categoría y una fecha válida.");
    }

    return this.prisma.financeExpense.create({
      data: {
        businessId,
        concept,
        category,
        amount: expense.amount,
        date: expense.date,
        reference: expense.reference?.trim(),
      },
      select: { id: true },
    });
  }

  async report(user: AuthUser | undefined, businessId: string, from: string, to: string) {
    const business = await this.businessForOwner(user, businessId);
    if (
      !Number.isFinite(bookingDayOfWeek(from)) ||
      !Number.isFinite(bookingDayOfWeek(to)) ||
      from > to
    ) {
      throw new BadRequestException("Elegí un período válido.");
    }

    const firstInstant = new Date(from + "T00:00:00-03:00");
    const lastExclusive = new Date(to + "T00:00:00-03:00");
    lastExclusive.setUTCDate(lastExclusive.getUTCDate() + 1);
    const period = { gte: firstInstant, lt: lastExclusive };
    const dateRange = { gte: from, lte: to };
    const [services, products, expenses] = await this.prisma.$transaction(
      [
        this.prisma.appointment.findMany({
          where: {
            businessId,
            status: { in: COMPLETED_STATUSES, mode: "insensitive" },
            paidAmount: { not: null },
            OR: [{ completedAt: period }, { completedAt: null, date: dateRange }],
          },
          select: {
            id: true,
            date: true,
            completedAt: true,
            paidAmount: true,
            actualPaymentMethod: true,
            service: { select: { name: true } },
          },
        }),
        this.prisma.productSale.findMany({
          where: { businessId, createdAt: period },
          select: {
            id: true,
            productName: true,
            product: { select: { name: true } },
            quantity: true,
            total: true,
            createdAt: true,
            paymentMethod: true,
          },
        }),
        this.prisma.financeExpense.findMany({ where: { businessId, date: dateRange } }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    const movements: Movement[] = [
      ...services.map((appointment): Movement => ({
        id: appointment.id,
        date: appointment.completedAt
          ? salonLocalMinute(appointment.completedAt).slice(0, 10)
          : appointment.date,
        kind: "service",
        concept: appointment.service.name,
        amountCents: Math.round(Number(appointment.paidAmount) * 100),
        paymentMethod: appointment.actualPaymentMethod,
      })),
      ...products.map((sale): Movement => ({
        id: sale.id,
        date: salonLocalMinute(sale.createdAt).slice(0, 10),
        kind: "product",
        concept: sale.productName || sale.product?.name || "Producto",
        amountCents: Math.round(sale.total * 100),
        detail: `${sale.quantity} u.`,
        paymentMethod: sale.paymentMethod,
      })),
      ...expenses.map((expense): Movement => ({
        id: expense.id,
        date: expense.date,
        kind: "expense",
        concept: expense.concept,
        amountCents: Math.round(Number(expense.amount) * 100),
        detail: [expense.category, expense.reference].filter(Boolean).join(" · "),
      })),
    ];
    movements.sort(
      (a, b) =>
        b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id),
    );
    const totals = { service: 0, product: 0, expense: 0 };
    for (const movement of movements) totals[movement.kind] += movement.amountCents;
    return {
      business,
      currency: "ARS",
      from,
      to,
      movements,
      totals: { ...totals, result: totals.service + totals.product - totals.expense },
    };
  }
}
