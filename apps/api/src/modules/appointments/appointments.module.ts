import { Module } from "@nestjs/common";
import { AppointmentsService } from "./appointments.service";
import { AppointmentsController } from "./appointments.controller";
import { AppointmentManagementController } from "./appointment-management.controller";
import { AppointmentNotificationsService } from "./appointment-notifications.service";
import { AppointmentManagementService } from "./appointment-management.service";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";

import { RewardsController } from "../rewards/rewards.controller";
import { RewardsService } from "../rewards/rewards.service";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AppointmentsController, AppointmentManagementController, RewardsController],
  providers: [
    AppointmentsService,
    AppointmentManagementService,
    AppointmentNotificationsService,
    RewardsService,
  ],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
