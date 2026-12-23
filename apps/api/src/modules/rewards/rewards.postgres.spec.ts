import { randomUUID } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { bookingDayOfWeek } from "../../utils/availability.engine";
import { AppointmentsService } from "../appointments/appointments.service";
import { ReviewsService } from "../reviews/reviews.service";
import { RewardsService } from "./rewards.service";

function mondayOffset(weeks: number, from = new Date()): string {
  const daysSinceMonday = (from.getUTCDay() + 6) % 7;
  const mondayMs =
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() - daysSinceMonday) +
    weeks * 7 * 86_400_000;
  return new Date(mondayMs).toISOString().slice(0, 10);
}

// Use a migrated, isolated PostgreSQL database. No shared database is picked up implicitly.
jest.setTimeout(60000);
const url = process.env.REWARDS_TEST_DATABASE_URL;
(url ? describe : describe.skip)("TURN-137 local rewards (PostgreSQL)", () => {
  const db = new PrismaService({ datasourceUrl: url });
  const bookings = new AppointmentsService(db);
  const reviews = new ReviewsService(db);
  const rewards = new RewardsService(db);
  const owner = { uid: randomUUID(), role: "owner", email: `${randomUUID()}@fixture.test` };
  const otherOwner = { ...owner, uid: randomUUID(), email: `${randomUUID()}@fixture.test` };
  const customer = { uid: randomUUID(), role: "user", email: `${randomUUID()}@fixture.test` };
  const secondCustomer = { ...customer, uid: randomUUID() };
  const businessId = randomUUID();
  const otherBusiness = randomUUID();
  const employeeIds = [randomUUID(), randomUUID()];
  const serviceId = randomUUID();
  const pastDate = mondayOffset(-2);
  const futureDate = mondayOffset(2);
  let rewardId: string;

  const booking = (
    startTime: string,
    endTime: string,
    date = futureDate,
    employeeId = employeeIds[0],
  ) => ({
    businessId,
    employeeId,
    serviceId,
    date,
    startTime,
    endTime,
    customerName: "Cliente",
    customerEmail: customer.email,
  });

  beforeAll(async () => {
    expect(bookingDayOfWeek(pastDate)).toBe(1);
    expect(bookingDayOfWeek(futureDate)).toBe(1);
    for (const user of [owner, otherOwner]) {
      await db.user.create({ data: { id: user.uid, email: user.email, role: "owner" } });
    }
    await db.business.create({ data: { id: businessId, name: "Local A", ownerId: owner.uid } });
    await db.business.create({
      data: { id: otherBusiness, name: "Local B", ownerId: otherOwner.uid },
    });
    await db.service.create({
      data: { id: serviceId, name: "Corte", price: 25, duration: 30, businessId },
    });
    for (const id of employeeIds) {
      await db.employee.create({ data: { id, businessId, name: "Profesional" } });
      await db.schedule.create({
        data: { employeeId: id, businessId, dayOfWeek: 1, startTime: "09:00", endTime: "18:00" },
      });
    }
    const saved = await rewards.save(businessId, owner, {
      loyaltyActive: true,
      visitPoints: 7,
      reviewPoints: 3,
      rewards: [
        { name: "Tratamiento", cost: 10, active: true },
        { name: "Descuento", cost: 5, active: false },
      ],
    });
    rewardId = saved.rewards.find((r) => r.active)!.id;
  });

  afterAll(async () => {
    await db.business.deleteMany({ where: { id: { in: [businessId, otherBusiness] } } });
    await db.user.deleteMany({ where: { id: { in: [owner.uid, otherOwner.uid] } } });
    await db.$disconnect();
  });

  it("only publishes active benefits and restricts owner changes", async () => {
    expect((await rewards.publicProgram(businessId)).rewards.map((r) => r.id)).toEqual([rewardId]);
    expect((await rewards.ownerProgram(businessId, owner)).rewards).toHaveLength(2);
    await expect(rewards.ownerProgram(businessId, otherOwner)).rejects.toMatchObject({
      status: 403,
    });
    await expect(rewards.myBalance(businessId, owner)).rejects.toMatchObject({ status: 403 });
  });

  it("credits a completed visit and linked one-star review once, atomically redeems and refunds", async () => {
    const visit = await bookings.createAppointment(
      booking("09:00", "09:30", pastDate),
      customer.uid,
    );
    const review = { businessId, appointmentId: visit.id, rating: 1 };
    await expect(reviews.create(review, customer)).rejects.toMatchObject({ status: 400 });
    await Promise.all(
      [1, 2].map(() =>
        bookings.completeAppointment(owner, visit.id, {
          status: "completed",
          paidAmount: 1500,
          actualPaymentMethod: "cash",
        }),
      ),
    );
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 7 });
    await expect(reviews.create(review, secondCustomer)).rejects.toMatchObject({ status: 403 });
    await expect(
      reviews.create({ ...review, businessId: otherBusiness }, customer),
    ).rejects.toMatchObject({ status: 403 });
    const twice = await Promise.allSettled([
      reviews.create(review, customer),
      reviews.create(review, customer),
    ]);
    expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 10 });
    expect(await rewards.myBalance(otherBusiness, customer)).toEqual({ points: 0 });
    expect(await rewards.myBalance(businessId, secondCustomer)).toEqual({ points: 0 });

    const offer = { ...booking("10:00", "10:30"), rewardId, quotedRewardCost: 10 };
    await expect(bookings.createAppointment(offer, secondCustomer.uid)).rejects.toMatchObject({
      status: 422,
    });
    await expect(
      bookings.createAppointment({ ...offer, quotedRewardCost: 6 }, customer.uid),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      bookings.createAppointment(
        { ...offer, date: pastDate, startTime: "09:00", endTime: "09:30" },
        customer.uid,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 10 });

    // Model a persistence failure after the conditional debit by failing appointment creation
    // inside the real interactive transaction; PostgreSQL must roll the earlier update back.
    const failingClient = db.$extends({
      query: {
        appointment: {
          create() {
            throw new Error("fixture insert failure");
          },
        },
      },
    });
    const failingBooking = new AppointmentsService(failingClient as unknown as PrismaService);
    await expect(failingBooking.createAppointment(offer, customer.uid)).rejects.toThrow(
      "fixture insert failure",
    );
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 10 });

    const race = await Promise.allSettled(
      employeeIds.map((employeeId) =>
        bookings.createAppointment({ ...offer, employeeId }, customer.uid),
      ),
    );
    const winners = race.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    expect(winners).toHaveLength(1);
    expect(await db.appointment.count({ where: { businessId, startTime: "10:00" } })).toBe(1);
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 0 });
    const redeemed = winners[0];
    expect(redeemed.redeemedRewardName).toBe("Tratamiento");

    await expect(
      bookings.reschedule(owner, redeemed.id, {
        date: futureDate,
        startTime: "11:00",
        endTime: "11:30",
      }),
    ).resolves.toMatchObject({
      id: redeemed.id,
      redeemedRewardId: rewardId,
      redeemedPoints: 10,
    });
    await rewards.save(businessId, owner, {
      loyaltyActive: false,
      visitPoints: 0,
      reviewPoints: 0,
      rewards: [],
    });
    await Promise.all([1, 2].map(() => bookings.cancelAppointment(owner, redeemed.id)));
    expect(await rewards.myBalance(businessId, customer)).toEqual({ points: 10 });
    const movements = await db.rewardMovement.findMany({
      where: { businessId, accountId: customer.uid },
      orderBy: { kind: "asc" },
      select: { kind: true, points: true },
    });
    expect(movements).toEqual([
      { kind: "redemption", points: -10 },
      { kind: "refund", points: 10 },
      { kind: "reviewPoints", points: 3 },
      { kind: "visitPoints", points: 7 },
    ]);
  });
});
