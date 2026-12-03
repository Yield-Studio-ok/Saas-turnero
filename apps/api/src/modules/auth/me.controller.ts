import {
  Controller,
  Get,
  Header,
  Put,
  Body,
  Req,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { PrismaService } from "../../prisma/prisma.service";
import { imageUploadOptions, normalizeUploadedImage } from "../profile-media/image-upload";
import type { ImageUpload } from "../profile-media/image-upload";
import { UpdateAccountProfileDto } from "./dto/update-account-profile.dto";

@ApiTags("auth")
@ApiBearerAuth()
@Controller("me")
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async getMe(@Req() req: Request) {
    const user = req.user;
    if (!user) throw new UnauthorizedException();

    const profile = await this.prisma.accountProfile.findUnique({ where: { uid: user.uid } });

    return {
      uid: user.uid,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
      plan: user.plan,
      name: profile?.name ?? user.name,
      businessName: user.businessName,
      employeeId: user.employeeId,
      avatarUrl: profile?.avatarBytes
        ? avatarDataUrl(profile.avatarBytes)
        : (profile?.avatarUrl ?? null),
    };
  }

  @Put("profile")
  async updateProfile(@Req() req: Request, @Body() dto: UpdateAccountProfileDto) {
    const user = req.user;
    if (!user) throw new UnauthorizedException();

    const data = {
      name: dto.name?.trim() || undefined,
      avatarUrl: dto.avatarUrl ?? undefined,
      avatarBytes: dto.avatarUrl ? null : undefined,
    };
    await this.prisma.accountProfile.upsert({
      where: { uid: user.uid },
      create: { uid: user.uid, ...data },
      update: data,
    });

    return this.getMe(req);
  }

  @Put("avatar")
  @UseInterceptors(FileInterceptor("image", imageUploadOptions))
  async uploadAvatar(@Req() req: Request, @UploadedFile() file?: ImageUpload) {
    const user = req.user;
    if (!user) throw new UnauthorizedException();

    const avatarBytes = await normalizeUploadedImage(file, 384);
    await this.prisma.accountProfile.upsert({
      where: { uid: user.uid },
      create: { uid: user.uid, avatarBytes },
      update: { avatarBytes, avatarUrl: null },
    });

    return { avatarUrl: avatarDataUrl(avatarBytes) };
  }
}

function avatarDataUrl(bytes: Uint8Array) {
  return `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`;
}
