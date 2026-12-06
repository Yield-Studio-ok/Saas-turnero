import { Body, Controller, Post, Req, UnauthorizedException } from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import type { Request } from "express";
import { ChatbotService } from "./chatbot.service";
import { AskChatbotDto } from "./dto/ask-chatbot.dto";

@ApiBearerAuth()
@Controller("chatbot")
export class ChatbotController {
  constructor(private readonly chatbotService: ChatbotService) {}

  @Post("ask")
  async ask(@Body() dto: AskChatbotDto, @Req() req: Request) {
    if (!req.user) throw new UnauthorizedException();
    return this.chatbotService.ask(dto.message, req.user);
  }
}
