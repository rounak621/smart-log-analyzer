import prisma from "../lib/prisma";
import { generateAiExplanation } from "../lib/ai-explain";

async function testGeminiIntegration() {
  console.log("=== Testing Gemini AI Integration ===\n");

  // Find the first flagged entry
  const flagged = await prisma.flaggedEntry.findFirst({
    include: { logEntry: true },
    orderBy: { anomalyScore: "desc" },
  });

  if (!flagged) {
    console.log("No flagged entries found. Run 'npm run seed' first.");
    return;
  }

  console.log(`Testing with FlaggedEntry #${flagged.id} (Score: ${flagged.anomalyScore.toFixed(1)}):`);
  console.log(`  Log #${flagged.logEntry.id}: ${flagged.logEntry.source} | ${flagged.logEntry.eventType} [${flagged.logEntry.statusCode}]`);
  console.log(`  Reason: ${flagged.reasonSummary}\n`);

  const result = await generateAiExplanation({
    flaggedEntryId: flagged.id,
    forceRegenerate: true,
  });

  if (result.success && result.data) {
    console.log("✅ Gemini AI Response (parsed JSON):");
    console.log(`  Explanation: ${result.data.explanation}`);
    console.log(`  Root Cause:  ${result.data.rootCause}`);
    console.log(`  Next Step:   ${result.data.nextStep}`);
  } else {
    console.log(`❌ AI Generation Result: ${result.error}`);
    console.log("   (This is expected if GEMINI_API_KEY is not set in .env)");
  }
}

testGeminiIntegration()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
