import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ANOMALY_THRESHOLDS } from "@/lib/anomaly-detection";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const totalEntries = await prisma.logEntry.count();

    // If empty dataset, return clean zero-state gracefully
    if (totalEntries === 0) {
      return NextResponse.json({
        totalEntries: 0,
        validEntries: 0,
        invalidEntries: 0,
        flaggedEntries: 0,
        criticalAnomalies: 0,
        moderateAnomalies: 0,
        avgAnomalyScore: 0,
        lastIngestedAt: null,
        topSignals: [],
      });
    }

    const [
      validEntries,
      invalidEntries,
      flaggedEntries,
      criticalAnomalies,
      moderateAnomalies,
      avgScoreResult,
      lastLog,
      allFlagged,
    ] = await Promise.all([
      prisma.logEntry.count({ where: { isValid: true } }),
      prisma.logEntry.count({ where: { isValid: false } }),
      prisma.flaggedEntry.count(),
      prisma.flaggedEntry.count({
        where: { anomalyScore: { gte: ANOMALY_THRESHOLDS.CRITICAL_THRESHOLD } },
      }),
      prisma.flaggedEntry.count({
        where: {
          anomalyScore: {
            gte: ANOMALY_THRESHOLDS.FLAG_THRESHOLD,
            lt: ANOMALY_THRESHOLDS.CRITICAL_THRESHOLD,
          },
        },
      }),
      prisma.flaggedEntry.aggregate({
        _avg: { anomalyScore: true },
      }),
      prisma.logEntry.findFirst({
        orderBy: { createdAt: "desc" },
        select: { timestamp: true, createdAt: true },
      }),
      prisma.flaggedEntry.findMany({
        select: { scoreBreakdown: true, reasonSummary: true },
      }),
    ]);

    // Aggregate triggered signals across flagged records
    const signalCounts: Record<string, number> = {
      SEVERITY: 0,
      RARITY: 0,
      BURST: 0,
      TIMING: 0,
    };

    for (const f of allFlagged) {
      try {
        const parsed = JSON.parse(f.scoreBreakdown);
        if (Array.isArray(parsed.signalsFired)) {
          for (const s of parsed.signalsFired) {
            if (signalCounts[s] !== undefined) signalCounts[s]++;
          }
        }
      } catch {
        // ignore JSON parse error in breakdown aggregation
      }
    }

    const lastIngestedAt = lastLog?.timestamp || lastLog?.createdAt || null;

    return NextResponse.json({
      totalEntries,
      validEntries,
      invalidEntries,
      flaggedEntries,
      criticalAnomalies,
      moderateAnomalies,
      avgAnomalyScore: Number((avgScoreResult._avg.anomalyScore ?? 0).toFixed(1)),
      lastIngestedAt,
      topSignals: Object.entries(signalCounts).map(([signal, count]) => ({ signal, count })),
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error("[API/stats] Error fetching stats:", err);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
