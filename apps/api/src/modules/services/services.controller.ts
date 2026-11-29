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
import { ServicesService } from "./services.service";
import { CreateServiceDto } from "./dto/create-service.dto";
import { UpdateServiceDto } from "./dto/update-service.dto";
import { ApiBearerAuth, ApiTags, ApiOperation, ApiQuery } from "@nestjs/swagger";
import { Request } from "express";
import { AuthUser } from "../auth/auth.types";
import { Public } from "../auth/public.decorator";

@ApiTags("Services (Haircuts, etc)")
@Controller("services")
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a service" })
  create(@Req() req: Request, @Body() createServiceDto: CreateServiceDto) {
    const user = req.user as AuthUser;
    return this.servicesService.create(user.uid, createServiceDto);
  }

  @Public()
  @Get("public")
  @ApiOperation({ summary: "Get public services of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findPublic(@Query("businessId") businessId: string) {
    return this.servicesService.findPublicByBusiness(businessId);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get all services of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findAll(
    @Req() req: Request,
    @Query("businessId") businessId: string,
    @Query("includeTrashed") includeTrashed?: string,
  ) {
    const user = req.user as AuthUser;
    return this.servicesService.findAllByBusiness(user.uid, businessId, includeTrashed === "true");
  }

  @Get(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get a service by ID" })
  findOne(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.servicesService.findOne(user.uid, id);
  }

  @Patch(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update a service" })
  update(@Req() req: Request, @Param("id") id: string, @Body() updateServiceDto: UpdateServiceDto) {
    const user = req.user as AuthUser;
    return this.servicesService.update(user.uid, id, updateServiceDto);
  }

  @Patch(":id/trash")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Move a service to the trash" })
  archive(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.servicesService.setTrashed(user.uid, id, true);
  }

  @Patch(":id/restore")
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Restore a service from the trash" })
  restore(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.servicesService.setTrashed(user.uid, id, false);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Delete a service" })
  remove(@Req() req: Request, @Param("id") id: string, @Query("trashed") trashed?: string) {
    const user = req.user as AuthUser;
    return this.servicesService.remove(user.uid, id, trashed === "true");
  }
}
