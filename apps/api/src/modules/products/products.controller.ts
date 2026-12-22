import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  Query,
  HttpCode,
} from "@nestjs/common";
import { ProductsService } from "./products.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";
import { CreateCartSaleDto, CreateProductSaleDto } from "./dto/create-sale.dto";
import { ApiBearerAuth, ApiTags, ApiOperation, ApiQuery } from "@nestjs/swagger";
import { Request } from "express";
import { AuthUser } from "../auth/auth.types";
import { Public } from "../auth/public.decorator";

@ApiTags("Products (Items, Stock, etc)")
@Controller("products")
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post("sales")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Register a counter product sale (POS)" })
  registerSale(@Req() req: Request, @Body() createSaleDto: CreateProductSaleDto) {
    return this.productsService.registerSale(req.user as AuthUser, createSaleDto);
  }

  @Post("sales/cart")
  @ApiBearerAuth()
  registerCart(@Req() req: Request, @Body() sale: CreateCartSaleDto) {
    return this.productsService.registerCart(req.user as AuthUser, sale);
  }

  @Get("sales/shift")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get shift sales for an employee" })
  @ApiQuery({ name: "employeeId", required: false, type: String })
  @ApiQuery({ name: "businessId", required: false, type: String })
  getShiftSales(
    @Req() req: Request,
    @Query("employeeId") employeeId?: string,
    @Query("businessId") businessId?: string,
  ) {
    return this.productsService.getShiftSales(req.user as AuthUser, employeeId, businessId);
  }

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a product" })
  create(@Req() req: Request, @Body() createProductDto: CreateProductDto) {
    const user = req.user as AuthUser;
    return this.productsService.create(user.uid, createProductDto);
  }

  @Public()
  @Get("public")
  @ApiOperation({ summary: "Get public products of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findPublic(@Query("businessId") businessId: string) {
    return this.productsService.findPublicByBusiness(businessId);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get all products of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findAll(
    @Req() req: Request,
    @Query("businessId") businessId: string,
    @Query("includeTrashed") includeTrashed?: string,
  ) {
    const user = req.user as AuthUser;
    return this.productsService.findAllByBusiness(user.uid, businessId, includeTrashed === "true");
  }

  @Get("counter")
  @ApiBearerAuth()
  @ApiOperation({ summary: "List products and stock for counter sales" })
  findCounter(@Req() req: Request, @Query("businessId") businessId: string) {
    return this.productsService.findCounterProducts(req.user as AuthUser, businessId);
  }

  @Get(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get a product by ID" })
  findOne(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.productsService.findOne(user.uid, id);
  }

  @Patch(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a product" })
  update(@Req() req: Request, @Param("id") id: string, @Body() updateProductDto: UpdateProductDto) {
    const user = req.user as AuthUser;
    return this.productsService.update(user.uid, id, updateProductDto);
  }

  @Patch(":id/trash")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Move a product to the trash" })
  archive(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.productsService.setTrashed(user.uid, id, true);
  }

  @Patch(":id/restore")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Restore a product from the trash" })
  restore(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.productsService.setTrashed(user.uid, id, false);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete a product" })
  remove(@Req() req: Request, @Param("id") id: string, @Query("trashed") trashed?: string) {
    const user = req.user as AuthUser;
    return this.productsService.remove(user.uid, id, trashed === "true");
  }
}
