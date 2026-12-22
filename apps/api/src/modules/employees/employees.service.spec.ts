import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { AuthUser } from "../auth/auth.types";
import { EmployeesService } from "./employees.service";

const owner: AuthUser = {
  uid: "owner-1",
  email: "owner@salon.test",
  role: "owner",
  tenantId: "biz-1",
};

const superadmin: AuthUser = {
  uid: "admin-1",
  email: "admin@platform.test",
  role: "superadmin",
};

const employeeUser: AuthUser = {
  uid: "emp-user-1",
  email: "sofia@salon.test",
  role: "employee",
  tenantId: "biz-1",
  employeeId: "emp-1",
};

const otherOwner: AuthUser = {
  uid: "owner-2",
  email: "other@salon.test",
  role: "owner",
  tenantId: "biz-2",
};

describe("EmployeesService - EmployeeService configuration (TURN-140)", () => {
  let service: EmployeesService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      business: {
        findUnique: jest.fn().mockResolvedValue({
          id: "biz-1",
          ownerId: "owner-1",
          owner: { firebaseUid: "owner-1" },
        }),
      },
      employee: {
        findUnique: jest.fn().mockResolvedValue({ id: "emp-1", businessId: "biz-1" }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      service: {
        findMany: jest.fn().mockResolvedValue([{ id: "srv-color" }]),
      },
      employeeService: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "es-1",
            businessId: "biz-1",
            employeeId: "emp-1",
            serviceId: "srv-color",
            customDuration: 90,
            customPrice: 25000,
            isActive: true,
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
    };

    service = new EmployeesService(mockPrisma, {
      prepareEmployeeInvitation: jest.fn(),
    } as any);
  });

  it("allows business owner to configure custom duration, price, and active flag per service", async () => {
    const result = await service.updateEmployeeServices(owner, "emp-1", {
      assignments: [
        {
          serviceId: "srv-color",
          isActive: true,
          customDuration: 90,
          customPrice: 25000,
        },
      ],
    });

    expect(mockPrisma.employeeService.updateMany).toHaveBeenCalledWith({
      where: {
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: { notIn: ["srv-color"] },
      },
      data: { isActive: false },
    });
    expect(mockPrisma.employeeService.upsert).toHaveBeenCalledWith({
      where: { employeeId_serviceId: { employeeId: "emp-1", serviceId: "srv-color" } },
      create: {
        businessId: "biz-1",
        employeeId: "emp-1",
        serviceId: "srv-color",
        customDuration: 90,
        customPrice: 25000,
        isActive: true,
      },
      update: {
        businessId: "biz-1",
        customDuration: 90,
        customPrice: 25000,
        isActive: true,
      },
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      serviceId: "srv-color",
      customDuration: 90,
      customPrice: 25000,
      isActive: true,
    });
  });

  it("allows superadmin to manage assignments for any business", async () => {
    await expect(service.getEmployeeServices(superadmin, "emp-1")).resolves.toHaveLength(1);
  });

  it("forbids employees, customers, and owners of another business from configuring assignments", async () => {
    await expect(
      service.updateEmployeeServices(employeeUser, "emp-1", { assignments: [] }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.updateEmployeeServices(
        { uid: "cust-1", email: "c@mail.test", role: "user" },
        "emp-1",
        { assignments: [] },
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.updateEmployeeServices(otherOwner, "emp-1", { assignments: [] }),
    ).rejects.toThrow(ForbiddenException);
    expect(mockPrisma.employeeService.upsert).not.toHaveBeenCalled();
  });

  it("rejects duplicate serviceIds or services outside the employee business", async () => {
    await expect(
      service.updateEmployeeServices(owner, "emp-1", {
        assignments: [
          { serviceId: "srv-color", isActive: true },
          { serviceId: "srv-color", isActive: false },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findMany.mockResolvedValue([]);
    await expect(
      service.updateEmployeeServices(owner, "emp-1", {
        assignments: [{ serviceId: "srv-other-biz", isActive: true }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.employeeService.upsert).not.toHaveBeenCalled();
  });

  it("throws NotFoundException when employee does not exist", async () => {
    mockPrisma.employee.findUnique.mockResolvedValue(null);
    await expect(service.getEmployeeServices(owner, "missing-emp")).rejects.toThrow(
      NotFoundException,
    );
  });

  it("returns active employeeServices overrides in public employee listing", async () => {
    await service.findPublicByBusiness("biz-1");
    expect(mockPrisma.employee.findMany).toHaveBeenCalledWith({
      where: { businessId: "biz-1" },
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
  });
});
