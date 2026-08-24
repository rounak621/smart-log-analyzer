import prisma from "../lib/prisma";
import { runDatasetSeed, generateSyntheticLogs } from "../lib/seed-data";
import { scoreLogEntries, validateLogEntry, ValidatedLogRecord } from "../lib/anomaly-detection";

async function inspectSeedAnomalies() {
  console.log("=================================================");
  console.log("🔍 INSPECTING SYNTHETIC DATASET ANOMALIES (POST-CALIBRATION)");
  console.log("=================================================\n");

  // Re-seed to ensure clean baseline
  await runDatasetSeed();

  const syntheticLogs = generateSyntheticLogs();
  const validRecords: ValidatedLogRecord[] = [];
  const syntheticMetadata: Array<{ categoryTag?: string; index: number; raw: any }> = [];

  for (let i = 0; i < syntheticLogs.length; i++) {
    const raw = syntheticLogs[i];
    const res = validateLogEntry(raw);
    if (res.isValid && res.parsedEntry.timestamp) {
      validRecords.push({
        timestamp: res.parsedEntry.timestamp,
        source: res.parsedEntry.source,
        eventType: res.parsedEntry.eventType,
        severity: res.parsedEntry.severity,
        statusCode: res.parsedEntry.statusCode,
        rawMessage: res.parsedEntry.rawMessage,
        isValid: true,
      });
      syntheticMetadata.push({ categoryTag: raw.categoryTag, index: i, raw });
    }
  }

  const scores = scoreLogEntries(validRecords);

  const categories = [
    { id: "ANOMALY_CATEGORY_1_ERROR_BURST", name: "Category 1: Error Bursts (192.168.1.88 POST /api/orders 500s)" },
    { id: "ANOMALY_CATEGORY_2_RARE_COMBO", name: "Category 2: Rare Combos (45.33.32.156 / 185.220.101.5 probing /admin, /api/internal/payments)" },
    { id: "ANOMALY_CATEGORY_3_OFF_HOURS", name: "Category 3: Off-Hours Spikes (finance-sync-worker at 03:20 AM UTC)" },
    { id: "ANOMALY_CATEGORY_4_SUSPICIOUS_403", name: "Category 4: Suspicious Status Patterns (198.51.100.77 brute-forcing /api/v1/auth/tokens with 403s)" },
  ];

  for (const cat of categories) {
    console.log(`\n======================================================================`);
    console.log(`📌 ${cat.name}`);
    console.log(`======================================================================`);

    const matchingEntries: Array<{
      index: number;
      raw: any;
      score: any;
    }> = [];

    for (let i = 0; i < syntheticMetadata.length; i++) {
      if (syntheticMetadata[i].categoryTag === cat.id) {
        matchingEntries.push({
          index: i,
          raw: syntheticMetadata[i].raw,
          score: scores[i],
        });
      }
    }

    const flagged = matchingEntries.filter((e) => e.score.isFlagged);
    const unflagged = matchingEntries.filter((e) => !e.score.isFlagged);

    console.log(`Total Injected Rows: ${matchingEntries.length} | Flagged: ${flagged.length} | Unflagged (<50.0): ${unflagged.length}\n`);

    console.log(`--- FLAGGED ENTRIES (Score >= 50.0) ---`);
    if (flagged.length === 0) {
      console.log("   (None flagged)");
    } else {
      for (const e of flagged) {
        const bd = e.score.scoreBreakdown;
        console.log(`  ✅ Score: ${e.score.anomalyScore.toFixed(1)}/100 | ${e.raw.timestamp} | ${e.raw.source} | ${e.raw.eventType} [${e.raw.statusCode}]`);
        console.log(`     Reason: "${e.score.reasonSummary}"`);
        console.log(`     Signals: [${bd.signalsFired.join(", ")}] | Sev: ${bd.severityScore}/${bd.maxSeverity}, Rarity: ${bd.rarityScore}/${bd.maxRarity} (base: ${bd.metadata?.pairOccurrences}x, conf: ${bd.metadata?.confidenceFactor}), Burst: ${bd.burstScore}/${bd.maxBurst} (count: ${bd.metadata?.rollingBurstCount}), Timing: ${bd.timingScore}/${bd.maxTiming}`);
      }
    }

    console.log(`\n--- UNFLAGGED ENTRIES (Score < 50.0) ---`);
    if (unflagged.length === 0) {
      console.log("   (None unflagged - all rows in this category crossed threshold)");
    } else {
      for (const e of unflagged) {
        const bd = e.score.scoreBreakdown;
        console.log(`  ❌ Score: ${e.score.anomalyScore.toFixed(1)}/100 | ${e.raw.timestamp} | ${e.raw.source} | ${e.raw.eventType} [${e.raw.statusCode}]`);
        console.log(`     Reason: "${e.score.reasonSummary}"`);
        console.log(`     Signals: [${bd.signalsFired.join(", ")}] | Sev: ${bd.severityScore}/${bd.maxSeverity}, Rarity: ${bd.rarityScore}/${bd.maxRarity} (base: ${bd.metadata?.pairOccurrences}x, conf: ${bd.metadata?.confidenceFactor}), Burst: ${bd.burstScore}/${bd.maxBurst} (count: ${bd.metadata?.rollingBurstCount}), Timing: ${bd.timingScore}/${bd.maxTiming}`);
      }
    }
  }

  // Also check if any baseline normal entries accidentally got flagged
  console.log(`\n======================================================================`);
  console.log(`📌 Normal Baseline Traffic (274 entries)`);
  console.log(`======================================================================`);
  const baselineFlagged = [];
  for (let i = 0; i < syntheticMetadata.length; i++) {
    if (syntheticMetadata[i].categoryTag === "NORMAL_BASELINE" && scores[i].isFlagged) {
      baselineFlagged.push({ raw: syntheticMetadata[i].raw, score: scores[i] });
    }
  }
  console.log(`Normal Baseline False Positives: ${baselineFlagged.length} / 274`);
}

inspectSeedAnomalies()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
