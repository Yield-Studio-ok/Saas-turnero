import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { ReviewsService } from "./reviews.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

jest.mock("../rewards/rewards.service", () => ({
  awardPoints: jest.fn().mockResolvedValue(25),
}));

import { awardPoints } from "../rewards/rewards.service";

const customer: AuthUser = {
  uid: "cust-1",
  email: "cliente@salon.test",
  role: "user",
};

describe("ReviewsService (TURN-148)", () => {
  let service: ReviewsService;
  let prisma: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "appt-1" }]),
      $transaction: jest.fn().mockImplementation(async (cb) => cb(prisma)),
      appointment: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({ id: "user-db-1" }),
      },
      review: {
        create: jest.fn().mockImplementation(({ data }) => ({ id: "rev-1", ...data })),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [ReviewsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<ReviewsService>(ReviewsService);
  });

  it("rechaza crear reseña sin appointmentId (aplica a POST /reviews y POST /reviews/appointment)", async () => {
    await expect(
      service.create({ businessId: "biz-1", rating: 5, comment: "Genial" } as any, customer),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.review.create).not.toHaveBeenCalled();
  });

  it("rechaza reseñar un turno futuro aunque esté marcado como completed", async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      status: "completed",
      date: "2099-05-01",
      endTime: "18:00",
      review: null,
    });

    await expect(
      service.create(
        { businessId: "biz-1", appointmentId: "appt-future", rating: 5, comment: "Antes" },
        customer,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.review.create).not.toHaveBeenCalled();
  });

  it("rechaza reseñar un turno cancelado", async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      status: "cancelled",
      date: "2026-01-10",
      endTime: "10:00",
      review: null,
    });

    await expect(
      service.create({ businessId: "biz-1", appointmentId: "appt-cancelled", rating: 4 }, customer),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.review.create).not.toHaveBeenCalled();
  });

  it("rechaza reseñar un turno que no pertenece al titular o al local", async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);

    await expect(
      service.create({ businessId: "biz-1", appointmentId: "appt-other", rating: 5 }, customer),
    ).rejects.toThrow(ForbiddenException);
  });

  it("rechaza una segunda reseña sobre el mismo turno", async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      status: "completed",
      date: "2026-01-10",
      endTime: "10:00",
      review: { id: "rev-existing" },
    });

    await expect(
      service.create({ businessId: "biz-1", appointmentId: "appt-dup", rating: 5 }, customer),
    ).rejects.toThrow(ConflictException);
    expect(awardPoints).not.toHaveBeenCalled();
  });

  it("permite reseñar una visita completada pasada y otorga el extra de puntos una sola vez", async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      status: "completed",
      date: "2026-01-10",
      endTime: "10:00",
      review: null,
    });

    const result = await service.create(
      { businessId: "biz-basic", appointmentId: "appt-done", rating: 5, comment: "Impecable" },
      customer,
    );

    expect(result).toMatchObject({
      id: "rev-1",
      businessId: "biz-basic",
      appointmentId: "appt-done",
      rating: 5,
      awardedPoints: 25,
    });
    expect(awardPoints).toHaveBeenCalledTimes(1);
    expect(awardPoints).toHaveBeenCalledWith(
      prisma,
      "biz-basic",
      "cust-1",
      "appt-done",
      "reviewPoints",
    );
  });

  it("getEligible filtra por visitas completadas ya finalizadas y sin reseña previa", async () => {
    await service.getEligible(customer, "biz-basic");
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: "biz-basic",
          customerAccountId: "cust-1",
          review: { is: null },
        }),
      }),
    );
  });
});
