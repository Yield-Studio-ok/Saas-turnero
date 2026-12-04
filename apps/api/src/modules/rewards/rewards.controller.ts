import { Body, Controller, Get, Param, Put, Req } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/public.decorator";
import { RewardsService } from "./rewards.service";
import { RewardProgramDto } from "./rewards.dto";

@Controller("businesses/:businessId/rewards")
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Public()
  @Get()
  program(@Param("businessId") id: string) {
    return this.rewards.publicProgram(id);
  }

  @Get("balance")
  balance(@Param("businessId") id: string, @Req() req: Request) {
    return this.rewards.myBalance(id, req.user);
  }

  @Get("manage")
  manage(@Param("businessId") id: string, @Req() req: Request) {
    return this.rewards.ownerProgram(id, req.user);
  }

  @Put("manage")
  save(@Param("businessId") id: string, @Req() req: Request, @Body() dto: RewardProgramDto) {
    return this.rewards.save(id, req.user, dto);
  }
}
