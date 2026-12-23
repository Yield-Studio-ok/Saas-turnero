import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";
import { bookingDayOfWeek } from "../../utils/availability.engine";
import { AppointmentManagementController } from "./appointment-management.controller";
import { AppointmentManagementService } from "./appointment-management.service";
import { AppointmentNotificationsService } from "./appointment-notifications.service";
import { AppointmentsService } from "./appointments.service";

jest.setTimeout(60000);
const url = process.env.APPOINTMENT_TEST_DATABASE_URL;
(url ? describe : describe.skip)(
  "appointment management and WhatsApp (isolated PostgreSQL)",
  () => {
    const db = new PrismaService({ datasourceUrl: url });
    const appointments = new AppointmentsService(db);
    const config = new ConfigService({ JWT_SECRET: "appointment-test-only" });
    const links = new AppointmentManagementService(config, appointments);
    const management = new AppointmentManagementController(links, appointments);
    const owner = { uid: randomUUID(), role: "owner", email: `${randomUUID()}@fixture.test` };
    const tenant = randomUUID();
    const employeeId = randomUUID();
    const serviceId = randomUUID();
    const customer = { id: randomUUID(), email: `${randomUUID()}@fixture.test` };
    const day = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

    async function book(startTime: string, endTime: string, whatsappOptIn = false) {
      return appointments.createAppointment(
        {
          businessId: tenant,
          employeeId,
          serviceId,
          date: day,
          startTime,
          endTime,
          whatsappOptIn,
          customerName: "Inés Muñoz",
          customerEmail: customer.email,
          customerPhone: "+54 9 351 555 1234",
        },
        customer.id,
      );
    }

    beforeAll(async () => {
      await db.user.createMany({
        data: [{ id: owner.uid, email: owner.email, role: owner.role }, customer],
      });
      await db.business.create({ data: { id: tenant, name: "Salón Ejemplo", ownerId: owner.uid } });
      await db.service.create({
        data: { id: serviceId, businessId: tenant, name: "Corte", duration: 30, price: 100 },
      });
      await db.employee.create({ data: { id: employeeId, businessId: tenant, name: "Ana" } });
      await db.schedule.create({
        data: {
          businessId: tenant,
          employeeId,
          dayOfWeek: bookingDayOfWeek(day),
          startTime: "09:00",
          endTime: "18:00",
        },
      });
    });

    afterAll(async () => {
      await db.business.deleteMany({ where: { id: tenant } });
      await db.user.deleteMany({ where: { id: { in: [owner.uid, customer.id] } } });
      await db.$disconnect();
    });

    it("authorizes the proper appointment and preserves its slot on a failed reschedule", async () => {
      const left = await book("09:00", "09:30");
      const target = await book("09:30", "10:00");
      const right = await book("10:00", "10:30");
      const following = await book("11:00", "11:30");
      await expect(
        links.prepareWhatsApp({ ...owner, uid: randomUUID() }, target.id),
      ).rejects.toMatchObject({ status: 403 });
      const draft = await links.prepareWhatsApp(owner, target.id);
      expect(draft).toMatchObject({
        phone: "5493515551234",
        message: expect.stringContaining("Salón Ejemplo"),
      });
      expect(draft.message).toContain("Inés Muñoz");
      expect(draft.message).toContain("09:30");

      const badToken = `${draft.token.slice(0, -4)}aaaa`;
      expect(() => management.details({ token: badToken })).toThrow("venció");
      const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 86_400_000);
      try {
        expect(() => management.details({ token: draft.token })).toThrow("venció");
      } finally {
        clock.mockRestore();
      }

      const { token } = draft;
      expect(await management.details({ token })).toMatchObject({
        startTime: "09:30",
        canManage: true,
      });
      await expect(
        management.reschedule({ token, date: day, startTime: "10:00", endTime: "10:30" }),
      ).rejects.toMatchObject({ status: 409 });
      expect(await management.details({ token })).toMatchObject({ startTime: "09:30" });
      expect(await db.appointment.findUnique({ where: { id: target.id } })).toMatchObject({
        startTime: "09:30",
      });

      expect(
        await management.reschedule({ token, date: day, startTime: "10:30", endTime: "11:00" }),
      ).toMatchObject({ startTime: "10:30" });
      const reception = await appointments.getAppointmentsByBusiness(owner, tenant, day);
      expect(reception.find(({ id }) => id === target.id)).toMatchObject({ startTime: "10:30" });

      // TURN-141: only the cancelled interval opens, even when cancellation is retried.
      const before = await appointments.getAvailableSlots(day, employeeId, serviceId);
      await Promise.all([management.cancel({ token }), management.cancel({ token })]);
      const after = await appointments.getAvailableSlots(day, employeeId, serviceId);
      expect(
        after.filter((slot) => !before.some((prior) => prior.startTime === slot.startTime)),
      ).toEqual([{ startTime: "10:30", endTime: "11:00" }]);
      expect(await management.details({ token })).toMatchObject({
        status: "cancelled",
        canManage: false,
      });
      const nextReception = await appointments.getAppointmentsByBusiness(owner, tenant, day);
      expect(nextReception.find(({ id }) => id === target.id)).toMatchObject({
        status: "cancelled",
      });
      expect(nextReception.find(({ id }) => id === left.id)).toMatchObject({ status: "confirmed" });
      expect(nextReception.find(({ id }) => id === right.id)).toMatchObject({
        status: "confirmed",
      });
      expect(nextReception.find(({ id }) => id === following.id)).toMatchObject({
        status: "confirmed",
      });
      expect(await db.user.findUnique({ where: { id: customer.id } })).toMatchObject({
        credits: 100,
      });
    });

    it("delivers confirmation and reminder through a simulated bridge without duplicate sends", async () => {
      await expect(
        appointments.createAppointment({
          businessId: tenant,
          employeeId,
          serviceId,
          date: day,
          startTime: "12:00",
          endTime: "12:30",
          customerName: "Fixture",
          customerEmail: customer.email,
          customerPhone: "3515551234",
          whatsappOptIn: true,
        }),
      ).rejects.toMatchObject({ status: 400 });
      const booked = await book("12:00", "12:30", true);
      const delivered = new Map<
        string,
        { kind: string; manageUrl: string; to: string; startTime: string }
      >();
      const requests: string[] = [];
      const server = createServer((request, response) => {
        let input = "";
        request.setEncoding("utf8");
        request.on("data", (chunk: string) => {
          input += chunk;
        });
        request.on("end", () => {
          const key = String(request.headers["idempotency-key"]);
          requests.push(key);
          if (!delivered.has(key)) delivered.set(key, JSON.parse(input));
          response.writeHead(requests.length === 1 ? 503 : 200).end();
        });
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      try {
        const gateway = new ConfigService({
          WHATSAPP_DELIVERY_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/send`,
          WHATSAPP_PUBLIC_WEB_URL: "https://turnero.example",
        });
        const worker = new AppointmentNotificationsService(db, links, gateway);
        const otherWorker = new AppointmentNotificationsService(db, links, gateway);
        const now = new Date();
        await Promise.all([worker.deliverPending(now), otherWorker.deliverPending(now)]);
        expect(requests).toHaveLength(1);
        await worker.deliverPending(new Date(now.getTime() + 120_000));
        expect(requests).toEqual([requests[0], requests[0]]);
        expect(delivered.size).toBe(1);
        const token = new URL(delivered.get(requests[0])!.manageUrl).hash.slice(1);
        expect(links.access(token)).toMatchObject({ appointmentId: booked.id, businessId: tenant });

        await management.reschedule({ token, date: day, startTime: "13:00", endTime: "13:30" });
        const reminderAt = new Date(`${day}T13:00:00-03:00`).getTime() - 86_400_000;
        await worker.deliverPending(new Date(reminderAt - 60_000));
        expect(delivered.size).toBe(1);
        await worker.deliverPending(new Date(reminderAt + 60_000));
        await worker.deliverPending(new Date(reminderAt + 120_000));
        // Reminder Idempotency-Key includes date+startTime so rescheduled reminders get a distinct key.
        expect(requests[2]).toMatch(new RegExp(`:${day}T13:00$`));
        expect(delivered.size).toBe(2);
        expect([...delivered.values()]).toMatchObject([
          { kind: "confirmation", to: "5493515551234", startTime: "12:00" },
          { kind: "reminder", to: "5493515551234", startTime: "13:00" },
        ]);
        expect(
          await db.appointmentNotification.count({
            where: { appointmentId: booked.id, deliveryStatus: "delivered" },
          }),
        ).toBe(2);
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
      }
    });
  },
);
