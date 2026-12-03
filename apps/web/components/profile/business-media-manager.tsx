"use client";

import { apiFetch, businessImageUrl } from "@/lib/api";
import { ImageUpload, uploadProfileImage } from "./image-upload";

type MediaKind = "LOGO" | "COVER" | "GALLERY";

export interface BusinessMedia {
  id: string;
  kind: MediaKind;
  position: number;
}

interface MediaSlotProps {
  kind: MediaKind;
  position: number;
  label: string;
  media?: BusinessMedia;
  token: string;
  update: (kind: MediaKind, position: number, media?: BusinessMedia) => void;
}

export function businessMediaSrc(image: BusinessMedia) {
  return businessImageUrl(`/business-media/public/${image.id}`);
}

export function BusinessMediaSlot({ kind, position, label, media, token, update }: MediaSlotProps) {
  const path = `/business-media/${kind.toLowerCase()}/${position}`;

  return (
    <ImageUpload
      label={label}
      onUpload={async (file) => {
        const { id } = await uploadProfileImage<{ id: string }>(path, token, file);
        update(kind, position, { id, kind, position });
      }}
      onRemove={
        media
          ? async () => {
              await apiFetch(path, { method: "DELETE", token });
              update(kind, position);
            }
          : undefined
      }
    />
  );
}
