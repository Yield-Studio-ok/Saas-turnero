import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import sharp = require("sharp");

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

export type ImageUpload = { buffer: Buffer; mimetype: string };

export const imageUploadOptions = {
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
};

export async function normalizeUploadedImage(file: ImageUpload | undefined, size: number) {
  if (!file?.buffer.length || !Object.prototype.hasOwnProperty.call(ALLOWED_TYPES, file.mimetype)) {
    throw new BadRequestException("Elegí una imagen JPEG, PNG o WebP.");
  }
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new PayloadTooLargeException("La imagen supera los 5 MB.");
  }

  let output: Buffer;

  try {
    const image = sharp(file.buffer, { failOn: "warning", limitInputPixels: 16_000_000 });
    const metadata = await image.metadata();

    if (metadata.format !== ALLOWED_TYPES[file.mimetype] || (metadata.pages ?? 1) !== 1) {
      throw new Error("Unsupported image format");
    }

    output = await image
      .rotate()
      .resize(size, size, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new BadRequestException(
      "La imagen debe ser un JPEG, PNG o WebP válido, sin animación y de hasta 16 megapíxeles.",
    );
  }

  if (output.length > MAX_OUTPUT_BYTES) {
    throw new PayloadTooLargeException("La imagen procesada supera los 2 MB.");
  }
  return Uint8Array.from(output);
}
