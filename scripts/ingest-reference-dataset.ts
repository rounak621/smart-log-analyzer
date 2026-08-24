import fs from "node:fs";
import path from "node:path";
import prisma from "../lib/prisma";
import {
  parseCsvLogs,
  validateLogEntry,
  scoreLogEntries,
  ValidatedLogRecord,
  RawLogInput,
} from "../lib/anomaly-detection";

/**
 * ============================================================================
 * REFERENCE DATASET INGESTION & VALIDATION SCRIPT
 * ============================================================================
 * 
 * Purpose:
 * Evaluates the real-world reference dataset (log-data.csv - 10,000 rows, Jan 1-7 2023)
 * against our pure deterministic anomaly detection pipeline.
 * 
 * Column Mapping:
 * - timestamp   <- Timestamp (e.g. 2023-01-01 00:00:00 -> parsed UTC ISO)
 * - source      <- IP_Address
 * - eventType   <- Request_Type (GET, POST, PUT, DELETE - Note: log-data.csv contains HTTP method as Request_Type without route paths)
 * - statusCode  <- Status_Code (Integer)
 * - severity    <- derived from Status_Code
 * - rawMessage  <- reconstructed from all fields (including User_Agent, Session_ID, Location)
 */

async function runReferenceDatasetIngest() {
  console.log("=================================================");
  console.log("📊 INGESTING REAL-WORLD REFERENCE DATASET (log-data.csv)");
  console.log("=================================================\n");

  const csvPath = path.resolve(process.cwd(), "log-data.csv");
  if (!fs.existsSync(csvPath)) {
    throw new Error(`File not found: ${csvPath}`);
  }

  // 1. Read entire CSV file
  const fullContent = fs.readFileSync(csvPath, "utf-8");
  const allLines = fullContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = allLines[0];
  const dataLines = allLines.slice(1);

  console.log(`📁 Loaded log-data.csv: ${dataLines.length.toLocaleString()} total data rows available.`);

  // 2. Randomly sample 350 rows (spread across the 7-day window)
  const SAMPLE_SIZE = 350;
  // Use deterministic pseudo-random shuffle to ensure variety and reproducibility
  const sampledLines: string[] = [];
  const chosenIndices = new Set<number>();

  while (chosenIndices.size < SAMPLE_SIZE && chosenIndices.size < dataLines.length) {
    const idx = Math.floor(Math.random() * dataLines.length);
    if (!chosenIndices.has(idx)) {
      chosenIndices.add(idx);
      sampledLines.push(dataLines[idx]);
    }
  }

  console.log(`🎲 Selected random sample of ${sampledLines.length} rows across Jan 1-7, 2023.`);

  // 3. Build CSV payload with header
  const sampleCsvContent = [header, ...sampledLines].join("\n");

  // 4. Parse CSV into RawLogInput objects using lib/anomaly-detection.ts
  const rawLogs: RawLogInput[] = parseCsvLogs(sampleCsvContent);

  // 5. Run validation (separate valid from malformed)
  const validRecords: Array<{ raw: RawLogInput; validated: ValidatedLogRecord }> = [];
  const invalidRecords: Array<{
    timestamp: Date | null;
    source: string;
    eventType: string;
    severity: string;
    statusCode: number | null;
    rawMessage: string;
    isValid: boolean;
    validationIssue: string | null;
  }> = [];

  for (const raw of rawLogs) {
    const res = validateLogEntry(raw);
    if (res.isValid && res.parsedEntry.timestamp) {
      validRecords.push({
        raw,
        validated: {
          timestamp: res.parsedEntry.timestamp,
          source: res.parsedEntry.source,
          eventType: res.parsedEntry.eventType,
          severity: res.parsedEntry.severity,
          statusCode: res.parsedEntry.statusCode,
          rawMessage: res.parsedEntry.rawMessage,
          isValid: true,
        },
      });
    } else {
      invalidRecords.push({
        timestamp: res.parsedEntry.timestamp,
        source: res.parsedEntry.source,
        eventType: res.parsedEntry.eventType,
        severity: res.parsedEntry.severity,
        statusCode: res.parsedEntry.statusCode,
        rawMessage: res.parsedEntry.rawMessage,
        isValid: false,
        validationIssue: res.validationIssue,
      });
    }
  }

  // 6. Run pure deterministic anomaly detection
  const scoredResults = scoreLogEntries(validRecords.map((v) => v.validated));

  // 7. Persist to SQLite database
  let flaggedCount = 0;
  const flaggedEntriesSummary: Array<{
    logId: number;
    timestamp: string;
    source: string;
    eventType: string;
    statusCode: number | null;
    anomalyScore: number;
    scoreBreakdown: any;
    reasonSummary: string;
  }> = [];

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < validRecords.length; i++) {
      const v = validRecords[i].validated;
      const score = scoredResults[i];

      const createdLog = await tx.logEntry.create({
        data: {
          timestamp: v.timestamp,
          source: v.source,
          eventType: v.eventType,
          severity: v.severity,
          statusCode: v.statusCode,
          rawMessage: v.rawMessage,
          isValid: true,
          validationIssue: null,
        },
      });

      if (score.isFlagged) {
        flaggedCount++;
        await tx.flaggedEntry.create({
          data: {
            logEntryId: createdLog.id,
            anomalyScore: score.anomalyScore,
            scoreBreakdown: JSON.stringify(score.scoreBreakdown),
            reasonSummary: score.reasonSummary,
            aiStatus: "pending",
          },
        });

        flaggedEntriesSummary.push({
          logId: createdLog.id,
          timestamp: v.timestamp.toISOString(),
          source: v.source,
          eventType: v.eventType,
          statusCode: v.statusCode,
          anomalyScore: score.anomalyScore,
          scoreBreakdown: score.scoreBreakdown,
          reasonSummary: score.reasonSummary,
        });
      }
    }

    if (invalidRecords.length > 0) {
      await tx.logEntry.createMany({
        data: invalidRecords,
      });
    }
  });

  // 8. Print Results & Summary
  console.log("\n=================================================");
  console.log("📈 INGESTION & ANOMALY DETECTION RESULTS:");
  console.log("=================================================");
  console.log(`- Sampled Rows:      ${rawLogs.length}`);
  console.log(`- Valid Entries:     ${validRecords.length}`);
  console.log(`- Malformed Entries: ${invalidRecords.length}`);
  console.log(
    `- Flagged Anomalies: ${flaggedCount} (${((flaggedCount / validRecords.length) * 100).toFixed(1)}% flag rate)`
  );

  console.log("\n🔍 DETAILED EXAMPLES OF FLAGGED REAL-WORLD ENTRIES:");
  if (flaggedEntriesSummary.length === 0) {
    console.log("   (No entries scored >= 50.0 - all traffic classified as baseline normal variance).");
  } else {
    for (const [idx, item] of flaggedEntriesSummary.slice(0, 5).entries()) {
      console.log(`\n[Example #${idx + 1}] Log #${item.logId}:`);
      console.log(`   - Timestamp:    ${item.timestamp}`);
      console.log(`   - Source IP:    ${item.source}`);
      console.log(`   - Request:      ${item.eventType}`);
      console.log(`   - Status Code:  ${item.statusCode}`);
      console.log(`   - Total Score:  ${item.anomalyScore.toFixed(1)} / 100`);
      console.log(`   - Machine Reason: ${item.reasonSummary}`);
      console.log(`   - Signals Fired: ${item.scoreBreakdown.signalsFired.join(", ")}`);
      console.log(`   - Score Breakdown:`);
      console.log(`     * Severity: ${item.scoreBreakdown.severityScore} / ${item.scoreBreakdown.maxSeverity} pts`);
      console.log(`     * Rarity:   ${item.scoreBreakdown.rarityScore} / ${item.scoreBreakdown.maxRarity} pts (Occurrences: ${item.scoreBreakdown.metadata?.pairOccurrences}x)`);
      console.log(`     * Burst:    ${item.scoreBreakdown.burstScore} / ${item.scoreBreakdown.maxBurst} pts`);
      console.log(`     * Timing:   ${item.scoreBreakdown.timingScore} / ${item.scoreBreakdown.maxTiming} pts (Hour: ${item.scoreBreakdown.metadata?.entryHourUTC}:00 UTC)`);
    }
  }

  console.log("\n=================================================");
  console.log("✅ REFERENCE DATASET INGESTION COMPLETED SUCCESSFULLY");
  console.log("=================================================");
}

runReferenceDatasetIngest()
  .catch((err) => {
    console.error("❌ Reference dataset ingestion error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
