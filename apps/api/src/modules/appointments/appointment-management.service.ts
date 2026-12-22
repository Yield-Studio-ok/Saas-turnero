import { createHmac } from "node:crypto";
import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { normalizeWhatsAppPhone } from "./appointment-notification-queue";
import type { AuthUser } from "../auth/auth.types";
import { AppointmentsService, type AppointmentManagementAccess } from "./appointments.service";

const audience = "appointment-management";
const linkExpirySeconds = 30 * 24 * 60 * 60;

@Injectable()
export class AppointmentManagementService {
  private readonly jwt: JwtService;

  constructor(
    config: ConfigService,
    private readonly appointments: AppointmentsService,
  ) {
    const secret = createHmac("sha256", config.getOrThrow<string>("JWT_SECRET"))
      .update(audience)
      .digest("hex");
    this.jwt = new JwtService({
      secret,
      signOptions: { audience, expiresIn: linkExpirySeconds },
      verifyOptions: { audience, algorithms: ["HS256"] },
    });
  }

  async prepareWhatsApp(user: AuthUser | undefined, id: string) {
    const appointment = await this.appointments.getAppointmentById(user, id);
    const access = { appointmentId: appointment.id, businessId: appointment.businessId };
    const details = await this.appointments.getManagedAppointment(access);
    if (!details.canManage) {
      throw new BadRequestException("El turno ya no se puede modificar.");
    }

    const phone = normalizeWhatsAppPhone(appointment.customerPhone);
    if (!phone) {
      throw new BadRequestException("El teléfono del cliente debe incluir el código de país.");
    }

    const date = new Intl.DateTimeFormat("es-AR", {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(new Date(`${details.date}T12:00:00Z`));
    const message = `Hola ${appointment.customerName}, te escribimos de ${details.business.name} por tu turno de ${details.service.name} del ${date} a las ${details.startTime}.`;
    return { token: this.sign(access), phone, message };
  }

  sign(access: AppointmentManagementAccess) {
    return this.jwt.sign(access);
  }

  access(token: string): AppointmentManagementAccess {
    try {
      const access = this.jwt.verify<AppointmentManagementAccess>(token);
      if (typeof access.appointmentId === "string" && typeof access.businessId === "string") {
        return { appointmentId: access.appointmentId, businessId: access.businessId };
      }
    } catch {
      // Invalid and expired links share the same response.
    }
    throw new ForbiddenException("El enlace es inválido o venció. Pedile uno nuevo al local.");
  }
}
