-- A fleet owner can take the whole fleet out of matching (FR-FO-2). Existing fleets stay available.
ALTER TABLE "User" ADD COLUMN "isFleetAvailable" BOOLEAN NOT NULL DEFAULT true;
