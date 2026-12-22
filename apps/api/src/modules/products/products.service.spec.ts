import { ConflictException, ForbiddenException } from "@nestjs/common";
import type { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import { ProductsService } from "./products.service";

type StoredProduct = {
  id: string;
  businessId: string;
  name: string;
  price: number;
  stock: number;
  deletedAt: Date | null;
};

type StoredSale = {
  id: string;
  receiptId: string;
  productId: string;
  businessId: string;
  employeeId?: string;
  quantity: number;
  paymentMethod: string;
  clientName?: string;
  productName: string;
  unitPrice: number;
  total: number;
};

function createTransactionalDb(initialProducts: StoredProduct[]) {
  let products = initialProducts.map((product) => ({ ...product }));
  let sales: StoredSale[] = [];
  let saleSeq = 0;

  const makeTx = (draftProducts: StoredProduct[], draftSales: StoredSale[]) => ({
    employee: {
      findFirst: jest.fn(({ where }) =>
        where.id === "emp-1" && where.businessId === "salon" ? { id: "emp-1" } : null,
      ),
    },
    product: {
      updateMany: jest.fn(({ where, data }) => {
        const match = draftProducts.find(
          (product) =>
            product.id === where.id &&
            product.businessId === where.businessId &&
            product.deletedAt === null &&
            product.stock >= where.stock.gte,
        );
        if (!match) return { count: 0 };
        match.stock -= data.stock.decrement;
        return { count: 1 };
      }),
      findUniqueOrThrow: jest.fn(({ where }) => {
        const match = draftProducts.find((product) => product.id === where.id);
        if (!match) throw new Error("Product not found");
        return { ...match };
      }),
    },
    productSale: {
      create: jest.fn(({ data }) => {
        const created: StoredSale = { id: `sale-${++saleSeq}`, ...data };
        draftSales.push(created);
        return created;
      }),
    },
  });

  const prisma = {
    business: {
      findUnique: jest.fn(({ where }) =>
        where.id === "salon"
          ? { id: "salon", ownerId: "owner-1", owner: { firebaseUid: "owner-firebase" } }
          : null,
      ),
    },
    employee: {
      findFirst: jest.fn(({ where }) =>
        where.id === "emp-1" && where.businessId === "salon" ? { id: "emp-1" } : null,
      ),
    },
    product: {
      findUnique: jest.fn(
        ({ where }) => products.find((product) => product.id === where.id) ?? null,
      ),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(async (run: (tx: ReturnType<typeof makeTx>) => Promise<unknown>) => {
      const draftProducts = products.map((product) => ({ ...product }));
      const draftSales = [...sales];
      const result = await run(makeTx(draftProducts, draftSales));
      products = draftProducts;
      sales = draftSales;
      return result;
    }),
  };

  return {
    prisma,
    getProducts: () => products,
    getSales: () => sales,
  };
}

describe("counter sales access and atomic cart", () => {
  const assignedEmployee: AuthUser = {
    uid: "staff-uid",
    email: "staff@ejemplo.com",
    role: "employee",
    tenantId: "salon",
    employeeId: "emp-1",
  };

  it("denies unassigned employees access to counter stock and sales", async () => {
    const service = new ProductsService({} as PrismaService);
    const employee: AuthUser = { uid: "staff", email: "staff@ejemplo.com", role: "employee" };

    await expect(service.findCounterProducts(employee, "salon")).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getShiftSales(employee, "employee", "salon")).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.registerCart(employee, {
        businessId: "salon",
        items: [{ productId: "prod-a", quantity: 1 }],
        paymentMethod: "efectivo",
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("registers a multi-item cart with server-side prices and ignores client-supplied totals", async () => {
    const { prisma, getProducts, getSales } = createTransactionalDb([
      {
        id: "prod-a",
        businessId: "salon",
        name: "Cera Matte",
        price: 12500.5,
        stock: 5,
        deletedAt: null,
      },
      {
        id: "prod-b",
        businessId: "salon",
        name: "Shampoo",
        price: 8900,
        stock: 3,
        deletedAt: null,
      },
    ]);
    const service = new ProductsService(prisma as unknown as PrismaService);

    const cartLines = await service.registerCart(assignedEmployee, {
      businessId: "salon",
      items: [
        { productId: "prod-a", quantity: 2 },
        { productId: "prod-b", quantity: 1 },
      ],
      paymentMethod: "tarjeta",
      clientName: "Lucas",
      // Extra fields simulating tampered browser amounts must be ignored.
      ...({ unitPrice: 1, total: 1 } as object),
    });

    expect(cartLines).toHaveLength(2);
    expect(cartLines[0].receiptId).toBe(cartLines[1].receiptId);
    expect(cartLines).toEqual([
      expect.objectContaining({
        productId: "prod-a",
        quantity: 2,
        unitPrice: 12500.5,
        total: 25001,
        paymentMethod: "tarjeta",
      }),
      expect.objectContaining({
        productId: "prod-b",
        quantity: 1,
        unitPrice: 8900,
        total: 8900,
        paymentMethod: "tarjeta",
      }),
    ]);
    expect(getProducts().map((product) => [product.id, product.stock])).toEqual([
      ["prod-a", 3],
      ["prod-b", 2],
    ]);

    const singleLine = await service.registerSale(assignedEmployee, {
      businessId: "salon",
      employeeId: "emp-1",
      productId: "prod-b",
      quantity: 2,
      unitPrice: 0,
      total: 0,
      paymentMethod: "efectivo",
    });

    expect(singleLine).toMatchObject({
      productId: "prod-b",
      quantity: 2,
      unitPrice: 8900,
      total: 17800,
    });
    expect(getSales()).toHaveLength(3);
  });

  it("rolls back the entire cart when any item has insufficient stock", async () => {
    const { prisma, getProducts, getSales } = createTransactionalDb([
      {
        id: "prod-a",
        businessId: "salon",
        name: "Cera Matte",
        price: 12500,
        stock: 4,
        deletedAt: null,
      },
      {
        id: "prod-b",
        businessId: "salon",
        name: "Aceite Barba",
        price: 9500,
        stock: 1,
        deletedAt: null,
      },
    ]);
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(
      service.registerCart(assignedEmployee, {
        businessId: "salon",
        items: [
          { productId: "prod-a", quantity: 2 },
          { productId: "prod-b", quantity: 2 },
        ],
        paymentMethod: "transferencia",
      }),
    ).rejects.toThrow(ConflictException);

    expect(getProducts().map((product) => [product.id, product.stock])).toEqual([
      ["prod-a", 4],
      ["prod-b", 1],
    ]);
    expect(getSales()).toHaveLength(0);
  });

  it("rejects the losing concurrent sale on the last unit when updateMany returns count 0", async () => {
    let availableStock = 1;
    const createSale = jest.fn(({ data }) => ({ id: "sale-winner", ...data }));
    const updateMany = jest.fn(() => {
      if (availableStock < 1) return { count: 0 };
      availableStock -= 1;
      return { count: 1 };
    });

    const tx = {
      employee: { findFirst: jest.fn().mockResolvedValue({ id: "emp-1" }) },
      product: {
        updateMany,
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: "prod-last",
          name: "Pomada Única",
          price: 15000,
          stock: 0,
        }),
      },
      productSale: { create: createSale },
    };
    const prisma = {
      employee: { findFirst: jest.fn().mockResolvedValue({ id: "emp-1" }) },
      $transaction: jest.fn((run: (client: typeof tx) => Promise<unknown>) => run(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);
    const request = {
      businessId: "salon",
      items: [{ productId: "prod-last", quantity: 1 }],
      paymentMethod: "efectivo",
    };

    const [first, second] = await Promise.allSettled([
      service.registerCart(assignedEmployee, request),
      service.registerCart(assignedEmployee, request),
    ]);

    expect(first.status).toBe("fulfilled");
    expect(second.status).toBe("rejected");
    if (second.status === "rejected") {
      expect(second.reason).toBeInstanceOf(ConflictException);
    }
    expect(availableStock).toBe(0);
    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(createSale).toHaveBeenCalledTimes(1);
  });

  it("blocks employees from creating, editing, archiving or deleting product stock", async () => {
    const { prisma } = createTransactionalDb([
      {
        id: "prod-a",
        businessId: "salon",
        name: "Cera Matte",
        price: 12500,
        stock: 4,
        deletedAt: null,
      },
    ]);
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(
      service.create(assignedEmployee.uid, {
        businessId: "salon",
        name: "Nuevo",
        price: 5000,
        stock: 10,
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.update(assignedEmployee.uid, "prod-a", { stock: 99 })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.setTrashed(assignedEmployee.uid, "prod-a", true)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.remove(assignedEmployee.uid, "prod-a")).rejects.toThrow(
      ForbiddenException,
    );

    expect(prisma.product.create).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
    expect(prisma.product.delete).not.toHaveBeenCalled();
  });
});
