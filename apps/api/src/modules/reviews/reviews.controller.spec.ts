import { Test, TestingModule } from "@nestjs/testing";
import type { Request } from "express";
import { ReviewsController } from "./reviews.controller";
import { ReviewsService } from "./reviews.service";

describe("ReviewsController (TURN-148)", () => {
  let controller: ReviewsController;
  let reviewsService: { create: jest.Mock; getEligible: jest.Mock; findAllByBusiness: jest.Mock };

  beforeEach(async () => {
    reviewsService = {
      create: jest.fn().mockResolvedValue({ id: "rev-1", awardedPoints: 10 }),
      getEligible: jest.fn().mockResolvedValue([]),
      findAllByBusiness: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReviewsController],
      providers: [{ provide: ReviewsService, useValue: reviewsService }],
    }).compile();

    controller = module.get<ReviewsController>(ReviewsController);
  });

  it("enruta POST /reviews y POST /reviews/appointment con la misma validación de titular y visita", async () => {
    const req = { user: { uid: "cust-1", email: "c@test.com", role: "user" } } as Request;
    const dto = { businessId: "biz-1", appointmentId: "appt-1", rating: 5, comment: "Muy bueno" };

    await controller.create(req, dto);
    await controller.createLinked(req, dto);

    expect(reviewsService.create).toHaveBeenNthCalledWith(1, dto, req.user);
    expect(reviewsService.create).toHaveBeenNthCalledWith(2, dto, req.user);
  });
});
