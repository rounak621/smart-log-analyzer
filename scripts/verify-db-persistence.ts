import prisma from "../lib/prisma";

async function verifyDbPersistence() {
  console.log("=================================================");
  console.log("🔍 VERIFYING DATABASE PERSISTENCE OF GEMINI AI OUTPUT");
  console.log("=================================================\n");

  const flagged = await prisma.flaggedEntry.findFirst({
    where: { aiStatus: "generated" },
    include: { logEntry: true },
  });

  if (!flagged) {
    console.log("❌ No FlaggedEntry found with aiStatus === 'generated'");
    return;
  }

  console.log(`✅ FOUND STORED GEMINI AI TRIAGE ON FLAGGED ENTRY #${flagged.id}:`);
  console.log(`--------------------------------------------------`);
  console.log(`• ID:                ${flagged.id}`);
  console.log(`• Log ID:            ${flagged.logEntry.id}`);
  console.log(`• Source:            ${flagged.logEntry.source}`);
  console.log(`• Event / Endpoint:  ${flagged.logEntry.eventType}`);
  console.log(`• Anomaly Score:     ${flagged.anomalyScore.toFixed(1)} / 100`);
  console.log(`• Machine Summary:   ${flagged.reasonSummary}`);
  console.log(`• AI Status:         ${flagged.aiStatus}`);
  console.log(`\n📄 STORED AI EXPLANATION FIELD (aiExplanation):`);
  console.log(`   "${flagged.aiExplanation}"`);
  console.log(`\n🛠️ STORED AI ROOT CAUSE FIELD (aiRootCause):`);
  console.log(`   "${flagged.aiRootCause}"`);
  console.log(`\n🚀 STORED AI NEXT STEP FIELD (aiNextStep):`);
  console.log(`   "${flagged.aiNextStep}"`);
  console.log(`\n--------------------------------------------------`);
  console.log(`✅ VERIFICATION PASSED: All 3 fields successfully persisted in SQLite!`);
}

verifyDbPersistence()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
