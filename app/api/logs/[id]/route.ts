import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "Invalid log ID parameter" }, { status: 400 });
    }

    const log = await prisma.logEntry.findUnique({
      where: { id },
      include: {
        flaggedEntry: true,
      },
    });

    if (!log) {
      return NextResponse.json({ error: `Log entry #${id} not found` }, { status: 404 });
    }

    // Parse scoreBreakdown if flagged
    let parsedBreakdown = null;
    if (log.flaggedEntry?.scoreBreakdown) {
      try {
        parsedBreakdown = JSON.parse(log.flaggedEntry.scoreBreakdown);
      } catch {
        // Leave as null if parse fails
      }
    }

    return NextResponse.json({
      ...log,
      flaggedEntry: log.flaggedEntry
        ? {
            ...log.flaggedEntry,
            scoreBreakdownParsed: parsedBreakdown,
          }
        : null,
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error(`[API/logs/:id] Error fetching log #${params.id}:`, err);
    return NextResponse.json({ error: "Failed to fetch log detail" }, { status: 500 });
  }
}
