import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Put,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { BusinessMediaKind } from "@prisma/client";
import { Request } from "express";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import { Public } from "../auth/public.decorator";
import { ownedBusiness } from "./business-media";
import { imageUploadOptions, normalizeUploadedImage } from "./image-upload";
import type { ImageUpload } from "./image-upload";

const mediaKinds = {
  logo: BusinessMediaKind.LOGO,
  cover: BusinessMediaKind.COVER,
  gallery: BusinessMediaKind.GALLERY,
};

function mediaKindForSlot(kind: string, position: number) {
  if (
    !Object.prototype.hasOwnProperty.call(mediaKinds, kind) ||
    position < 1 ||
    position > (kind === "gallery" ? 6 : 1)
  ) {
    throw new BadRequestException("Ubicación de imagen inválida.");
  }
  return mediaKinds[kind as keyof typeof mediaKinds];
}

@Controller("business-media")
export class BusinessMediaController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get("public/:id")
  @Header("Cache-Control", "public, max-age=300")
  @Header("Cross-Origin-Resource-Policy", "cross-origin")
  async getPublicImage(@Param("id") id: string) {
    const image = await this.prisma.businessMedia.findUnique({
      where: { id },
      select: { bytes: true },
    });
    if (!image) throw new NotFoundException("Imagen no encontrada.");

    return new StreamableFile(Buffer.from(image.bytes), { type: "image/webp" });
  }

  @Put(":kind/:position")
  @UseInterceptors(FileInterceptor("image", imageUploadOptions))
  async upload(
    @Req() req: Request,
    @Param("kind") kindParam: string,
    @Param("position", ParseIntPipe) position: number,
    @UploadedFile() file?: ImageUpload,
  ) {
    const kind = mediaKindForSlot(kindParam, position);
    const business = await ownedBusiness(this.prisma, req.user as AuthUser);
    const bytes = await normalizeUploadedImage(file, kind === BusinessMediaKind.LOGO ? 512 : 1920);
    const slot = { businessId: business.id, kind, position };
    const image = await this.prisma.businessMedia.upsert({
      where: { businessId_kind_position: slot },
      create: { ...slot, bytes },
      update: { id: randomUUID(), bytes },
      select: { id: true },
    });

    return { id: image.id, kind, position };
  }

  @Delete(":kind/:position")
  @HttpCode(204)
  async remove(
    @Req() req: Request,
    @Param("kind") kindParam: string,
    @Param("position", ParseIntPipe) position: number,
  ) {
    const kind = mediaKindForSlot(kindParam, position);
    const business = await ownedBusiness(this.prisma, req.user as AuthUser);

    await this.prisma.businessMedia.deleteMany({
      where: { businessId: business.id, kind, position },
    });
  }
}
