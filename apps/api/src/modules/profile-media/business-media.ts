import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { BusinessMediaKind, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

export const businessMediaSelection = {
  select: { id: true, kind: true, position: true },
  orderBy: { position: "asc" },
} satisfies Prisma.Business$mediaArgs;

type MediaMetadata = Prisma.BusinessMediaGetPayload<{
  select: typeof businessMediaSelection.select;
}>;

export function publicBusinessImagePath(id: string) {
  return `/business-media/public/${id}`;
}

export function businessMediaUrls(media: MediaMetadata[] = []) {
  const gallery = media.filter((image) => image.kind === BusinessMediaKind.GALLERY);
  const logo = media.find((image) => image.kind === BusinessMediaKind.LOGO);
  const cover = media.find((image) => image.kind === BusinessMediaKind.COVER);

  return {
    logoUrl: logo && publicBusinessImagePath(logo.id),
    bannerUrl: cover && publicBusinessImagePath(cover.id),
    galleryUrls: gallery.map((image) => publicBusinessImagePath(image.id)),
  };
}

export async function ownedBusiness(prisma: PrismaService, user: AuthUser) {
  if (user.role !== "owner" && user.role !== "superadmin") {
    throw new ForbiddenException("No tenés acceso al perfil de este negocio.");
  }

  const business = await prisma.business.findFirst({
    where: {
      ...(user.tenantId && { id: user.tenantId }),
      OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }],
    },
    include: { media: businessMediaSelection },
    orderBy: { createdAt: "asc" },
  });

  if (!business) {
    throw new NotFoundException("No se encontró un negocio asociado a tu cuenta.");
  }
  return business;
}
