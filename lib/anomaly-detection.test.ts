import test from "node:test";
import assert from "node:assert/strict";
import {
  validateLogEntry,
  calculateSeverityScore,
  calculateRarityScore,
  calculateBurstScore,
  calculateTimingScore,
  scoreLogEntries,
  ValidatedLogRecord,
} from "./anomaly-detection";

test("Log Validation - validates clean entries and identifies malformed records", () => {
  // Clean valid entry
  const valid = validateLogEntry({
    timestamp: "2026-08-20T14:30:00.000Z",
    source: "192.168.1.10",
    eventType: "GET /api/orders",
    statusCode: 200,
    severity: "info",
    rawMessage: "HTTP GET /api/orders from 192.168.1.10 [200]",
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.validationIssue, null);
  assert.equal(valid.parsedEntry.statusCode, 200);

  // Missing timestamp
  const missingTs = validateLogEntry({
    timestamp: null,
    source: "192.168.1.10",
    eventType: "GET /api/orders",
    statusCode: 200,
  });
  assert.equal(missingTs.isValid, false);
  assert.match(missingTs.validationIssue || "", /Missing timestamp/i);

  // Malformed timestamp
  const malformedTs = validateLogEntry({
    timestamp: "not-a-date-string-xyz",
    source: "192.168.1.10",
    eventType: "GET /api/orders",
    statusCode: 200,
  });
  assert.equal(malformedTs.isValid, false);
  assert.match(malformedTs.validationIssue || "", /timestamp/i);

  // Missing source
  const missingSource = validateLogEntry({
    timestamp: "2026-08-20T14:30:00.000Z",
    source: "",
    eventType: "GET /api/orders",
    statusCode: 200,
  });
  assert.equal(missingSource.isValid, false);
  assert.match(missingSource.validationIssue || "", /Missing source/i);

  // Malformed non-numeric status code
  const malformedStatus = validateLogEntry({
    timestamp: "2026-08-20T14:30:00.000Z",
    source: "192.168.1.10",
    eventType: "GET /api/orders",
    statusCode: "INTERNAL_ERROR_500" as unknown as number,
  });
  assert.equal(malformedStatus.isValid, false);
  assert.match(malformedStatus.validationIssue || "", /Malformed status code/i);
});

test("Signal 1: Severity Score - maps status codes and severity levels properly", () => {
  // 500-level errors receive maximum penalty (35)
  assert.equal(calculateSeverityScore(500, "error"), 35);
  assert.equal(calculateSeverityScore(503, "critical"), 35);

  // 403 Forbidden receives 25
  assert.equal(calculateSeverityScore(403, "warning"), 25);

  // 401 Unauthorized receives 20
  assert.equal(calculateSeverityScore(401, "warning"), 20);

  // 404 Not Found receives 10
  assert.equal(calculateSeverityScore(404, "info"), 10);

  // 200 OK receives 0
  assert.equal(calculateSeverityScore(200, "info"), 0);

  // Fallback to string severity when status code is null
  assert.equal(calculateSeverityScore(null, "critical"), 35);
  assert.equal(calculateSeverityScore(null, "error"), 30);
  assert.equal(calculateSeverityScore(null, "warning"), 15);
  assert.equal(calculateSeverityScore(null, "info"), 0);
});

test("Signal 2: Rarity Score - awards high penalty to single/rare occurrences", () => {
  const pairMap = new Map<string, number>();
  pairMap.set("192.168.1.10::GET /api/users", 200); // 200 occurrences out of 250
  pairMap.set("45.33.32.156::POST /admin/database-export", 1); // 1 occurrence

  const total = 250;

  // Frequent pair -> 0 rarity score
  const common = calculateRarityScore("192.168.1.10", "GET /api/users", pairMap, total);
  assert.equal(common.score, 0);

  // Unique rare pair -> 25 rarity score
  const rare = calculateRarityScore("45.33.32.156", "POST /admin/database-export", pairMap, total);
  assert.equal(rare.score, 25);
  assert.equal(rare.occurrences, 1);
});

test("Signal 3: Burst Score - detects rapid request clusters in 5-minute rolling window", () => {
  const baseTime = new Date("2026-08-20T12:00:00.000Z");

  // Generate 8 requests spaced 15 seconds apart (spanning under 2 minutes)
  const timestamps: Date[] = [];
  for (let i = 0; i < 8; i++) {
    timestamps.push(new Date(baseTime.getTime() + i * 15000));
  }

  // Check 8th request in window
  const burstResult = calculateBurstScore(timestamps[7], "192.168.1.88", timestamps);
  assert.equal(burstResult.rollingCount, 8);
  assert.equal(burstResult.score, 25); // Max burst penalty

  // Single isolated request
  const isolatedResult = calculateBurstScore(baseTime, "192.168.1.88", [baseTime]);
  assert.equal(isolatedResult.rollingCount, 1);
  assert.equal(isolatedResult.score, 0);
});

test("Signal 4: Timing Score - identifies off-hours requests from daytime baselines", () => {
  const offHoursTime = new Date("2026-08-20T03:15:00.000Z"); // 03:15 AM UTC
  const daytimeTime = new Date("2026-08-20T14:30:00.000Z");  // 02:30 PM UTC

  // Source with predominantly daytime traffic (> 65%)
  const daytimeRatio = 0.95;

  const offHoursResult = calculateTimingScore(offHoursTime, daytimeRatio);
  assert.equal(offHoursResult.isOffHours, true);
  assert.equal(offHoursResult.score, 15); // Max timing penalty

  const daytimeResult = calculateTimingScore(daytimeTime, daytimeRatio);
  assert.equal(daytimeResult.isOffHours, false);
  assert.equal(daytimeResult.score, 0);
});

test("Composite Anomaly Detection Pipeline - flags multi-signal risk scenarios", () => {
  const records: ValidatedLogRecord[] = [];

  // 1. Create 50 normal background logs (daytime, common IP, 200 OK)
  for (let i = 0; i < 50; i++) {
    records.push({
      id: i + 1,
      timestamp: new Date(`2026-08-20T10:${(i % 50).toString().padStart(2, "0")}:00.000Z`),
      source: "192.168.1.10",
      eventType: "GET /api/users",
      severity: "info",
      statusCode: 200,
      rawMessage: "GET /api/users [200]",
      isValid: true,
    });
  }

  // 2. Inject Anomaly: Severe 500 Burst (8 requests in 2 minutes)
  const burstStartTime = new Date("2026-08-20T11:00:00.000Z").getTime();
  for (let i = 0; i < 8; i++) {
    records.push({
      id: 100 + i,
      timestamp: new Date(burstStartTime + i * 10000),
      source: "192.168.1.88",
      eventType: "POST /api/orders",
      severity: "critical",
      statusCode: 500,
      rawMessage: "POST /api/orders 500 Internal Server Error",
      isValid: true,
    });
  }

  // 3. Inject Anomaly: Rare admin export from unknown IP at night
  records.push({
    id: 200,
    timestamp: new Date("2026-08-20T03:30:00.000Z"),
    source: "45.33.32.156",
    eventType: "POST /admin/database-export",
    severity: "warning",
    statusCode: 403,
    rawMessage: "POST /admin/database-export 403 Forbidden",
    isValid: true,
  });

  const scored = scoreLogEntries(records);
  assert.equal(scored.length, records.length);

  // Normal logs should NOT be flagged (score < 50)
  assert.equal(scored[0].isFlagged, false);
  assert.equal(scored[0].anomalyScore < 50, true);

  // The 8th burst 500 log should be heavily flagged (Severity 35 + Burst 25 = 60+)
  const burstEntry = scored[57]; // 50 normal + 8 burst items
  assert.equal(burstEntry.isFlagged, true);
  assert.ok(burstEntry.anomalyScore >= 60);
  assert.ok(burstEntry.scoreBreakdown.signalsFired.includes("SEVERITY"));
  assert.ok(burstEntry.scoreBreakdown.signalsFired.includes("BURST"));

  // The rare 403 admin attempt at night should be flagged (Severity 25 + Rarity 25 + Timing 8 = 58+)
  const rareEntry = scored[scored.length - 1];
  assert.equal(rareEntry.isFlagged, true);
  assert.ok(rareEntry.anomalyScore >= 50);
  assert.ok(rareEntry.scoreBreakdown.signalsFired.includes("RARITY"));
});
