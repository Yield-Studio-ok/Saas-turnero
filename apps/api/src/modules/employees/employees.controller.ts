import { Controller, Get, Post, Put, Body, Patch, Param, Delete, Req, Query } from "@nestjs/common";
import { EmployeesService } from "./employees.service";
import { CreateEmployeeDto } from "./dto/create-employee.dto";
import { UpdateEmployeeDto } from "./dto/update-employee.dto";
import { UpdateEmployeeServicesDto } from "./dto/update-employee-services.dto";
import { ApiBearerAuth, ApiTags, ApiOperation, ApiQuery } from "@nestjs/swagger";
import { Request } from "express";
import { Public } from "../auth/public.decorator";
import { AuthUser } from "../auth/auth.types";

@ApiTags("Employees")
@ApiBearerAuth()
@Controller("employees")
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Post()
  @ApiOperation({ summary: "Create an employee" })
  create(@Req() req: Request, @Body() createEmployeeDto: CreateEmployeeDto) {
    const user = req.user as AuthUser;
    return this.employeesService.create(user.uid, createEmployeeDto);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: "Get public employees of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findPublic(@Query("businessId") businessId: string) {
    return this.employeesService.findPublicByBusiness(businessId);
  }

  @Get("manage")
  @ApiOperation({ summary: "Get employees of a business you manage" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  findAll(@Req() req: Request, @Query("businessId") businessId: string) {
    const user = req.user as AuthUser;
    return this.employeesService.findAllByBusiness(user.uid, businessId);
  }

  @Get(":id/services")
  @ApiOperation({ summary: "Get service assignments for an employee" })
  getServices(@Req() req: Request, @Param("id") id: string) {
    return this.employeesService.getEmployeeServices(req.user, id);
  }

  @Put(":id/services")
  @ApiOperation({
    summary: "Configure services, custom duration, and custom price for an employee",
  })
  updateServices(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() dto: UpdateEmployeeServicesDto,
  ) {
    return this.employeesService.updateEmployeeServices(req.user, id, dto);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get an employee by ID" })
  findOne(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.employeesService.findOne(user.uid, id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update an employee" })
  update(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() updateEmployeeDto: UpdateEmployeeDto,
  ) {
    const user = req.user as AuthUser;
    return this.employeesService.update(user.uid, id, updateEmployeeDto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete an employee" })
  remove(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.employeesService.remove(user.uid, id);
  }
  @Post(":id/invite")
  @ApiOperation({ summary: "Prepare an employee account for email invitation" })
  invite(@Req() req: Request, @Param("id") id: string) {
    return this.employeesService.invite((req.user as AuthUser).uid, id);
  }

  @Post(":id/shift")
  @ApiOperation({ summary: "Clock in or out for a shift" })
  toggleShift(@Req() req: Request, @Param("id") id: string) {
    const user = req.user as AuthUser;
    return this.employeesService.toggleShift(user.uid, id);
  }
}
