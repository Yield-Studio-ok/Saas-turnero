import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  Query,
  ParseArrayPipe,
} from "@nestjs/common";
import { SchedulesService } from "./schedules.service";
import { CreateScheduleDto } from "./dto/create-schedule.dto";
import { UpdateScheduleDto } from "./dto/update-schedule.dto";
import { CreateBlockDto } from "./dto/create-block.dto";
import { ReplaceScheduleDto } from "./dto/replace-schedule.dto";
import { ApiBearerAuth, ApiTags, ApiOperation, ApiQuery, ApiBody } from "@nestjs/swagger";
import { Request } from "express";

@ApiTags("Schedules")
@ApiBearerAuth()
@Controller("schedules")
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Post()
  @ApiOperation({ summary: "Create a schedule" })
  create(@Req() req: Request, @Body() createScheduleDto: CreateScheduleDto) {
    return this.schedulesService.create(req.user!, createScheduleDto);
  }

  @Post("bulk")
  @ApiOperation({ summary: "Bulk create schedules" })
  @ApiBody({ type: [CreateScheduleDto] })
  bulkCreate(
    @Req() req: Request,
    @Body(new ParseArrayPipe({ items: CreateScheduleDto })) createScheduleDtos: CreateScheduleDto[],
  ) {
    return this.schedulesService.bulkCreate(req.user!, createScheduleDtos);
  }

  @Get()
  @ApiOperation({ summary: "Get all schedules of a business" })
  @ApiQuery({ name: "businessId", required: true, type: String })
  @ApiQuery({ name: "employeeId", required: false, type: String })
  findAll(
    @Req() req: Request,
    @Query("businessId") businessId: string,
    @Query("employeeId") employeeId?: string,
  ) {
    return this.schedulesService.findAllByBusiness(req.user!, businessId, employeeId);
  }

  @Put("employees/:employeeId")
  @ApiOperation({ summary: "Replace the professional's weekly schedule" })
  replace(
    @Req() req: Request,
    @Param("employeeId") employeeId: string,
    @Body() dto: ReplaceScheduleDto,
  ) {
    return this.schedulesService.replace(req.user!, employeeId, dto);
  }

  @Post("blocks")
  @ApiOperation({ summary: "Create an employee schedule block" })
  createBlock(@Req() req: Request, @Body() createBlockDto: CreateBlockDto) {
    return this.schedulesService.createBlock(req.user!, createBlockDto);
  }

  @Get("blocks")
  @ApiOperation({ summary: "Get employee schedule blocks" })
  @ApiQuery({ name: "employeeId", required: false, type: String })
  @ApiQuery({ name: "businessId", required: false, type: String })
  @ApiQuery({ name: "date", required: false, type: String })
  getBlocks(
    @Req() req: Request,
    @Query("employeeId") employeeId?: string,
    @Query("businessId") businessId?: string,
    @Query("date") date?: string,
  ) {
    return this.schedulesService.getBlocks(req.user!, employeeId, businessId, date);
  }

  @Delete("blocks/:id")
  @ApiOperation({ summary: "Delete an employee schedule block" })
  deleteBlock(@Req() req: Request, @Param("id") id: string) {
    return this.schedulesService.deleteBlock(req.user!, id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a schedule by ID" })
  findOne(@Req() req: Request, @Param("id") id: string) {
    return this.schedulesService.findOne(req.user!, id);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Update a schedule" })
  update(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() updateScheduleDto: UpdateScheduleDto,
  ) {
    return this.schedulesService.update(req.user!, id, updateScheduleDto);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a schedule" })
  remove(@Req() req: Request, @Param("id") id: string) {
    return this.schedulesService.remove(req.user!, id);
  }
}
