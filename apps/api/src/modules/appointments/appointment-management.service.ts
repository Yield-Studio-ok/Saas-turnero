import { createHmac } from "node:crypto";
import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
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

    const phone = appointment.customerPhone
      ?.trim()
      .replace(/[\s().-]/g, "")
      .replace(/^00/, "+");
    // The wa.me path requires an international number, without its leading plus.
    if (!phone || !/^(?:\+[1-9]\d{7,14}|54\d{10,11})$/.test(phone)) {
      throw new BadRequestException("El teléfono del cliente debe incluir el código de país.");
    }

    const date = new Intl.DateTimeFormat("es-AR", {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(new Date(`${details.date}T12:00:00Z`));
    const message = `Hola ${appointment.customerName}, te escribimos de ${details.business.name} por tu turno de ${details.service.name} del ${date} a las ${details.startTime}.`;
    return { token: this.jwt.sign(access), phone: phone.replace(/^\+/, ""), message };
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
