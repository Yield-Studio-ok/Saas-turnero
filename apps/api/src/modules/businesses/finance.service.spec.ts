import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { FinanceService } from "./finance.service";
import type { AuthUser } from "../auth/auth.types";

const owner: AuthUser = {
  uid: "owner-1",
  email: "owner@salon.test",
  role: "owner",
  tenantId: "biz-1",
};

const employee: AuthUser = {
  uid: "emp-u1",
  email: "emp@salon.test",
  role: "employee",
  tenantId: "biz-1",
  employeeId: "emp-1",
};

describe("FinanceService (TURN-149)", () => {
  let service: FinanceService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      business: {
        findFirst: jest.fn().mockResolvedValue({ id: "biz-1", name: "Salón Élite" }),
      },
      financeExpense: {
        create: jest.fn().mockResolvedValue({ id: "exp-1" }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: "exp-1",
            concept: "Tinturas y oxidantes",
            category: "Insumos",
            amount: 4500.5,
            date: "2026-12-05",
            reference: "FC-001",
          },
        ]),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "appt-1",
            date: "2026-12-04",
            completedAt: new Date("2026-12-04T15:00:00Z"),
            paidAmount: 12000,
            actualPaymentMethod: "cash",
            service: { name: "Balayage" },
          },
        ]),
      },
      productSale: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "sale-1",
            productName: "Shampoo Nutritivo",
            product: { name: "Shampoo Nutritivo" },
            quantity: 2,
            total: 8500,
            createdAt: new Date("2026-12-06T14:00:00Z"),
            paymentMethod: "transfer",
          },
        ]),
      },
      $transaction: jest
        .fn()
        .mockImplementation((queries: Promise<unknown>[]) => Promise.all(queries)),
    };

    service = new FinanceService(prisma);
  });

  it("restringe el reporte y alta de gastos a dueño o superadmin del local", async () => {
    await expect(service.report(employee, "biz-1", "2026-12-01", "2026-12-31")).rejects.toThrow(
      ForbiddenException,
    );

    prisma.business.findFirst.mockResolvedValueOnce(null);
    await expect(service.report(owner, "biz-other", "2026-12-01", "2026-12-31")).rejects.toThrow(
      NotFoundException,
    );
  });

  it("persiste un gasto válido y rechaza fecha o concepto vacíos", async () => {
    await expect(
      service.createExpense(owner, "biz-1", {
        concept: "   ",
        category: "Insumos",
        amount: 1000,
        date: "2026-12-05",
      }),
    ).rejects.toThrow(BadRequestException);

    const created = await service.createExpense(owner, "biz-1", {
      concept: " Alquiler sillón ",
      category: " Fijos ",
      amount: 30000,
      date: "2026-12-05",
      reference: " Dic ",
    });

    expect(created).toEqual({ id: "exp-1" });
    expect(prisma.financeExpense.create).toHaveBeenCalledWith({
      data: {
        businessId: "biz-1",
        concept: "Alquiler sillón",
        category: "Fijos",
        amount: 30000,
        date: "2026-12-05",
        reference: "Dic",
      },
      select: { id: true },
    });
  });

  it("agrega servicios, productos y egresos reales en centavos para pantalla, CSV y PDF", async () => {
    const report = await service.report(owner, "biz-1", "2026-12-01", "2026-12-31");

    expect(report.business).toEqual({ id: "biz-1", name: "Salón Élite" });
    expect(report.currency).toBe("ARS");
    expect(report.movements).toHaveLength(3);
    expect(report.totals).toEqual({
      service: 1200000,
      product: 850000,
      expense: 450050,
      result: 1599950,
    });
  });

  it("rechaza períodos inválidos (desde > hasta)", async () => {
    await expect(service.report(owner, "biz-1", "2026-12-20", "2026-12-01")).rejects.toThrow(
      BadRequestException,
    );
  });
});
