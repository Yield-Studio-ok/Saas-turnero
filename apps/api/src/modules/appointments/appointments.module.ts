import { Module } from "@nestjs/common";
import { AppointmentsService } from "./appointments.service";
import { AppointmentsController } from "./appointments.controller";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";

import { RewardsController } from "../rewards/rewards.controller";
import { RewardsService } from "../rewards/rewards.service";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AppointmentsController, RewardsController],
  providers: [AppointmentsService, RewardsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
