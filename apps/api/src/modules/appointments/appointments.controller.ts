import {
  Controller,
  Post,
  Patch,
  Delete,
  Get,
  Param,
  Body,
  Query,
  Req,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  PickType,
} from "@nestjs/swagger";
import {
  IsIn,
  IsInt,
  IsUUID,
  Min,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from "class-validator";
import type { Request } from "express";
import { AppointmentsService } from "./appointments.service";
import { CreateAppointmentDto, PAYMENT_METHODS } from "./dto/create-appointment.dto";
import { CancelAppointmentDto } from "./dto/cancel-appointment.dto";
import { Public } from "../auth/public.decorator";

export class CompleteAppointmentDto {
  @IsString()
  @IsNotEmpty()
  status: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  paidAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  tip?: number;

  @IsIn(PAYMENT_METHODS)
  actualPaymentMethod: string;
}

class CreateCustomerAppointmentDto extends PickType(CreateAppointmentDto, [
  "businessId",
  "employeeId",
  "serviceId",
  "date",
  "startTime",
  "endTime",
  "customerPhone",
  "whatsappOptIn",
  "notes",
  "expectedPaymentMethod",
] as const) {
  @IsOptional() @IsUUID() rewardId?: string;
  @IsOptional() @IsInt() @Min(1) quotedRewardCost?: number;
}

class RescheduleDto extends PickType(CreateAppointmentDto, [
  "date",
  "startTime",
  "endTime",
] as const) {}

@ApiTags("Appointments")
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Public()
  @Get("available-slots")
  @ApiOperation({ summary: "Get available slots for booking" })
  @ApiQuery({ name: "date", description: "Date in YYYY-MM-DD format" })
  @ApiQuery({ name: "employeeId", description: "ID of the employee" })
  @ApiQuery({ name: "serviceId", description: "ID of the service" })
  async getAvailableSlots(
    @Query("date") date: string,
    @Query("employeeId") employeeId: string,
    @Query("serviceId") serviceId: string,
  ) {
    return this.appointmentsService.getAvailableSlots(date, employeeId, serviceId);
  }

  @Public()
  @Get("booked-slots")
  @ApiOperation({ summary: "Get occupied time ranges without customer details" })
  @ApiQuery({ name: "employeeId", required: false, type: String })
  async getBookedSlots(
    @Query("businessId") businessId: string,
    @Query("date") date: string,
    @Query("employeeId") employeeId?: string,
  ) {
    return this.appointmentsService.getBookedSlots(businessId, date, employeeId);
  }

  @Get("staff")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get the professionals available to the staff agenda" })
  async getStaff(@Req() req: Request, @Query("businessId") businessId: string) {
    return this.appointmentsService.getStaff(req.user, businessId);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get appointments within the authenticated staff member's scope" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  @ApiQuery({ name: "date", required: false, type: String })
  @ApiQuery({ name: "employeeId", required: false, type: String })
  async getAppointments(
    @Req() req: Request,
    @Query("businessId") businessId: string,
    @Query("date") date?: string,
    @Query("employeeId") employeeId?: string,
  ) {
    return this.appointmentsService.getAppointmentsByBusiness(
      req.user,
      businessId,
      date,
      employeeId,
    );
  }

  @Get("by-employee")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get appointments by employee and date within the staff scope" })
  @ApiQuery({ name: "date", description: "Date in YYYY-MM-DD format" })
  @ApiQuery({ name: "employeeId", description: "ID of the employee" })
  async getByEmployeeAndDate(
    @Req() req: Request,
    @Query("date") date: string,
    @Query("employeeId") employeeId: string,
  ) {
    return this.appointmentsService.getAppointmentsByEmployeeAndDate(req.user, employeeId, date);
  }

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create an appointment for the authenticated customer" })
  async create(@Req() req: Request, @Body() dto: CreateCustomerAppointmentDto) {
    const customer = req.user;
    if (!customer?.uid) throw new UnauthorizedException();
    const email = customer.email?.trim();
    if (customer.role !== "user" || !email) {
      throw new ForbiddenException("A customer account with an email is required");
    }

    return this.appointmentsService.createAppointment(
      {
        ...dto,
        customerName: customer.name?.trim() || email,
        customerEmail: email,
      },
      customer.uid,
    );
  }

  @Post("staff")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create an appointment within the authenticated staff member's scope" })
  async createStaff(@Req() req: Request, @Body() dto: CreateAppointmentDto) {
    return this.appointmentsService.createStaffAppointment(req.user, dto);
  }

  @Patch(":id/reschedule")
  @ApiBearerAuth()
  reschedule(@Req() req: Request, @Param("id") id: string, @Body() dto: RescheduleDto) {
    return this.appointmentsService.reschedule(req.user, id, dto);
  }

  @Patch(":id/complete")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Complete an appointment" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async completeAppointment(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() completeDto: CompleteAppointmentDto,
  ) {
    return this.appointmentsService.completeAppointment(req.user, id, completeDto);
  }

  @Patch(":id/cancel")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cancel an appointment by ID" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async cancelAppointment(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() cancelDto?: CancelAppointmentDto,
  ) {
    return this.appointmentsService.cancelAppointment(req.user, id, cancelDto?.reason);
  }

  @Post(":id/cancel")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cancel an appointment by ID (POST alternative)" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async cancelAppointmentPost(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() cancelDto?: CancelAppointmentDto,
  ) {
    return this.appointmentsService.cancelAppointment(req.user, id, cancelDto?.reason);
  }

  @Delete(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cancel an appointment by ID (DELETE alternative)" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async cancelAppointmentDelete(@Req() req: Request, @Param("id") id: string) {
    return this.appointmentsService.cancelAppointment(req.user, id);
  }

  @Patch(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update or cancel an appointment by ID" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async updateOrCancel(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() cancelDto?: CancelAppointmentDto,
  ) {
    return this.appointmentsService.cancelAppointment(req.user, id, cancelDto?.reason);
  }

  @Get(":id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get an appointment by ID" })
  @ApiParam({ name: "id", description: "Appointment ID" })
  async getAppointment(@Req() req: Request, @Param("id") id: string) {
    return this.appointmentsService.getAppointmentById(req.user, id);
  }
}
