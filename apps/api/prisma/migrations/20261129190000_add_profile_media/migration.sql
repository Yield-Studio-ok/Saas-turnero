ALTER TABLE "businesses"
    ADD COLUMN "booking_theme" JSONB,
    ADD COLUMN "phone" TEXT,
    ADD COLUMN "address" TEXT,
    ADD COLUMN "opening_time" TEXT,
    ADD COLUMN "closing_time" TEXT;

CREATE TABLE "account_profiles" (
    "uid" TEXT NOT NULL,
    "name" TEXT,
    "avatar_url" TEXT,
    "avatar_bytes" BYTEA,
    CONSTRAINT "account_profiles_pkey" PRIMARY KEY ("uid")
);

CREATE TYPE "BusinessMediaKind" AS ENUM ('LOGO', 'COVER', 'GALLERY');

CREATE TABLE "business_media" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "kind" "BusinessMediaKind" NOT NULL,
    "position" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "business_media_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "business_media_position_check" CHECK (
      ("kind" = 'GALLERY' AND "position" BETWEEN 1 AND 6) OR
      ("kind" IN ('LOGO', 'COVER') AND "position" = 1)
    )
);

CREATE UNIQUE INDEX "business_media_business_id_kind_position_key"
    ON "business_media"("business_id", "kind", "position");

ALTER TABLE "business_media" ADD CONSTRAINT "business_media_business_id_fkey"
    FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
