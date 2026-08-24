import { NextRequest, NextResponse } from "next/server";
import { generateAiExplanation } from "@/lib/ai-explain";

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

    let forceRegenerate = false;
    try {
      const body = await request.json();
      if (body && body.forceRegenerate === true) {
        forceRegenerate = true;
      }
    } catch {
      // Body is optional
    }

    const result = await generateAiExplanation({
      flaggedEntryId: id,
      forceRegenerate,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          error: result.error,
          aiStatus: "failed",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      success: true,
      aiStatus: "generated",
      data: result.data,
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error(`[API/flagged/:id/explain] Error processing AI explanation:`, err);
    return NextResponse.json(
      { error: "Internal server error generating AI explanation", details: err },
      { status: 500 }
    );
  }
}
