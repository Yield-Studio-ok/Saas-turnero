import { ForbiddenException } from "@nestjs/common";
import type { PrismaService } from "../../prisma/prisma.service";
import { ProductsService } from "./products.service";

describe("counter sales access", () => {
  it("denies unassigned employees access to counter stock and sales", async () => {
    const service = new ProductsService({} as PrismaService);
    const employee = { uid: "staff", email: "staff@ejemplo.com", role: "employee" };

    await expect(service.findCounterProducts(employee, "salon")).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getShiftSales(employee, "employee", "salon")).rejects.toThrow(
      ForbiddenException,
    );
  });
});
