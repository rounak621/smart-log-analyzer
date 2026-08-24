-- AlterTable
ALTER TABLE "FlaggedEntry" ADD COLUMN     "analystVerdict" TEXT NOT NULL DEFAULT 'unconfirmed',
ADD COLUMN     "verdictAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "FlaggedEntry_analystVerdict_idx" ON "FlaggedEntry"("analystVerdict");
