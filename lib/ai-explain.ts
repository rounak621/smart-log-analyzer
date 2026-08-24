import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import prisma from "./prisma";
import { ScoreBreakdown } from "./anomaly-detection";

/**
 * ============================================================================
 * SMART LOG ANALYZER & ANOMALY DETECTOR - AI EXPLANATION LAYER
 * ============================================================================
 * 
 * DESIGN RATIONALE:
 * Google Gemini is invoked EXCLUSIVELY for post-detection root cause analysis
 * and plain-English explanation generation.
 * Anomaly detection itself is 100% deterministic (lib/anomaly-detection.ts).
 * 
 * ERROR TOLERANCE:
 * Network errors, missing API keys, rate limits, or malformed LLM responses
 * are handled defensively: they update `aiStatus = "failed"` and store
 * human-actionable fallback diagnostics without crashing the application.
 * 
 * WHY GEMINI JSON MODE:
 * We use Gemini's native JSON response mode (responseMimeType: "application/json"
 * with a responseSchema) instead of relying purely on prompt instructions for JSON.
 * This is more reliable than text-based parsing because the model's output is
 * constrained at the decoding level to conform to the schema, eliminating issues
 * like markdown fencing, trailing commas, or conversational filler around the JSON.
 */

export interface AiExplanationPayload {
  explanation: string;
  rootCause: string;
  nextStep: string;
}

export interface ExplainRequestParams {
  flaggedEntryId: number;
  forceRegenerate?: boolean;
}

/**
 * Core function to generate an AI explanation for a single FlaggedEntry record.
 * Validates, calls Google Gemini API, defensively parses output, and persists results.
 */
export async function generateAiExplanation(params: ExplainRequestParams): Promise<{
  success: boolean;
  data?: AiExplanationPayload;
  error?: string;
}> {
  const { flaggedEntryId, forceRegenerate = false } = params;

  // 1. Fetch flagged entry and associated log entry from database
  const flagged = await prisma.flaggedEntry.findUnique({
    where: { id: flaggedEntryId },
    include: { logEntry: true },
  });

  if (!flagged) {
    return { success: false, error: `FlaggedEntry with ID ${flaggedEntryId} not found.` };
  }

  // 2. Return cached response if already generated and forceRegenerate is false
  if (
    !forceRegenerate &&
    flagged.aiStatus === "generated" &&
    flagged.aiExplanation &&
    flagged.aiRootCause &&
    flagged.aiNextStep
  ) {
    return {
      success: true,
      data: {
        explanation: flagged.aiExplanation,
        rootCause: flagged.aiRootCause,
        nextStep: flagged.aiNextStep,
      },
    };
  }

  const log = flagged.logEntry;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  // 3. Gracefully handle missing API key
  if (!apiKey || apiKey === "your-gemini-api-key-here") {
    const fallbackMessage =
      "Gemini API key is not configured. Add GEMINI_API_KEY to your .env file to enable Gemini AI root cause analysis.";

    await prisma.flaggedEntry.update({
      where: { id: flaggedEntryId },
      data: {
        aiStatus: "failed",
        aiExplanation: fallbackMessage,
        aiRootCause: "API key missing in environment configuration.",
        aiNextStep: "Provide a valid GEMINI_API_KEY in .env and click 'Retry AI Analysis'.",
      },
    });

    return { success: false, error: fallbackMessage };
  }

  // 4. Parse score breakdown metadata for prompt enrichment
  let parsedBreakdown: ScoreBreakdown | null = null;
  try {
    parsedBreakdown = JSON.parse(flagged.scoreBreakdown);
  } catch {
    // Non-fatal if breakdown string fails to parse
  }

  // 5. Construct enriched prompt
  // Model: gemini-2.5-flash — optimized for fast, structured JSON output with low latency.
  // Ideal for on-demand triage where response speed matters more than creative depth.
  const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const systemInstruction = `You are a Senior Site Reliability & Security Engineer triaging anomalous logs in a mission-critical cloud platform.
You will be provided with:
1. The raw log entry details
2. An anomaly score (0-100) and the exact signals that fired from our deterministic detection engine (Severity, Rarity, Burst, Timing)
3. Empirical baseline context

Your task: Provide a succinct, high-clarity technical triage assessment as a JSON object with three fields:
- "explanation": 1-2 concise sentences describing what is unusual and why, referencing the specific signals that triggered this anomaly.
- "rootCause": A realistic, probable technical root cause (e.g. cascading database connection exhaustion, credential stuffing script, misconfigured cron job, unhandled exception in microservice).
- "nextStep": A concrete, prioritized engineering action for the on-call engineer (e.g. 'Inspect DB connection pool metrics at 14:30 UTC', 'Block IP 45.33.32.156 at WAF and review auth logs').`;

  const userPrompt = `ANOMALOUS LOG ENTRY TO TRIAGE:
- ID: ${log.id}
- Timestamp: ${log.timestamp ? log.timestamp.toISOString() : "N/A"}
- Source: ${log.source}
- Event / Endpoint: ${log.eventType}
- HTTP Status Code: ${log.statusCode ?? "N/A"}
- Severity: ${log.severity}
- Raw Message: "${log.rawMessage}"

ANOMALY DETECTION ENGINE SIGNALS:
- Composite Anomaly Score: ${flagged.anomalyScore.toFixed(1)} / 100 (Threshold: 50.0)
- Machine Summary: ${flagged.reasonSummary}
- Signals Triggered: ${parsedBreakdown?.signalsFired.join(", ") || "Multiple"}
- Signal Breakdown:
  * Severity Score: ${parsedBreakdown?.severityScore ?? "N/A"} / ${parsedBreakdown?.maxSeverity ?? 35}
  * Rarity Score: ${parsedBreakdown?.rarityScore ?? "N/A"} / ${parsedBreakdown?.maxRarity ?? 25} (Occurrences: ${parsedBreakdown?.metadata.pairOccurrences ?? "N/A"}x)
  * Burst Score: ${parsedBreakdown?.burstScore ?? "N/A"} / ${parsedBreakdown?.maxBurst ?? 25} (Rolling 5-min count: ${parsedBreakdown?.metadata.rollingBurstCount ?? "N/A"} reqs)
  * Timing Score: ${parsedBreakdown?.timingScore ?? "N/A"} / ${parsedBreakdown?.maxTiming ?? 15} (Entry Hour: ${parsedBreakdown?.metadata.entryHourUTC ?? "N/A"}:00 UTC)

Generate the JSON triage payload now.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);

    const model = genAI.getGenerativeModel({
      model: modelName,
      systemInstruction,
      // Use Gemini's native JSON response mode with a schema constraint.
      // This is more reliable than prompt-only JSON extraction because the model's
      // decoding is structurally constrained to emit valid JSON matching the schema.
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: SchemaType.OBJECT,
          properties: {
            explanation: { type: SchemaType.STRING, description: "1-2 sentence plain-English explanation of the anomaly" },
            rootCause: { type: SchemaType.STRING, description: "Probable technical root cause" },
            nextStep: { type: SchemaType.STRING, description: "Concrete prioritized engineering action" },
          },
          required: ["explanation", "rootCause", "nextStep"],
        },
        temperature: 0.2,
        maxOutputTokens: 600,
      },
    });

    const result = await model.generateContent(userPrompt);
    const response = result.response;
    const rawText = response.text();

    const parsed = JSON.parse(rawText) as AiExplanationPayload;

    if (!parsed.explanation || !parsed.rootCause || !parsed.nextStep) {
      throw new Error("Gemini response missing required JSON fields (explanation, rootCause, nextStep)");
    }

    // 6. Persist generated analysis
    await prisma.flaggedEntry.update({
      where: { id: flaggedEntryId },
      data: {
        aiExplanation: parsed.explanation,
        aiRootCause: parsed.rootCause,
        aiNextStep: parsed.nextStep,
        aiStatus: "generated",
      },
    });

    return { success: true, data: parsed };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[AI-Explain] Error generating explanation for FlaggedEntry ${flaggedEntryId}:`, errorMessage);

    // Persist failure status with diagnostic info
    await prisma.flaggedEntry.update({
      where: { id: flaggedEntryId },
      data: {
        aiStatus: "failed",
        aiExplanation: `AI analysis failed: ${errorMessage}`,
        aiRootCause: "Failed to query Google Gemini API or parse structured output.",
        aiNextStep: "Check network connectivity, verify API key quota, and click 'Retry AI Analysis'.",
      },
    });

    return {
      success: false,
      error: `Failed to generate AI explanation: ${errorMessage}`,
    };
  }
}
