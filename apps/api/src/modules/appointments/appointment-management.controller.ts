import { Body, Controller, Header, Param, Post, Req } from "@nestjs/common";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import type { Request } from "express";
import { Public } from "../auth/public.decorator";
import { AppointmentManagementService } from "./appointment-management.service";
import { AppointmentsService } from "./appointments.service";

class ManagementTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  token: string;
}

class ManagementDateDto extends ManagementTokenDto {
  @IsString()
  @MaxLength(10)
  date: string;
}

class ManagementRescheduleDto extends ManagementDateDto {
  @IsString()
  @MaxLength(5)
  startTime: string;

  @IsString()
  @MaxLength(5)
  endTime: string;
}

@Controller("appointment-management")
export class AppointmentManagementController {
  constructor(
    private readonly management: AppointmentManagementService,
    private readonly appointments: AppointmentsService,
  ) {}

  @Post(":id/whatsapp")
  @Header("Cache-Control", "no-store")
  prepareWhatsApp(@Req() request: Request, @Param("id") id: string) {
    return this.management.prepareWhatsApp(request.user, id);
  }

  @Public()
  @Post("details")
  @Header("Cache-Control", "no-store")
  details(@Body() { token }: ManagementTokenDto) {
    return this.appointments.getManagedAppointment(this.management.access(token));
  }

  @Public()
  @Post("slots")
  @Header("Cache-Control", "no-store")
  slots(@Body() { token, date }: ManagementDateDto) {
    return this.appointments.getManagedAppointmentSlots(this.management.access(token), date);
  }

  @Public()
  @Post("reschedule")
  @Header("Cache-Control", "no-store")
  async reschedule(@Body() { token, ...slot }: ManagementRescheduleDto) {
    const access = this.management.access(token);
    await this.appointments.reschedule(access, access.appointmentId, slot);
    return this.appointments.getManagedAppointment(access);
  }

  @Public()
  @Post("cancel")
  @Header("Cache-Control", "no-store")
  async cancel(@Body() { token }: ManagementTokenDto) {
    const access = this.management.access(token);
    await this.appointments.cancelAppointment(
      access,
      access.appointmentId,
      "Cancelado por el cliente",
    );
    return this.appointments.getManagedAppointment(access);
  }
}
