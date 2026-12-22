import { Body, Controller, Get, Param, Post, Query, Req } from "@nestjs/common";
import { IsNumber, IsOptional, IsString, Length, MaxLength, Min, Max } from "class-validator";
import type { Request } from "express";
import { FinanceService } from "./finance.service";

class CreateExpenseDto {
  @IsString()
  @Length(1, 200)
  concept: string;

  @IsString()
  @Length(1, 100)
  category: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  amount: number;

  @IsString()
  @Length(10, 10)
  date: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

@Controller("businesses/:businessId/finance")
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  report(
    @Req() request: Request,
    @Param("businessId") businessId: string,
    @Query("from") from: string,
    @Query("to") to: string,
  ) {
    return this.finance.report(request.user, businessId, from, to);
  }

  @Post("expenses")
  createExpense(
    @Req() request: Request,
    @Param("businessId") businessId: string,
    @Body() expense: CreateExpenseDto,
  ) {
    return this.finance.createExpense(request.user, businessId, expense);
  }
}
