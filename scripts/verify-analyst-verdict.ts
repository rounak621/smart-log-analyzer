import prisma from "../lib/prisma";

async function testVerdict() {
  console.log("=== Testing Analyst Verdict Tracking ===");
  const flagged = await prisma.flaggedEntry.findFirst();
  if (!flagged) {
    console.log("No flagged entries found.");
    return;
  }

  // Update verdict to true_positive
  const updated = await prisma.flaggedEntry.update({
    where: { id: flagged.id },
    data: { analystVerdict: "true_positive", verdictAt: new Date() },
  });

  console.log(`Updated FlaggedEntry #${updated.id} verdict to '${updated.analystVerdict}' at ${updated.verdictAt}`);

  // Query stats
  const total = await prisma.flaggedEntry.count();
  const truePos = await prisma.flaggedEntry.count({ where: { analystVerdict: "true_positive" } });
  const falsePos = await prisma.flaggedEntry.count({ where: { analystVerdict: "false_positive" } });
  const reviewed = truePos + falsePos;
  const precision = reviewed > 0 ? (truePos / reviewed) * 100 : 0;

  console.log(`Live Metrics: ${reviewed}/${total} reviewed | ${truePos} True Positives | Precision: ${precision.toFixed(1)}%`);
}

testVerdict()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
