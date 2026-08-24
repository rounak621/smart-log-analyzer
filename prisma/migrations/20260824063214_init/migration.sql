-- CreateTable
CREATE TABLE "LogEntry" (
    "id" SERIAL NOT NULL,
    "timestamp" TIMESTAMP(3),
    "source" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "statusCode" INTEGER,
    "rawMessage" TEXT NOT NULL,
    "isValid" BOOLEAN NOT NULL DEFAULT true,
    "validationIssue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlaggedEntry" (
    "id" SERIAL NOT NULL,
    "logEntryId" INTEGER NOT NULL,
    "anomalyScore" DOUBLE PRECISION NOT NULL,
    "scoreBreakdown" TEXT NOT NULL,
    "reasonSummary" TEXT NOT NULL,
    "aiExplanation" TEXT,
    "aiRootCause" TEXT,
    "aiNextStep" TEXT,
    "aiStatus" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlaggedEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LogEntry_timestamp_idx" ON "LogEntry"("timestamp");

-- CreateIndex
CREATE INDEX "LogEntry_source_idx" ON "LogEntry"("source");

-- CreateIndex
CREATE INDEX "LogEntry_isValid_idx" ON "LogEntry"("isValid");

-- CreateIndex
CREATE UNIQUE INDEX "FlaggedEntry_logEntryId_key" ON "FlaggedEntry"("logEntryId");

-- CreateIndex
CREATE INDEX "FlaggedEntry_anomalyScore_idx" ON "FlaggedEntry"("anomalyScore");

-- CreateIndex
CREATE INDEX "FlaggedEntry_aiStatus_idx" ON "FlaggedEntry"("aiStatus");

-- AddForeignKey
ALTER TABLE "FlaggedEntry" ADD CONSTRAINT "FlaggedEntry_logEntryId_fkey" FOREIGN KEY ("logEntryId") REFERENCES "LogEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
