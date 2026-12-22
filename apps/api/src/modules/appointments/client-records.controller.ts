import { Body, Controller, Get, Param, Post, Req } from "@nestjs/common";
import { IsString, Length } from "class-validator";
import type { Request } from "express";
import { ClientRecordsService } from "./client-records.service";

class AddClientNoteDto {
  @IsString()
  @Length(1, 2000)
  text: string;
}

@Controller("appointments/:appointmentId/client-record")
export class ClientRecordsController {
  constructor(private readonly records: ClientRecordsService) {}

  @Get()
  get(@Req() request: Request, @Param("appointmentId") appointmentId: string) {
    return this.records.find(request.user, appointmentId);
  }

  @Post("notes")
  add(
    @Req() request: Request,
    @Param("appointmentId") appointmentId: string,
    @Body() note: AddClientNoteDto,
  ) {
    return this.records.add(request.user, appointmentId, note.text);
  }
}
