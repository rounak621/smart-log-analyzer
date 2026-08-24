import { runDatasetSeed } from "../lib/seed-data";
import prisma from "../lib/prisma";

async function main() {
  console.log("🌱 [Seed] Initializing synthetic dataset for Smart Log Analyzer...");
  const startTime = Date.now();

  const stats = await runDatasetSeed();

  const durationMs = Date.now() - startTime;
  console.log("✅ [Seed] Successfully seeded database in " + durationMs + "ms:");
  console.log(`   - Total Logs Ingested: ${stats.totalIngested}`);
  console.log(`   - Valid Baseline Logs: ${stats.validCount}`);
  console.log(`   - Malformed / Invalid: ${stats.invalidCount} (isolated with isValid=false)`);
  console.log(`   - Flagged Anomalies:   ${stats.flaggedCount} (composite score >= 50)`);
}

main()
  .catch((e) => {
    console.error("❌ [Seed] Error running seed script:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
