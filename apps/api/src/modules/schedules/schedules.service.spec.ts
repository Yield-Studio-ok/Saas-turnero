import { BadRequestException, ForbiddenException } from "@nestjs/common";
import type { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import { SchedulesService } from "./schedules.service";

describe("weekly schedules and salon hours", () => {
  it("lets an employee set their hours and the owner extend them within salon hours", async () => {
    const owner: AuthUser = { uid: "owner", email: "owner@example.com", role: "owner" };
    const employee: AuthUser = {
      uid: "employee-user",
      role: "employee",
      tenantId: "salon",
      employeeId: "professional",
      email: "employee@example.com",
    };
    const schedule = {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    };
    const db = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "professional" }]),
      business: {
        findFirst: jest.fn().mockResolvedValue({ id: "salon" }),
        findUnique: jest.fn().mockResolvedValue({ openingTime: "10:00", closingTime: "23:00" }),
      },
      employee: { findMany: jest.fn().mockResolvedValue([{ id: "professional" }]) },
      schedule,
    };
    const prisma = { ...db, $transaction: jest.fn((run) => run(db)) };
    const service = new SchedulesService(prisma as unknown as PrismaService);
    const regular = { dayOfWeek: 1, startTime: "14:00", endTime: "21:00" };
    const replace = (user: AuthUser, employeeId: string, endTime: string) =>
      service.replace(user, employeeId, { businessId: "salon", ranges: [{ ...regular, endTime }] });

    await replace(employee, "professional", "21:00");
    await replace(owner, "professional", "22:00");
    await expect(replace(owner, "professional", "23:30")).rejects.toThrow(BadRequestException);
    await expect(replace(employee, "other-professional", "22:00")).rejects.toThrow(
      ForbiddenException,
    );
    expect(schedule.deleteMany).toHaveBeenCalledTimes(2);
    expect(schedule.createMany).toHaveBeenLastCalledWith({
      data: [{ ...regular, endTime: "22:00", businessId: "salon", employeeId: "professional" }],
    });
  });

  it("blocks unassigned employees from reading or modifying schedules and blocks", async () => {
    const unassigned: AuthUser = {
      uid: "staff-user",
      email: "staff@example.com",
      role: "employee",
    };
    const db = {
      employee: { findMany: jest.fn() },
      schedule: { findMany: jest.fn(), findUnique: jest.fn() },
      employeeBlock: {
        findMany: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({
          id: "block-1",
          businessId: "salon",
          employeeId: "professional",
        }),
      },
      $transaction: jest.fn(),
    };
    const service = new SchedulesService(db as unknown as PrismaService);

    await expect(service.findAllByBusiness(unassigned, "salon")).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.replace(unassigned, "professional", {
        businessId: "salon",
        ranges: [{ dayOfWeek: 1, startTime: "10:00", endTime: "18:00" }],
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.createBlock(unassigned, {
        businessId: "salon",
        employeeId: "professional",
        date: "2026-12-22",
        startTime: "12:00",
        endTime: "14:00",
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.getBlocks(unassigned)).rejects.toThrow(ForbiddenException);
    await expect(service.getBlocks(unassigned, "professional", "salon")).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.deleteBlock(unassigned, "block-1")).rejects.toThrow(ForbiddenException);
    expect(db.employee.findMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
