import prisma from "./prisma";
import {
  RawLogInput,
  validateLogEntry,
  scoreLogEntries,
  ValidatedLogRecord,
} from "./anomaly-detection";

/**
 * ============================================================================
 * SYNTHETIC DATASET GENERATOR & SEEDING ENGINE
 * ============================================================================
 * 
 * Generates ~300 realistic logs spanning a 3-day simulation window.
 * - ~275 Normal traffic records (daytime 09:00 - 18:00, 200/201 HTTP status)
 * - 18 Injected Anomalies explicitly tagged across 4 distinct categories
 * - 7 Deliberately Malformed / Invalid logs to verify data-quality isolation
 */

export interface SeedLogDefinition {
  timestamp: string | null;
  source: string | null;
  eventType: string | null;
  severity: string | null;
  statusCode: number | string | null;
  rawMessage: string | null;
  categoryTag?: string; // For interview demonstration and seed inspection
}

export function generateSyntheticLogs(): SeedLogDefinition[] {
  const logs: SeedLogDefinition[] = [];
  const baseDate = new Date("2026-08-20T08:00:00.000Z");

  // Common baseline sources and endpoints for normal traffic
  const normalSources = [
    "192.168.1.10",
    "192.168.1.15",
    "10.0.4.22",
    "172.16.12.8",
    "finance-sync-worker",
    "frontend-web-client",
    "mobile-ios-app",
    "mobile-android-app",
  ];

  const normalEndpoints = [
    { method: "GET", path: "/api/users", status: 200, weight: 30 },
    { method: "GET", path: "/api/products", status: 200, weight: 35 },
    { method: "GET", path: "/api/health", status: 200, weight: 20 },
    { method: "GET", path: "/api/orders", status: 200, weight: 15 },
    { method: "POST", path: "/api/cart/items", status: 201, weight: 10 },
  ];

  // --------------------------------------------------------------------------
  // 1. GENERATE NORMAL TRAFFIC (~275 entries over 3 business days)
  // --------------------------------------------------------------------------
  let entryCounter = 0;
  for (let day = 0; day < 3; day++) {
    // 9 business hours per day (09:00 to 18:00 UTC)
    for (let hour = 9; hour < 18; hour++) {
      // 10-11 requests per business hour across regular clients
      const reqsThisHour = 10;
      for (let r = 0; r < reqsThisHour; r++) {
        entryCounter++;
        const minute = Math.floor((r * 60) / reqsThisHour) + (r % 3);
        const second = (r * 7) % 60;
        const entryDate = new Date(baseDate);
        entryDate.setUTCDate(baseDate.getUTCDate() + day);
        entryDate.setUTCHours(hour, minute, second, 0);

        const source = normalSources[(entryCounter + day) % normalSources.length];
        const ep = normalEndpoints[(entryCounter + r) % normalEndpoints.length];

        // 98% 200/201 OK, 2% mild 404 client not-found (normal background noise)
        const isNotFound = entryCounter % 40 === 0;
        const statusCode = isNotFound ? 404 : ep.status;
        const severity = isNotFound ? "info" : "info";
        const path = isNotFound ? `${ep.path}/item-does-not-exist` : ep.path;

        logs.push({
          timestamp: entryDate.toISOString(),
          source,
          eventType: `${ep.method} ${path}`,
          severity,
          statusCode,
          rawMessage: `HTTP ${ep.method} ${path} from ${source} [${statusCode}] HTTP/1.1`,
          categoryTag: "NORMAL_BASELINE",
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. INJECTED ANOMALIES (18 entries across 4 categories)
  // --------------------------------------------------------------------------

  // CATEGORY 1: Error Bursts (8 rapid 500s from 192.168.1.88 at /api/orders)
  // Day 1 at 14:15 UTC - Database connection pool lockup simulation
  const burstTime = new Date("2026-08-20T14:15:00.000Z").getTime();
  for (let i = 0; i < 8; i++) {
    const ts = new Date(burstTime + i * 12000); // 12 seconds apart
    logs.push({
      timestamp: ts.toISOString(),
      source: "192.168.1.88",
      eventType: "POST /api/orders",
      severity: "critical",
      statusCode: 500,
      rawMessage: `[CRITICAL_EXCEPTION] OrderService.checkout(): Connection pool timeout while acquiring lock for order_tx_${1000 + i}`,
      categoryTag: "ANOMALY_CATEGORY_1_ERROR_BURST",
    });
  }

  // CATEGORY 2: Rare Source / Endpoint Combos (External IPs touching sensitive endpoints)
  // External IP 45.33.32.156 attempting DB export and internal payment gateway
  logs.push({
    timestamp: "2026-08-21T11:42:15.000Z",
    source: "45.33.32.156",
    eventType: "POST /admin/database-export",
    severity: "warning",
    statusCode: 403,
    rawMessage: `HTTP POST /admin/database-export from untrusted external IP 45.33.32.156 [403 Forbidden]`,
    categoryTag: "ANOMALY_CATEGORY_2_RARE_COMBO",
  });

  logs.push({
    timestamp: "2026-08-21T11:43:02.000Z",
    source: "45.33.32.156",
    eventType: "GET /api/internal/payments/keys",
    severity: "warning",
    statusCode: 403,
    rawMessage: `HTTP GET /api/internal/payments/keys from 45.33.32.156 [403 Forbidden - IP not in VPC whitelist]`,
    categoryTag: "ANOMALY_CATEGORY_2_RARE_COMBO",
  });

  logs.push({
    timestamp: "2026-08-22T16:20:11.000Z",
    source: "185.220.101.5", // Known Tor exit node simulation
    eventType: "POST /api/v1/system/debug-eval",
    severity: "error",
    statusCode: 404,
    rawMessage: `HTTP POST /api/v1/system/debug-eval from 185.220.101.5 [404 Route Not Found]`,
    categoryTag: "ANOMALY_CATEGORY_2_RARE_COMBO",
  });

  logs.push({
    timestamp: "2026-08-22T16:20:45.000Z",
    source: "185.220.101.5",
    eventType: "GET /api/v1/auth/internal-creds",
    severity: "warning",
    statusCode: 403,
    rawMessage: `HTTP GET /api/v1/auth/internal-creds from 185.220.101.5 [403 Forbidden]`,
    categoryTag: "ANOMALY_CATEGORY_2_RARE_COMBO",
  });

  logs.push({
    timestamp: "2026-08-22T16:21:10.000Z",
    source: "185.220.101.5",
    eventType: "POST /api/v1/admin/sudo",
    severity: "warning",
    statusCode: 401,
    rawMessage: `HTTP POST /api/v1/admin/sudo from 185.220.101.5 [401 Unauthorized]`,
    categoryTag: "ANOMALY_CATEGORY_2_RARE_COMBO",
  });

  // CATEGORY 3: Off-Hours Spikes (2-4 AM UTC activity from daytime-only sync worker)
  // Source `finance-sync-worker` normally runs 09-17 UTC, suddenly executing heavy sync batch at 03:20 AM
  const offHoursTime = new Date("2026-08-22T03:20:00.000Z").getTime();
  for (let i = 0; i < 4; i++) {
    const ts = new Date(offHoursTime + i * 25000);
    logs.push({
      timestamp: ts.toISOString(),
      source: "finance-sync-worker",
      eventType: "POST /api/v1/ledger/batch-reconcile",
      severity: "warning",
      statusCode: 200,
      rawMessage: `finance-sync-worker initiated off-schedule ledger reconciliation job batch_${500 + i}`,
      categoryTag: "ANOMALY_CATEGORY_3_OFF_HOURS",
    });
  }

  // CATEGORY 4: Suspicious Status Patterns (Repeated 403 Forbidden brute-force scanning)
  // Source 198.51.100.77 attempting auth token tampering and admin probing
  const authProbeTime = new Date("2026-08-21T15:05:00.000Z").getTime();
  for (let i = 0; i < 5; i++) {
    const ts = new Date(authProbeTime + i * 7000);
    const ep = i < 3 ? "/api/v1/auth/tokens" : "/api/v1/admin/users";
    logs.push({
      timestamp: ts.toISOString(),
      source: "198.51.100.77",
      eventType: `POST ${ep}`,
      severity: "warning",
      statusCode: 403,
      rawMessage: `Failed access from 198.51.100.77 to ${ep} [403 Forbidden - Unauthorized Signature Attempt #${i + 1}]`,
      categoryTag: "ANOMALY_CATEGORY_4_SUSPICIOUS_403",
    });
  }

  // --------------------------------------------------------------------------
  // 3. DELIBERATELY MALFORMED / INVALID ENTRIES (7 entries to test data quality)
  // --------------------------------------------------------------------------
  logs.push({
    timestamp: null, // Missing timestamp
    source: "192.168.1.44",
    eventType: "GET /api/users",
    severity: "info",
    statusCode: 200,
    rawMessage: `GET /api/users from 192.168.1.44 [Missing timestamp header]`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "invalid-iso-timestamp-string-xyz", // Unparseable timestamp
    source: "10.0.0.99",
    eventType: "POST /api/orders",
    severity: "error",
    statusCode: 500,
    rawMessage: `POST /api/orders with corrupt timestamp`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "2026-08-20T12:00:00.000Z",
    source: "", // Missing source
    eventType: "GET /api/health",
    severity: "info",
    statusCode: 200,
    rawMessage: `GET /api/health with empty remote source`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "2026-08-21T10:15:00.000Z",
    source: "172.16.0.55",
    eventType: "POST /api/checkout",
    severity: "error",
    statusCode: "INTERNAL_SERVER_ERROR_500", // Non-numeric status code
    rawMessage: `POST /api/checkout [Corrupt non-numeric status code]`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "2026-08-21T10:16:00.000Z",
    source: "172.16.0.55",
    eventType: "GET /api/profile",
    severity: "error",
    statusCode: 9999, // Out-of-range status code
    rawMessage: `GET /api/profile [Invalid HTTP status code 9999]`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "2026-08-22T14:00:00.000Z",
    source: "192.168.1.77",
    eventType: null, // Missing eventType
    severity: "info",
    statusCode: 200,
    rawMessage: `Raw packet dump without HTTP method or eventType`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  logs.push({
    timestamp: "1900-01-01T00:00:00.000Z", // Out-of-bounds year
    source: "192.168.1.99",
    eventType: "GET /api/status",
    severity: "info",
    statusCode: 200,
    rawMessage: `Legacy clock skew timestamp from 1900`,
    categoryTag: "MALFORMED_DATA_QUALITY",
  });

  return logs;
}

/**
 * Executes full reset and seeding against Prisma SQLite database.
 * Can be called from CLI (seed.ts) or from API (/api/seed).
 */
export async function runDatasetSeed(): Promise<{
  totalIngested: number;
  validCount: number;
  invalidCount: number;
  flaggedCount: number;
}> {
  // 1. Wipe existing tables for clean idempotency
  await prisma.flaggedEntry.deleteMany({});
  await prisma.logEntry.deleteMany({});

  const synthetic = generateSyntheticLogs();

  // 2. Separate valid from invalid entries
  const validRecords: Array<{
    rawInput: SeedLogDefinition;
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

  for (const raw of synthetic) {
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

  // 3. Score valid entries using pure deterministic detection engine
  const scoredResults = scoreLogEntries(validRecords.map((v) => v.validated));

  // 4. Persist valid entries and their FlaggedEntry records
  let flaggedCount = 0;
  for (let i = 0; i < validRecords.length; i++) {
    const v = validRecords[i].validated;
    const score = scoredResults[i];

    const createdLog = await prisma.logEntry.create({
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
      await prisma.flaggedEntry.create({
        data: {
          logEntryId: createdLog.id,
          anomalyScore: score.anomalyScore,
          scoreBreakdown: JSON.stringify(score.scoreBreakdown),
          reasonSummary: score.reasonSummary,
          aiStatus: "pending",
        },
      });
    }
  }

  // 5. Persist invalid entries (isolated from anomaly detection)
  if (invalidEntriesToInsert.length > 0) {
    await prisma.logEntry.createMany({
      data: invalidEntriesToInsert,
    });
  }

  return {
    totalIngested: synthetic.length,
    validCount: validRecords.length,
    invalidCount: invalidEntriesToInsert.length,
    flaggedCount,
  };
}
