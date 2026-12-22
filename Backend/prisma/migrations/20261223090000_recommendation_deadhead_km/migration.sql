-- Empty kilometres to the pickup, used to prefer the match with less empty running (FR-RM-8)
ALTER TABLE "RecommendationLog" ADD COLUMN "deadheadKm" DOUBLE PRECISION;
