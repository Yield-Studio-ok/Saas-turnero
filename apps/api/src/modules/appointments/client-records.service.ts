import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService } from "./appointments.service";

const visitStatuses = ["completed", "completado", "completada", "finalizado", "finalizada"];
const salonClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Cordoba",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const noteFields = { id: true, text: true, authorName: true, createdAt: true } as const;

@Injectable()
export class ClientRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
  ) {}

  private async getScope(user: AuthUser | undefined, appointmentId: string) {
    if (!user || !["owner", "employee", "superadmin"].includes(user.role)) {
      throw new ForbiddenException("La ficha es interna del equipo del salón.");
    }
    const { businessId, customerAccountId, customerEmail, customerName } =
      await this.appointments.getAppointmentById(user, appointmentId);
    const email = customerEmail.trim().toLowerCase();
    const identifiableEmail =
      email.includes("@") &&
      email !== "guest@example.com" &&
      !email.endsWith("@notificaciones.local");
    let identity = `appointment:${appointmentId}`;
    let visits: Prisma.AppointmentWhereInput = { id: appointmentId };
    if (customerAccountId) {
      identity = `account:${customerAccountId}`;
      visits = { customerAccountId };
    } else if (identifiableEmail) {
      identity = `email:${email}`;
      visits = { customerAccountId: null, customerEmail: { equals: email, mode: "insensitive" } };
    }
    return {
      businessId,
      customerName,
      identity,
      visits,
      authorId: user.uid,
      authorName: user.name,
    };
  }

  async find(user: AuthUser | undefined, appointmentId: string) {
    const { businessId, customerName, identity, visits } = await this.getScope(user, appointmentId);
    const [date, time] = salonClock.format(new Date()).split(" ");
    const [history, notes] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where: {
          ...visits,
          businessId,
          employee: { businessId },
          service: { businessId },
          status: { in: visitStatuses, mode: "insensitive" },
          OR: [{ date: { lt: date } }, { date, endTime: { lte: time } }],
        },
        select: {
          id: true,
          date: true,
          startTime: true,
          employee: { select: { name: true } },
          service: { select: { name: true } },
        },
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
      }),
      this.prisma.clientWorkNote.findMany({
        where: { businessId, identity },
        select: noteFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);
    return { customerName, history, notes };
  }

  async add(user: AuthUser | undefined, appointmentId: string, text: string) {
    const { businessId, identity, authorId, authorName } = await this.getScope(user, appointmentId);
    const sanitized = text.trim();
    if (!sanitized) throw new BadRequestException("Escribí una nota de trabajo.");
    return this.prisma.clientWorkNote.create({
      data: { businessId, identity, authorId, authorName, text: sanitized },
      select: noteFields,
    });
  }
}
