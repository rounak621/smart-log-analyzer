/**
 * ============================================================================
 * SMART LOG ANALYZER & ANOMALY DETECTOR - DETECTION ENGINE
 * ============================================================================
 * 
 * DESIGN RATIONALE:
 * This module is 100% deterministic and pure (no AI, no side-effects, no network).
 * AI is deliberately isolated to the post-detection explanation layer (lib/ai-explain.ts).
 * 
 * COMPOSITE SCORING MODEL (Total: 0 to 100 points):
 * 1. Severity Weight   (Max: 35 pts) - Penalizes high-impact HTTP errors (500s, 403s, 401s)
 * 2. Rarity Score     (Max: 25 pts) - Penalizes statistically rare (source, eventType) combinations
 * 3. Burst Score      (Max: 25 pts) - Penalizes rapid-fire request clusters in rolling 5-min windows
 * 4. Timing Anomaly   (Max: 15 pts) - Penalizes activity during off-hours (00:00-05:00) from daytime sources
 * 
 * THRESHOLD:
 * An entry with a composite score >= 50.0 is flagged as an anomaly.
 * - Score 75 - 100: CRITICAL Anomaly (Multiple strong risk signals combined)
 * - Score 50 - 74:  MODERATE Anomaly (Significant deviation requiring operator attention)
 * - Score < 50:     NORMAL Traffic (Ignored / stored as baseline)
 */

export const ANOMALY_THRESHOLDS = {
  FLAG_THRESHOLD: 50.0,
  CRITICAL_THRESHOLD: 75.0,
} as const;

export const SIGNAL_WEIGHTS = {
  SEVERITY_MAX: 35,
  RARITY_MAX: 25,
  BURST_MAX: 25,
  TIMING_MAX: 15,
} as const;

// Types for Raw Ingest vs Validated Entry vs Scored Output
export interface RawLogInput {
  id?: number;
  timestamp?: string | Date | null;
  source?: string | null;
  eventType?: string | null;
  severity?: string | null;
  statusCode?: number | string | null;
  rawMessage?: string | null;
}

export interface ValidationResult {
  isValid: boolean;
  validationIssue: string | null;
  parsedEntry: {
    timestamp: Date | null;
    source: string;
    eventType: string;
    severity: string;
    statusCode: number | null;
    rawMessage: string;
  };
}

export interface ScoreBreakdown {
  severityScore: number;
  maxSeverity: number;
  rarityScore: number;
  maxRarity: number;
  burstScore: number;
  maxBurst: number;
  timingScore: number;
  maxTiming: number;
  totalScore: number;
  threshold: number;
  signalsFired: Array<"SEVERITY" | "RARITY" | "BURST" | "TIMING">;
  metadata: {
    rollingBurstCount?: number;
    pairOccurrences?: number;
    pairFrequencyPercent?: number;
    entryHourUTC?: number;
    isOffHours?: boolean;
    datasetSingletonRatio?: number;
    confidenceFactor?: number;
  };
}

export interface ScoredAnomalyResult {
  anomalyScore: number;
  isFlagged: boolean;
  scoreBreakdown: ScoreBreakdown;
  reasonSummary: string;
}

export interface ValidatedLogRecord {
  id?: number;
  timestamp: Date;
  source: string;
  eventType: string;
  severity: string;
  statusCode: number | null;
  rawMessage: string;
  isValid: true;
}

/**
 * Validates raw log inputs before ingestion or anomaly processing.
 * Invalid entries are isolated to prevent dirty data from corrupting statistical baselines.
 */
export function validateLogEntry(raw: RawLogInput): ValidationResult {
  const issues: string[] = [];

  // 1. Source validation
  const source = (raw.source ?? "").trim();
  if (!source) {
    issues.push("Missing source identifier (IP or service name required)");
  }

  // 2. EventType / Route validation
  const eventType = (raw.eventType ?? "").trim();
  if (!eventType) {
    issues.push("Missing eventType or request route");
  }

  // 3. Timestamp validation
  let parsedTimestamp: Date | null = null;
  if (!raw.timestamp) {
    issues.push("Missing timestamp field");
  } else {
    const d = new Date(raw.timestamp);
    if (isNaN(d.getTime())) {
      issues.push(`Malformed or unparseable timestamp: "${raw.timestamp}"`);
    } else {
      // Basic sanity check: year should be reasonable (2000 - 2100)
      const year = d.getUTCFullYear();
      if (year < 2000 || year > 2100) {
        issues.push(`Out-of-range timestamp year: ${year}`);
      } else {
        parsedTimestamp = d;
      }
    }
  }

  // 4. Status Code validation
  let parsedStatusCode: number | null = null;
  if (raw.statusCode !== undefined && raw.statusCode !== null && raw.statusCode !== "") {
    const num = typeof raw.statusCode === "number" ? raw.statusCode : Number(raw.statusCode);
    if (isNaN(num) || !Number.isInteger(num) || num < 100 || num > 599) {
      issues.push(`Malformed status code: "${raw.statusCode}" (expected integer between 100-599)`);
    } else {
      parsedStatusCode = num;
    }
  }

  // 5. Severity normalisation
  let severity = (raw.severity ?? "").toLowerCase().trim();
  if (!severity) {
    if (parsedStatusCode) {
      if (parsedStatusCode >= 500) severity = "critical";
      else if (parsedStatusCode === 403 || parsedStatusCode === 401) severity = "warning";
      else if (parsedStatusCode >= 400) severity = "warning";
      else severity = "info";
    } else {
      severity = "info";
    }
  }

  const rawMessage = raw.rawMessage || `${eventType} from ${source} [${parsedStatusCode ?? "N/A"}]`;
  const isValid = issues.length === 0 && parsedTimestamp !== null;

  return {
    isValid,
    validationIssue: isValid ? null : issues.join("; "),
    parsedEntry: {
      timestamp: parsedTimestamp,
      source: source || "UNKNOWN",
      eventType: eventType || "UNKNOWN",
      severity,
      statusCode: parsedStatusCode,
      rawMessage,
    },
  };
}

/**
 * SIGNAL 1: Severity Score (Max: 35 pts)
 * 
 * Evaluates HTTP status codes and severity labels.
 * 5xx server errors represent immediate system failures (35 pts).
 * 403 Forbidden indicates potential credential stuffing or unauthorized scanning (25 pts).
 * 401 Unauthorized indicates auth failures (20 pts).
 * 404/4xx indicates client missing routes or bad requests (10-15 pts).
 * 2xx/3xx indicates normal operation (0 pts).
 */
export function calculateSeverityScore(statusCode: number | null, severity: string): number {
  let statusScore = 0;
  if (statusCode !== null) {
    if (statusCode >= 500) statusScore = SIGNAL_WEIGHTS.SEVERITY_MAX; // 35 pts
    else if (statusCode === 403) statusScore = 25;
    else if (statusCode === 401) statusScore = 20;
    else if (statusCode === 404) statusScore = 10;
    else if (statusCode >= 400 && statusCode < 500) statusScore = 15;
    else if (statusCode >= 200 && statusCode < 400) statusScore = 0;
  }

  // String severity fallback or override
  let stringScore = 0;
  switch (severity.toLowerCase().trim()) {
    case "critical":
    case "fatal":
      stringScore = SIGNAL_WEIGHTS.SEVERITY_MAX; // 35 pts
      break;
    case "error":
      stringScore = 30;
      break;
    case "warning":
    case "warn":
      stringScore = 15;
      break;
    case "info":
    case "debug":
    default:
      stringScore = 0;
      break;
  }

  return Math.max(statusScore, stringScore);
}

/**
 * SIGNAL 2: Rarity Score (Max: 25 pts)
 * 
 * Computes frequency distribution of (source, eventType) tuples across the dataset.
 * An unfamiliar IP probing sensitive endpoints (e.g. /admin, /api/payments)
 * or a rare pairing that occurs only 1-2 times (<1% of total entries) gets highest rarity penalty.
 * 
 * DESIGN RATIONALE & DATASET-RELATIVE CALIBRATION:
 * Rarity is only a meaningful signal when singleton pairs are the exception rather than the norm.
 * In high-cardinality datasets where nearly every client/IP is a one-off (e.g. public web traffic),
 * being a singleton is not statistically anomalous. We calibrate the base rarity score using
 * `datasetConfidenceFactor` (clamped 0.3 to 1.0 based on `1 - singletonRatio`).
 * - Concentrated/repeat datasets (low singleton ratio): confidenceFactor -> 1.0 (full rarity weight).
 * - Dispersed/one-off datasets (high singleton ratio): confidenceFactor -> 0.3 (dampened by up to 70%).
 */
export function calculateRarityScore(
  source: string,
  eventType: string,
  pairFrequencyMap: Map<string, number>,
  totalEntriesCount: number,
  confidenceFactor = 1.0
): { score: number; occurrences: number; frequencyPercent: number; confidenceFactor: number; baseScore: number } {
  const key = `${source}::${eventType}`;
  const occurrences = pairFrequencyMap.get(key) ?? 1;
  const total = Math.max(totalEntriesCount, 1);
  const frequencyPercent = (occurrences / total) * 100;

  let baseScore = 0;
  if (occurrences === 1) {
    // Single isolated occurrence across the entire dataset
    baseScore = SIGNAL_WEIGHTS.RARITY_MAX; // 25 pts
  } else if (occurrences <= 3 && frequencyPercent <= 1.0) {
    baseScore = 20;
  } else if (occurrences <= 8 && frequencyPercent <= 3.0) {
    baseScore = 15;
  } else if (occurrences <= 15 && frequencyPercent <= 6.0) {
    baseScore = 8;
  } else {
    baseScore = 0;
  }

  // Apply dataset confidence multiplier (scaled down when dataset has mostly singletons)
  const finalScore = Math.round(baseScore * confidenceFactor);

  return {
    score: finalScore,
    occurrences,
    frequencyPercent: Number(frequencyPercent.toFixed(2)),
    confidenceFactor: Number(confidenceFactor.toFixed(2)),
    baseScore,
  };
}

/**
 * SIGNAL 3: Burst Score (Max: 25 pts)
 * 
 * Uses a rolling 5-minute preceding window [T - 5min, T] per source.
 * 
 * JUSTIFICATION:
 * In typical distributed workloads, individual client sources emit sporadic requests (< 3 reqs / 5m).
 * A sudden burst of >= 6 requests in 5 minutes indicates an automated script, retry storm, or DoS attempt.
 * Burst Score scaling:
 * - >= 8 requests in 5m: 25 pts (Severe burst)
 * - >= 5 requests in 5m: 18 pts (Moderate burst)
 * - >= 3 requests in 5m: 10 pts (Mild spike)
 * - < 3 requests in 5m: 0 pts
 */
export function calculateBurstScore(
  currentTimestamp: Date,
  source: string,
  sourceTimestamps: Date[]
): { score: number; rollingCount: number } {
  const currentTimeMs = currentTimestamp.getTime();
  const windowStartMs = currentTimeMs - 5 * 60 * 1000; // 5 minutes prior

  // Count requests from this source within the 5-minute window
  let rollingCount = 0;
  for (const t of sourceTimestamps) {
    const tMs = t.getTime();
    if (tMs >= windowStartMs && tMs <= currentTimeMs) {
      rollingCount++;
    }
  }

  let score = 0;
  if (rollingCount >= 8) {
    score = SIGNAL_WEIGHTS.BURST_MAX; // 25 pts
  } else if (rollingCount >= 5) {
    score = 18;
  } else if (rollingCount >= 3) {
    score = 10;
  } else {
    score = 0;
  }

  return { score, rollingCount };
}

/**
 * SIGNAL 4: Timing Anomaly Score (Max: 15 pts)
 * 
 * Evaluates whether the request occurs during off-hours (00:00 to 05:00 UTC/local),
 * combined with whether the source predominantly operates during daytime hours (08:00 to 19:00).
 * 
 * If a source is normally daytime-only and suddenly fires at 03:00 AM -> 15 pts.
 */
export function calculateTimingScore(
  currentTimestamp: Date,
  sourceDaytimeRatio: number // Ratio of this source's requests that happen between 08:00 - 19:00 (0.0 to 1.0)
): { score: number; entryHourUTC: number; isOffHours: boolean } {
  const entryHourUTC = currentTimestamp.getUTCHours();
  const isOffHours = entryHourUTC >= 0 && entryHourUTC <= 5; // 12am to 5am

  let score = 0;
  if (isOffHours) {
    // If source is established as predominantly daytime (> 65% daytime traffic), off-hours is highly anomalous
    if (sourceDaytimeRatio >= 0.65) {
      score = SIGNAL_WEIGHTS.TIMING_MAX; // 15 pts
    } else {
      score = 8; // Mild off-hours penalty for general sources
    }
  }

  return { score, entryHourUTC, isOffHours };
}

/**
 * Generates a descriptive, concise reason summary from triggered signals.
 */
function buildReasonSummary(
  severityScore: number,
  rarityScore: number,
  burstScore: number,
  timingScore: number,
  entry: ValidatedLogRecord,
  meta: { rollingBurstCount: number; pairOccurrences: number; entryHourUTC: number }
): string {
  const reasons: string[] = [];

  if (severityScore >= 25) {
    if (entry.statusCode && entry.statusCode >= 500) {
      reasons.push(`HTTP ${entry.statusCode} server error`);
    } else if (entry.statusCode === 403) {
      reasons.push(`Forbidden (403) access violation`);
    } else {
      reasons.push(`Critical severity flag`);
    }
  }

  if (burstScore >= 18) {
    reasons.push(`Rapid burst of ${meta.rollingBurstCount} reqs/5m`);
  } else if (burstScore >= 10) {
    reasons.push(`High request frequency (${meta.rollingBurstCount} in 5m)`);
  }

  if (rarityScore >= 20) {
    reasons.push(`Unusual endpoint ${entry.eventType} from ${entry.source} (${meta.pairOccurrences}x total)`);
  }

  if (timingScore >= 12) {
    const formattedHour = meta.entryHourUTC.toString().padStart(2, "0") + ":00 UTC";
    reasons.push(`Off-hours activity at ${formattedHour}`);
  }

  if (reasons.length === 0) {
    return `Low composite variance on ${entry.eventType}`;
  }

  return reasons.join(" + ");
}

/**
 * Full Pipeline: Scores an array of validated log entries.
 * Precomputes dataset frequency distributions and per-source temporal profiles in O(N).
 */
export function scoreLogEntries(entries: ValidatedLogRecord[]): ScoredAnomalyResult[] {
  if (entries.length === 0) return [];

  // Phase 1: Build statistical maps across the dataset
  const pairFrequencyMap = new Map<string, number>();
  const sourceTimestampsMap = new Map<string, Date[]>();
  const sourceDaytimeCountMap = new Map<string, { daytime: number; total: number }>();

  for (const entry of entries) {
    // 1. (Source, EventType) frequency
    const pairKey = `${entry.source}::${entry.eventType}`;
    pairFrequencyMap.set(pairKey, (pairFrequencyMap.get(pairKey) ?? 0) + 1);

    // 2. Source timestamp lists (sorted chronologically)
    if (!sourceTimestampsMap.has(entry.source)) {
      sourceTimestampsMap.set(entry.source, []);
    }
    sourceTimestampsMap.get(entry.source)!.push(entry.timestamp);

    // 3. Source daytime vs total hour distribution (08:00 - 19:00 UTC)
    const hour = entry.timestamp.getUTCHours();
    const isDay = hour >= 8 && hour <= 19;
    const curr = sourceDaytimeCountMap.get(entry.source) || { daytime: 0, total: 0 };
    curr.total += 1;
    if (isDay) curr.daytime += 1;
    sourceDaytimeCountMap.set(entry.source, curr);
  }

  // Sort timestamps per source for fast window queries
  for (const [, tsList] of sourceTimestampsMap) {
    tsList.sort((a, b) => a.getTime() - b.getTime());
  }

  // 4. Compute dataset-level singleton ratio & confidence factor
  const totalDistinctPairs = pairFrequencyMap.size;
  let singletonPairCount = 0;
  for (const [, count] of pairFrequencyMap) {
    if (count === 1) singletonPairCount++;
  }
  const singletonRatio = totalDistinctPairs > 0 ? singletonPairCount / totalDistinctPairs : 0;
  // Clamp between 0.3 (high-cardinality/dispersed dataset) and 1.0 (concentrated baseline dataset)
  const datasetConfidenceFactor = Math.max(0.3, Math.min(1.0, 1 - singletonRatio));

  // Phase 2: Compute composite scores for each entry
  const results: ScoredAnomalyResult[] = [];

  for (const entry of entries) {
    // 1. Severity Score (0 - 35)
    const severityScore = calculateSeverityScore(entry.statusCode, entry.severity);

    // 2. Rarity Score (0 - 25, calibrated by datasetConfidenceFactor)
    const rarityResult = calculateRarityScore(
      entry.source,
      entry.eventType,
      pairFrequencyMap,
      entries.length,
      datasetConfidenceFactor
    );

    // 3. Burst Score (0 - 25)
    const sourceTimestamps = sourceTimestampsMap.get(entry.source) || [];
    const burstResult = calculateBurstScore(entry.timestamp, entry.source, sourceTimestamps);

    // 4. Timing Score (0 - 15)
    const hourStats = sourceDaytimeCountMap.get(entry.source) || { daytime: 0, total: 1 };
    const daytimeRatio = hourStats.total > 0 ? hourStats.daytime / hourStats.total : 0.5;
    const timingResult = calculateTimingScore(entry.timestamp, daytimeRatio);

    // Composite Sum (capped at 100)
    const totalScore = Math.min(
      100,
      severityScore + rarityResult.score + burstResult.score + timingResult.score
    );

    const signalsFired: Array<"SEVERITY" | "RARITY" | "BURST" | "TIMING"> = [];
    if (severityScore > 0) signalsFired.push("SEVERITY");
    if (rarityResult.score > 0) signalsFired.push("RARITY");
    if (burstResult.score > 0) signalsFired.push("BURST");
    if (timingResult.score > 0) signalsFired.push("TIMING");

    const breakdown: ScoreBreakdown = {
      severityScore,
      maxSeverity: SIGNAL_WEIGHTS.SEVERITY_MAX,
      rarityScore: rarityResult.score,
      maxRarity: SIGNAL_WEIGHTS.RARITY_MAX,
      burstScore: burstResult.score,
      maxBurst: SIGNAL_WEIGHTS.BURST_MAX,
      timingScore: timingResult.score,
      maxTiming: SIGNAL_WEIGHTS.TIMING_MAX,
      totalScore,
      threshold: ANOMALY_THRESHOLDS.FLAG_THRESHOLD,
      signalsFired,
      metadata: {
        rollingBurstCount: burstResult.rollingCount,
        pairOccurrences: rarityResult.occurrences,
        pairFrequencyPercent: rarityResult.frequencyPercent,
        entryHourUTC: timingResult.entryHourUTC,
        isOffHours: timingResult.isOffHours,
        datasetSingletonRatio: Number(singletonRatio.toFixed(2)),
        confidenceFactor: Number(datasetConfidenceFactor.toFixed(2)),
      },
    };

    const reasonSummary = buildReasonSummary(
      severityScore,
      rarityResult.score,
      burstResult.score,
      timingResult.score,
      entry,
      {
        rollingBurstCount: burstResult.rollingCount,
        pairOccurrences: rarityResult.occurrences,
        entryHourUTC: timingResult.entryHourUTC,
      }
    );

    results.push({
      anomalyScore: totalScore,
      isFlagged: totalScore >= ANOMALY_THRESHOLDS.FLAG_THRESHOLD,
      scoreBreakdown: breakdown,
      reasonSummary,
    });
  }

  return results;
}

/**
 * Helper to parse CSV log data (e.g. log-data.csv) into RawLogInput objects.
 * Maps:
 * - timestamp   <- Timestamp (e.g. '2023-01-01 00:00:00' -> UTC ISO)
 * - source      <- IP_Address
 * - eventType   <- Request_Type (Note: dataset has no path field, so Request_Type like 'GET'/'POST' represents eventType)
 * - statusCode  <- Status_Code (Integer)
 * - severity    <- derived from Status_Code (5xx critical, 4xx warning, 2xx/3xx info)
 * - rawMessage  <- reconstructed from all columns including User_Agent, Session_ID, Location
 */
export function parseCsvLogs(csvContent: string): RawLogInput[] {
  const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const headerLine = lines[0].toLowerCase();
  const headers = headerLine.split(",").map((h) => h.trim().replace(/['"]/g, ""));
  
  // Find column indices
  const tsIdx = headers.findIndex((h) => h.includes("timestamp") || h.includes("date") || h.includes("time"));
  const ipIdx = headers.findIndex((h) => h.includes("ip") || h.includes("source") || h.includes("host"));
  const reqIdx = headers.findIndex((h) => h.includes("request") || h.includes("event") || h.includes("method"));
  const statusIdx = headers.findIndex((h) => h.includes("status") || h.includes("code"));
  const uaIdx = headers.findIndex((h) => h.includes("user_agent") || h.includes("agent") || h.includes("browser"));
  const sessionIdx = headers.findIndex((h) => h.includes("session"));
  const locIdx = headers.findIndex((h) => h.includes("location") || h.includes("country") || h.includes("city"));

  const hasHeader = tsIdx !== -1 || ipIdx !== -1 || reqIdx !== -1 || statusIdx !== -1;
  const startIndex = hasHeader ? 1 : 0;

  const rawLogs: RawLogInput[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const cols = line.split(",").map((c) => c.trim().replace(/^["']|["']$/g, ""));
    if (cols.length < 2) continue;

    // Extract by detected index or standard fallback positions
    const rawTs = (tsIdx !== -1 ? cols[tsIdx] : cols[0]) || "";
    const source = (ipIdx !== -1 ? cols[ipIdx] : cols[1]) || "";
    const eventType = (reqIdx !== -1 ? cols[reqIdx] : cols[2]) || "GET";
    const statusCodeRaw = (statusIdx !== -1 ? cols[statusIdx] : cols[3]) || null;
    const userAgent = uaIdx !== -1 ? cols[uaIdx] : cols[4] || "";
    const sessionId = sessionIdx !== -1 ? cols[sessionIdx] : cols[5] || "";
    const location = locIdx !== -1 ? cols[locIdx] : cols[6] || "";

    // Normalize timestamp to ISO string (handle space between date and time)
    let formattedTs: string | null = null;
    if (rawTs) {
      if (rawTs.includes(" ") && !rawTs.includes("T")) {
        // e.g. "2023-01-01 00:00:00" -> "2023-01-01T00:00:00.000Z"
        formattedTs = `${rawTs.replace(" ", "T")}Z`;
      } else {
        formattedTs = rawTs;
      }
    }

    const statusCodeNum = statusCodeRaw ? parseInt(statusCodeRaw, 10) : null;
    let severity = "info";
    if (statusCodeNum) {
      if (statusCodeNum >= 500) severity = "critical";
      else if (statusCodeNum === 403 || statusCodeNum === 401) severity = "warning";
      else if (statusCodeNum >= 400) severity = "warning";
      else severity = "info";
    }

    // Reconstruct comprehensive raw message with all contextual metadata
    const rawMessage = `${eventType} from ${source} [${statusCodeRaw ?? "N/A"}] - UserAgent: ${userAgent || "Unknown"}, Session: ${sessionId || "N/A"}, Location: ${location || "Unknown"}`;

    rawLogs.push({
      timestamp: formattedTs,
      source,
      eventType,
      statusCode: statusCodeNum !== null && !isNaN(statusCodeNum) ? statusCodeNum : statusCodeRaw,
      severity,
      rawMessage,
    });
  }

  return rawLogs;
}

