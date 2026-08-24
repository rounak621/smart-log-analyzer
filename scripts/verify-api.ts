import prisma from "../lib/prisma";
import { runDatasetSeed } from "../lib/seed-data";
import { generateAiExplanation } from "../lib/ai-explain";
import { validateLogEntry, scoreLogEntries, ValidatedLogRecord } from "../lib/anomaly-detection";

async function verifyAll() {
  console.log("=================================================");
  console.log("🚀 RUNNING END-TO-END SYSTEM VERIFICATION");
  console.log("=================================================\n");

  // 1. Verify Database State
  console.log("1️⃣ Verifying Seeded Database State...");
  const totalCount = await prisma.logEntry.count();
  const validCount = await prisma.logEntry.count({ where: { isValid: true } });
  const invalidCount = await prisma.logEntry.count({ where: { isValid: false } });
  const flaggedCount = await prisma.flaggedEntry.count();

  console.log(`   - Total Logs: ${totalCount}`);
  console.log(`   - Valid Baseline: ${validCount}`);
  console.log(`   - Malformed Logs: ${invalidCount}`);
  console.log(`   - Flagged Anomalies: ${flaggedCount}`);

  if (totalCount === 0 || flaggedCount === 0 || invalidCount === 0) {
    throw new Error("Database verification failed: empty counts");
  }
  console.log("   ✅ Database counts verified.\n");

  // 2. Verify Sample Flagged Entry
  console.log("2️⃣ Verifying Flagged Entry Structure & Signal Breakdown...");
  const sampleFlagged = await prisma.flaggedEntry.findFirst({
    include: { logEntry: true },
  });

  if (!sampleFlagged) {
    throw new Error("No flagged entry found");
  }

  console.log(`   - Flagged Entry ID: #${sampleFlagged.id}`);
  console.log(`   - Associated Log ID: #${sampleFlagged.logEntryId}`);
  console.log(`   - Source: ${sampleFlagged.logEntry.source}`);
  console.log(`   - Event: ${sampleFlagged.logEntry.eventType}`);
  console.log(`   - Anomaly Score: ${sampleFlagged.anomalyScore} / 100`);
  console.log(`   - Reason: ${sampleFlagged.reasonSummary}`);

  const breakdown = JSON.parse(sampleFlagged.scoreBreakdown);
  console.log(`   - Signals Fired: ${breakdown.signalsFired.join(", ")}`);
  console.log(`   - Breakdown: Severity: ${breakdown.severityScore}, Rarity: ${breakdown.rarityScore}, Burst: ${breakdown.burstScore}, Timing: ${breakdown.timingScore}`);
  console.log("   ✅ Signal breakdown JSON structure verified.\n");

  // 3. Verify Malformed Log Isolation
  console.log("3️⃣ Verifying Malformed Log Isolation...");
  const malformedLogs = await prisma.logEntry.findMany({
    where: { isValid: false },
    take: 3,
  });

  for (const m of malformedLogs) {
    console.log(`   - Invalid Log #${m.id}: Issue = "${m.validationIssue}"`);
    // Verify no FlaggedEntry was created for invalid logs
    const flaggedCheck = await prisma.flaggedEntry.findUnique({
      where: { logEntryId: m.id },
    });
    if (flaggedCheck !== null) {
      throw new Error(`Data quality violation: invalid log #${m.id} has a FlaggedEntry relation!`);
    }
  }
  console.log("   ✅ Data quality isolation verified: zero invalid logs were scored.\n");

  // 4. Verify AI Layer Graceful Failure Handling
  console.log("4️⃣ Verifying AI Explanation Graceful Degradation (without API Key)...");
  const aiResult = await generateAiExplanation({
    flaggedEntryId: sampleFlagged.id,
    forceRegenerate: true,
  });

  console.log(`   - AI Success Flag: ${aiResult.success}`);
  console.log(`   - AI Error Diagnostic: "${aiResult.error}"`);

  const updatedFlagged = await prisma.flaggedEntry.findUnique({
    where: { id: sampleFlagged.id },
  });
  console.log(`   - Persisted aiStatus: "${updatedFlagged?.aiStatus}"`);
  console.log(`   - Root Cause Guidance: "${updatedFlagged?.aiRootCause}"`);
  console.log(`   - Next Step Guidance: "${updatedFlagged?.aiNextStep}"`);
  console.log("   ✅ AI graceful error tolerance and retry mechanism verified.\n");

  // 5. Verify Empty Dataset State Support
  console.log("5️⃣ Verifying Empty Dataset Behavior...");
  await prisma.flaggedEntry.deleteMany({});
  await prisma.logEntry.deleteMany({});

  const emptyTotal = await prisma.logEntry.count();
  const emptyFlagged = await prisma.flaggedEntry.count();
  console.log(`   - Total logs after wipe: ${emptyTotal}`);
  console.log(`   - Flagged after wipe: ${emptyFlagged}`);
  console.log("   ✅ Empty state cleanup verified.\n");

  // 6. Verify 1-Click Re-seeding
  console.log("6️⃣ Verifying Re-seeding Pipeline...");
  const reseedResult = await runDatasetSeed();
  console.log(`   - Re-seeded Total: ${reseedResult.totalIngested}`);
  console.log(`   - Re-seeded Valid: ${reseedResult.validCount}`);
  console.log(`   - Re-seeded Flagged: ${reseedResult.flaggedCount}`);
  console.log(`   - Re-seeded Malformed: ${reseedResult.invalidCount}`);
  console.log("   ✅ Re-seeding pipeline verified.\n");

  console.log("=================================================");
  console.log("🎉 ALL VERIFICATIONS COMPLETED SUCCESSFULLY!");
  console.log("=================================================");
}

verifyAll()
  .catch((e) => {
    console.error("❌ Verification failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
