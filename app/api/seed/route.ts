import { NextResponse } from "next/server";
import { runDatasetSeed } from "@/lib/seed-data";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const stats = await runDatasetSeed();
    return NextResponse.json({
      success: true,
      message: "Synthetic dataset seeded successfully",
      stats,
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error("[API/seed] Error executing seed:", err);
    return NextResponse.json(
      { error: "Failed to seed dataset", details: err },
      { status: 500 }
    );
  }
}
