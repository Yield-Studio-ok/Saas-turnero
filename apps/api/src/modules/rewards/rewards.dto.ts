import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class RewardDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @Matches(/\S/) @MaxLength(120) name: string;
  @IsInt() @Min(1) @Max(1000000) cost: number;
  @IsBoolean() active: boolean;
}

export class RewardProgramDto {
  @IsBoolean() loyaltyActive: boolean;
  @IsInt() @Min(0) @Max(1000000) visitPoints: number;
  @IsInt() @Min(0) @Max(1000000) reviewPoints: number;
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RewardDto)
  rewards: RewardDto[];
}
