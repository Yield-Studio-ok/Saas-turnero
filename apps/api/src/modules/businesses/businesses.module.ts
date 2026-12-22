import { Module } from "@nestjs/common";
import { BusinessesController } from "./businesses.controller";
import { BusinessesService } from "./businesses.service";
import { FinanceController } from "./finance.controller";
import { FinanceService } from "./finance.service";
import { AuthModule } from "../auth/auth.module";

@Module({
  imports: [AuthModule],
  controllers: [BusinessesController, FinanceController],
  providers: [BusinessesService, FinanceService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
