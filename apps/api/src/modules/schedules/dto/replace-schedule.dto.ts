import { Type } from "class-transformer";
import { IsArray, IsNotEmpty, IsString, ValidateNested } from "class-validator";
import { ApiProperty, OmitType } from "@nestjs/swagger";
import { CreateScheduleDto } from "./create-schedule.dto";

export class WeeklyScheduleRangeDto extends OmitType(CreateScheduleDto, [
  "businessId",
  "employeeId",
] as const) {}

export class ReplaceScheduleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  businessId: string;

  @ApiProperty({ type: [WeeklyScheduleRangeDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeeklyScheduleRangeDto)
  ranges: WeeklyScheduleRangeDto[];
}
