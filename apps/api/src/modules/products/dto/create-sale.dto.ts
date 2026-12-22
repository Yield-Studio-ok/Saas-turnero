import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CreateProductSaleDto {
  @ApiProperty({ description: "ID of the product sold" })
  @IsString()
  @IsNotEmpty()
  productId: string;

  @ApiProperty({ description: "ID of the business where sale occurred" })
  @IsString()
  @IsNotEmpty()
  businessId: string;

  @ApiProperty({ description: "ID of the employee registering the sale" })
  @IsString()
  @IsNotEmpty()
  employeeId: string;

  @ApiPropertyOptional({ default: 1, description: "Quantity of items sold" })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  @IsOptional()
  quantity?: number;

  @ApiProperty({ description: "Unit price at the time of sale" })
  @IsNumber()
  @Min(0)
  unitPrice: number;

  @ApiProperty({ description: "Total amount of the sale" })
  @IsNumber()
  @Min(0)
  total: number;

  @ApiProperty({ description: "Payment method: cash, card, transfer", example: "cash" })
  @IsString()
  @IsIn(["cash", "card", "transfer", "efectivo", "tarjeta", "transferencia"])
  paymentMethod: string;

  @ApiPropertyOptional({ description: "Optional name of the customer" })
  @IsString()
  @IsOptional()
  clientName?: string;
}

class CounterSaleItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  quantity: number;
}

export class CreateCartSaleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  businessId: string;

  @ApiProperty({ type: [CounterSaleItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CounterSaleItemDto)
  items: CounterSaleItemDto[];

  @ApiProperty({ enum: ["efectivo", "tarjeta", "transferencia"] })
  @IsIn(["efectivo", "tarjeta", "transferencia"])
  paymentMethod: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  clientName?: string;
}
