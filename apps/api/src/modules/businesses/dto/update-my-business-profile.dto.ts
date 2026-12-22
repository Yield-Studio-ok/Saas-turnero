import { Type } from "class-transformer";
import {
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";

class BookingThemeDto {
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(2048)
  logoUrl?: string;

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(2048)
  bannerUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  slogan?: string;

  @IsOptional()
  @Matches(/^#[0-9a-f]{6}$/i)
  primaryColor?: string;

  @IsOptional()
  @Matches(/^#[0-9a-f]{6}$/i)
  backgroundColor?: string | null;

  @IsOptional()
  @IsIn(["light", "dark"])
  themeMode?: "light" | "dark";
}

export class UpdateMyBusinessProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  openingTime?: string;

  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  closingTime?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => BookingThemeDto)
  bookingTheme?: BookingThemeDto;
}
