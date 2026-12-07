import { ForbiddenException } from "@nestjs/common";
import { SubscriptionPlan } from "@prisma/client";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import type { PrismaService } from "../../prisma/prisma.service";
import type { FirebaseService } from "../auth/firebase.service";
import { BusinessesService } from "./businesses.service";
import { UpdateMyBusinessProfileDto } from "./dto/update-my-business-profile.dto";

function colorValidationErrors(backgroundColor: string | null) {
  return validate(
    plainToInstance(UpdateMyBusinessProfileDto, { bookingTheme: { backgroundColor } }),
  );
}

describe("business booking appearance", () => {
  const user = { uid: "owner", email: "owner@example.com", role: "owner", tenantId: "salon" };
  const logoUrl = "https://example.com/salon.png";

  function setup(plan: SubscriptionPlan) {
    let business = {
      id: "salon",
      name: "Mi salón",
      ownerId: user.uid,
      bookingTheme: { logoUrl, primaryColor: "#2563eb" },
      media: [],
      plan,
    };
    const update = jest.fn(({ data }) => {
      business = {
        ...business,
        ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
      };
      return business;
    });
    const findFirst = jest.fn(() => business);
    const service = new BusinessesService(
      { business: { update, findFirst } } as unknown as PrismaService,
      { isEnabled: () => false } as FirebaseService,
    );
    return { service, update };
  }

  it.each([SubscriptionPlan.PRO, SubscriptionPlan.PREMIUM])(
    "persists the %s appearance for the local booking profile and restores defaults",
    async (plan) => {
      const { service, update } = setup(plan);
      const colors = { backgroundColor: "#e9c8ae", primaryColor: "#191c30" };
      await service.updateMyProfile(user, { bookingTheme: colors });

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "salon" },
          data: expect.objectContaining({ bookingTheme: { logoUrl, ...colors } }),
        }),
      );
      await expect(service.getPublicProfile("salon")).resolves.toMatchObject({
        bookingTheme: { logoUrl, ...colors },
      });

      const restored = { backgroundColor: null, primaryColor: "#2563eb" };
      await service.updateMyProfile(user, { bookingTheme: restored });
      await expect(service.getPublicProfile("salon")).resolves.toMatchObject({
        bookingTheme: { logoUrl, ...restored },
      });
    },
  );

  it("rejects unauthorized colors using the business plan", async () => {
    const { service, update } = setup(SubscriptionPlan.BASIC);
    await expect(
      service.updateMyProfile(
        { ...user, plan: "PREMIUM" },
        { bookingTheme: { backgroundColor: "#e9c8ae" } },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects CSS expressions while accepting hex colors and a reset", async () => {
    await expect(
      colorValidationErrors("url(https://example.com/background.png)"),
    ).resolves.not.toHaveLength(0);
    await expect(colorValidationErrors("#aBc123")).resolves.toHaveLength(0);
    await expect(colorValidationErrors(null)).resolves.toHaveLength(0);
  });
});
