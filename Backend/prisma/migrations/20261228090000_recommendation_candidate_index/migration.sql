-- A driver's matched list reads recommendations by candidate; without this index it scans every row ever stored (PER-9)
CREATE INDEX "RecommendationLog_candidateId_idx" ON "RecommendationLog"("candidateId");
