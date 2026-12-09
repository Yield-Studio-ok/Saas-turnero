import { Module } from "@nestjs/common";
import { AppointmentsService } from "./appointments.service";
import { ClientRecordsController } from "./client-records.controller";
import { ClientRecordsService } from "./client-records.service";
import { AppointmentsController } from "./appointments.controller";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";

import { RewardsController } from "../rewards/rewards.controller";
import { RewardsService } from "../rewards/rewards.service";

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AppointmentsController, RewardsController, ClientRecordsController],
  providers: [AppointmentsService, RewardsService, ClientRecordsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
