import { IsNotEmpty, IsString } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class AskChatbotDto {
  @ApiProperty({ description: "Question or message for the chatbot" })
  @IsString()
  @IsNotEmpty()
  message: string;
}
