import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  RawLogInput,
  validateLogEntry,
  scoreLogEntries,
  ValidatedLogRecord,
  parseCsvLogs,
} from "@/lib/anomaly-detection";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let rawItems: RawLogInput[] = [];

    if (contentType.includes("text/csv") || contentType.includes("text/plain")) {
      const text = await request.text();
      rawItems = parseCsvLogs(text);
    } else {
      const body = await request.json();
      
      if (Array.isArray(body)) {
        rawItems = body;
      } else if (body && typeof body.csvContent === "string") {
        rawItems = parseCsvLogs(body.csvContent);
      } else if (body && Array.isArray(body.logs)) {
        rawItems = body.logs;
      } else if (body && typeof body === "object") {
        rawItems = [body as RawLogInput];
      } else {
        return NextResponse.json(
          { error: "Invalid payload: expected JSON array of log entries, { logs: [...] }, or CSV text" },
          { status: 400 }
        );
      }
    }

    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "No log items found in request payload" },
        { status: 400 }
      );
    }

    // 1. Separate valid from malformed entries
    const validRecords: Array<{
      rawInput: RawLogInput;
      validated: ValidatedLogRecord;
    }> = [];

    const invalidEntriesToInsert: Array<{
      timestamp: Date | null;
      source: string;
      eventType: string;
      severity: string;
      statusCode: number | null;
      rawMessage: string;
      isValid: boolean;
      validationIssue: string | null;
    }> = [];

    for (const raw of rawItems) {
      const res = validateLogEntry(raw);
      if (res.isValid && res.parsedEntry.timestamp) {
        validRecords.push({
          rawInput: raw,
          validated: {
            timestamp: res.parsedEntry.timestamp,
            source: res.parsedEntry.source,
            eventType: res.parsedEntry.eventType,
            severity: res.parsedEntry.severity,
            statusCode: res.parsedEntry.statusCode,
            rawMessage: res.parsedEntry.rawMessage,
            isValid: true,
          },
        });
      } else {
        invalidEntriesToInsert.push({
          timestamp: res.parsedEntry.timestamp,
          source: res.parsedEntry.source,
          eventType: res.parsedEntry.eventType,
          severity: res.parsedEntry.severity,
          statusCode: res.parsedEntry.statusCode,
          rawMessage: res.parsedEntry.rawMessage,
          isValid: false,
          validationIssue: res.validationIssue,
        });
      }
    }

    // 2. Score valid entries using pure deterministic detection engine
    const scoredResults = scoreLogEntries(validRecords.map((v) => v.validated));

    // 3. Persist valid entries and FlaggedEntry records in SQLite transaction
    let flaggedCount = 0;
    const insertedValidLogs: Array<{ id: number; flagged: boolean; anomalyScore?: number }> = [];

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < validRecords.length; i++) {
        const v = validRecords[i].validated;
        const score = scoredResults[i];

        const createdLog = await tx.logEntry.create({
          data: {
            timestamp: v.timestamp,
            source: v.source,
            eventType: v.eventType,
            severity: v.severity,
            statusCode: v.statusCode,
            rawMessage: v.rawMessage,
            isValid: true,
            validationIssue: null,
          },
        });

        if (score.isFlagged) {
          flaggedCount++;
          await tx.flaggedEntry.create({
            data: {
              logEntryId: createdLog.id,
              anomalyScore: score.anomalyScore,
              scoreBreakdown: JSON.stringify(score.scoreBreakdown),
              reasonSummary: score.reasonSummary,
              aiStatus: "pending",
            },
          });
          insertedValidLogs.push({ id: createdLog.id, flagged: true, anomalyScore: score.anomalyScore });
        } else {
          insertedValidLogs.push({ id: createdLog.id, flagged: false });
        }
      }

      // 4. Persist invalid entries (isolated from anomaly scoring)
      if (invalidEntriesToInsert.length > 0) {
        await tx.logEntry.createMany({
          data: invalidEntriesToInsert,
        });
      }
    });

    return NextResponse.json({
      success: true,
      message: `Ingested ${rawItems.length} log entries successfully.`,
      stats: {
        ingestedCount: rawItems.length,
        validCount: validRecords.length,
        invalidCount: invalidEntriesToInsert.length,
        flaggedCount,
      },
      insertedSummary: insertedValidLogs.slice(0, 10), // Preview first 10
    });
  } catch (error: unknown) {
    const err = error instanceof Error ? error.message : String(error);
    console.error("[API/logs/ingest] Error during ingestion:", err);
    return NextResponse.json(
      { error: "Failed to ingest logs", details: err },
      { status: 500 }
    );
  }
}
