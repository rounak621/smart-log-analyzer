import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: "Invalid flagged entry ID" }, { status: 400 });
    }

    const body = await request.json();
    const { verdict } = body;

    const validVerdicts = ["true_positive", "false_positive", "unconfirmed"];
    if (!verdict || !validVerdicts.includes(verdict)) {
      return NextResponse.json(
        { error: "Invalid verdict. Must be one of: true_positive, false_positive, unconfirmed" },
        { status: 400 }
      );
    }

    const existing = await prisma.flaggedEntry.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: `FlaggedEntry #${id} not found` }, { status: 404 });
    }

    const verdictAt = verdict === "unconfirmed" ? null : new Date();

    const updated = await prisma.flaggedEntry.update({
      where: { id },
      data: {
        analystVerdict: verdict,
        verdictAt,
      },
      include: {
        logEntry: true,
      },
    });

    return NextResponse.json({
      success: true,
      flaggedEntry: updated,
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error(`[API Verdict] Error updating verdict for FlaggedEntry ${params.id}:`, err);
    return NextResponse.json(
      { error: `Failed to update analyst verdict: ${err}` },
      { status: 500 }
    );
  }
}
