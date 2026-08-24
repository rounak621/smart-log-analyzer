# Smart Log Analyzer & Anomaly Detector

A high-reliability, full-stack log analysis platform built with **Next.js 14+ (App Router)**, **TypeScript**, **Prisma ORM with SQLite**, and **Tailwind CSS**. It combines a **100% deterministic composite anomaly scoring engine** with a **Google Gemini AI root-cause explanation layer**.

---

## 1. Quick Start & Setup Instructions

### Prerequisites
- Node.js `v18+` (v20+ recommended)
- `npm` or `pnpm`

### Step 1: Clone & Install Dependencies
```bash
git clone <repository-url>
cd "log analyzer"
npm install
```

### Step 2: Configure Environment Variables
Copy the example environment file:
```bash
cp .env.example .env
```

Edit `.env` to configure your settings:
```env
# Database file location
DATABASE_URL="file:./dev.db"

# Optional: Required only for AI-generated plain-English explanations & root-cause triage
# Detection and scoring work 100% deterministically without an API key.
# Get your key at https://aistudio.google.com/apikey
GEMINI_API_KEY="your_gemini_api_key_here"

# Gemini model selection (defaults to gemini-2.0-flash)
GEMINI_MODEL="gemini-2.0-flash"
```

### Step 3: Run Database Migrations
Initialize the SQLite database schema:
```bash
npx prisma migrate dev --name init
```

### Step 4: Seed Synthetic Dataset
Populate the database with ~300 realistic logs spanning 3 days (including normal traffic, 18 tagged anomalies across 4 distinct categories, and 7 malformed data-quality entries):
```bash
npm run seed
```

### Step 5: Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Running Unit Tests
Execute the automated test suite for the deterministic anomaly detection engine:
```bash
npm test
```

---

## 2. AI Architecture & Separation of Concerns

> [!IMPORTANT]
> **Strict AI Boundary**: Google Gemini is used **STRICTLY AND EXCLUSIVELY for post-detection root cause explanation and operator triage recommendations**.
> 
> **AI has ZERO involvement in anomaly detection or score calculation.**
> 
> Proof: Inspect [`lib/anomaly-detection.ts`](./lib/anomaly-detection.ts) — it contains zero external dependencies, no LLM imports, no network calls, and runs 100% pure deterministic mathematics and statistical frequency analysis.

### How Gemini AI is Integrated:
- **Location**: [`lib/ai-explain.ts`](./lib/ai-explain.ts)
- **Model**: `gemini-2.0-flash` (customizable via `GEMINI_MODEL` in `.env`). Selected for fast, structured JSON output with low latency — ideal for on-demand triage where response speed matters.
- **Structured Output**: Uses Gemini's native JSON response mode (`responseMimeType: "application/json"` with `responseSchema`) for reliable structured output. This is more robust than prompt-only JSON extraction because the model's decoding is structurally constrained to emit valid JSON matching the schema.
- **Prompt Structure**: Gemini is provided with the structured log entry, the exact deterministic signals that fired (Severity, Rarity, Burst, Timing), and contextual baseline metrics via `systemInstruction`.
- **Output Schema**: Returns strictly validated JSON:
  ```json
  {
    "explanation": "1-2 sentence plain-English summary referencing specific signals.",
    "rootCause": "Probable technical root cause (e.g., DB pool exhaustion, credential stuffing).",
    "nextStep": "Concrete prioritized engineering action for on-call personnel."
  }
  ```
- **Resilience & Caching**:
  - AI responses are persisted on the `FlaggedEntry` model (generated on-demand and cached).
  - Defensive error handling: Missing API keys or network errors transition `aiStatus = "failed"` without crashing the application, allowing one-click retries.

---

## 3. Anomaly Detection Engine Design & Rationale

Located in [`lib/anomaly-detection.ts`](./lib/anomaly-detection.ts). The engine uses a multi-signal composite scoring model resulting in a score from **0.0 to 100.0**. Any log with a score **&ge; 50.0** is flagged.

$$\text{Composite Score} = \min(100, \text{Severity} + \text{Rarity} + \text{Burst} + \text{Timing})$$

### The 4 Detection Signals & Weight Justifications:

| Signal | Max Points | Rationale & Scoring Logic |
| :--- | :---: | :--- |
| **1. Severity Weight** | **35 pts** | **Impact-driven**: HTTP 500s represent immediate service breakage (35 pts); HTTP 403 Forbidden indicates unauthorized scanning or permission violations (25 pts); HTTP 401 Unauthorized (20 pts); HTTP 404 (10 pts); 2xx/3xx baseline (0 pts). |
| **2. Rarity Score** | **25 pts** | **Behavioral novelty**: Computes $(source, eventType)$ frequency over the dataset. An endpoint touched only 1&ndash;2 times by an unfamiliar IP receives the maximum 25 pts. Frequent endpoint paths receive 0 pts. |
| **3. Burst Score** | **25 pts** | **Volume velocity**: Evaluates a rolling 5-minute window $[T - 5\text{min}, T]$ per source. Normal traffic is sporadic ($< 3\text{ reqs/5m}$). A burst of $\ge 8\text{ reqs/5m}$ adds 25 pts; $\ge 5\text{ reqs}$ adds 18 pts; $\ge 3\text{ reqs}$ adds 10 pts. |
| **4. Timing Anomaly** | **15 pts** | **Temporal deviation**: Computes each source's diurnal distribution. If an entry occurs during off-hours (00:00&ndash;05:00 UTC) from a source that normally operates during business hours (08:00&ndash;19:00 UTC), it receives 15 pts. |

### Data Quality & Malformed Log Isolation
Malformed logs (missing timestamps, non-numeric status codes, empty source IPs) are caught by `validateLogEntry()`. They are stored with `isValid = false` and a `validationIssue` message. **They are explicitly quarantined and excluded from anomaly detection** to avoid corrupting statistical baselines.

---

## 4. Synthetic Dataset & Injected Scenarios

The seed script ([`lib/seed-data.ts`](./lib/seed-data.ts) / [`prisma/seed.ts`](./prisma/seed.ts)) generates ~300 entries:
- **~275 Baseline Entries**: Normal daytime requests across standard APIs (`/api/users`, `/api/orders`, `/api/health`) with HTTP 200/201.
- **18 Injected Anomalies across 4 Categories**:
  1. **Category 1 (Error Bursts)**: Source `192.168.1.88` firing 8 rapid HTTP 500 errors at `POST /api/orders` within 2 minutes (DB connection pool timeout).
  2. **Category 2 (Rare Combos)**: Untrusted external IP `45.33.32.156` probing `POST /admin/database-export` and `GET /api/internal/payments/keys`.
  3. **Category 3 (Off-Hours Spikes)**: Daytime `finance-sync-worker` firing unexpected high-volume batch reconciliation requests at 03:20 AM UTC.
  4. **Category 4 (Suspicious Status Patterns)**: IP `198.51.100.77` performing brute-force JWT signature tampering with repeated HTTP 403 Forbidden responses.
- **7 Data Quality / Malformed Logs**: Missing timestamps, unparseable strings, corrupt HTTP statuses, out-of-range dates.

---

## 5. Validation Against Real-World Reference Data (`log-data.csv`)

As an additional validation step beyond the synthetic dataset, the real-world reference file [`log-data.csv`](./log-data.csv) (10,000 production-shaped log rows from Jan 1–7, 2023) was tested against the ingestion and detection pipeline via [`scripts/ingest-reference-dataset.ts`](./scripts/ingest-reference-dataset.ts):

### CSV Column Mapping Strategy:
- **`timestamp`** $\leftarrow$ `Timestamp` (parsed and normalized to UTC ISO-8601).
- **`source`** $\leftarrow$ `IP_Address`.
- **`eventType`** $\leftarrow$ `Request_Type` (*Note: `log-data.csv` contains HTTP methods `GET`/`POST`/`PUT`/`DELETE` rather than explicit URL route paths; the engine treats the HTTP method as the event identifier*).
- **`statusCode`** $\leftarrow$ `Status_Code` (Integer).
- **`severity`** $\leftarrow$ Derived from `Status_Code` ($5xx \rightarrow \text{critical}$, $403/401 \rightarrow \text{warning}$, $2xx/3xx \rightarrow \text{info}$).
- **`rawMessage`** $\leftarrow$ Reconstructed from all available columns including `User_Agent`, `Session_ID`, and `Location`.

### Validation Findings & Rarity Engine Calibration:
- **Pipeline Integrity**: Ingested directly via `POST /api/logs/ingest` and parsed via `parseCsvLogs()` with **zero crashes and zero schema exceptions**.
- **Detection Signal Refinement History & Root Cause Fix**:
  1. *Initial OR Logic (39.7% Flag Rate)*: Loose `OR` conditions (`||`) in rarity scoring allowed high-volume pairs to qualify as rare purely because of a small percentage of a huge total.
  2. *AND Logic (41.7% Flag Rate - Necessary but Insufficient)*: Switching to `AND` (`&&`) corrected the tiers, but revealed the deeper root cause: the `occurrences === 1` branch was awarding an unconditional flat 25 pts. In high-cardinality datasets like `log-data.csv` where >95% of IPs are singletons, being a one-time visitor is the norm, not an anomaly. Flat 25 rarity points combined with any 4xx/5xx status code was auto-crossing the 50.0 threshold.
  3. *Dataset-Relative Singleton Ratio Calibration (4.9% Flag Rate - Calibrated)*: Rarity is now calibrated dynamically by computing the dataset's `singletonRatio` ($\text{singletonPairCount} / \text{totalDistinctPairs}$) and deriving `confidenceFactor = clamp(1 - singletonRatio, 0.3, 1.0)`:
     $$\text{Rarity Score} = \text{round}(\text{baseRarityScore} \times \text{confidenceFactor})$$
     - **Concentrated/Repeat Datasets** (like synthetic seed): $\text{confidenceFactor} \approx 0.85 - 1.0 \rightarrow$ full rarity weight.
     - **High-Cardinality/One-off Datasets** (like `log-data.csv`): $\text{confidenceFactor} \rightarrow 0.30 \rightarrow$ rarity contribution is dampened by up to 70% (25 pts scales to 8 pts).
- **Accurate Risk Isolation**:
  - The flag rate on `log-data.csv` dropped from **41.7% to 4.9%** (17 / 350 rows).
  - Standard baseline traffic (HTTP 200 OK, 301 Redirects, 404 Not Found, normal daytime 500s) correctly remains below threshold.
  - Only genuine multi-signal compound anomalies (e.g. HTTP 500 server errors occurring during off-hours at 00:00–05:00 UTC) cross the $\ge 50.0$ threshold.

Run the reference ingestion test at any time:
```bash
npm run ingest:ref
```

---

## 6. API Endpoints

- `POST /api/logs/ingest` &mdash; Ingests a JSON array of logs, validates data quality, runs composite anomaly scoring, stores logs, and returns summary counts.
- `GET /api/logs` &mdash; Paginated log listing with search (`search`), category filter (`all`, `flagged`, `invalid`, `normal`), sorting, and score breakdowns.
- `GET /api/logs/:id` &mdash; Single log detail with joined `FlaggedEntry` and parsed signal attribution.
- `POST /api/flagged/:id/explain` &mdash; Triggers or regenerates Google Gemini AI root-cause analysis.
- `GET /api/stats` &mdash; Dashboard summary metrics (total count, flagged anomalies, critical risk count, invalid count, average anomaly score, signal breakdown).
- `POST /api/seed` &mdash; One-click demo dataset reset & re-seed endpoint.

---

## 7. Assumptions Made

1. **Stationary Baseline Scope**: The dataset frequency distributions and per-source hour baselines are computed dynamically across the ingested batch / stored window.
2. **Single Timezone Normalization**: Timestamps are parsed and normalized to UTC for consistent diurnal calculations.
3. **Idempotent Ingestion**: Ingesting duplicate log items is allowed and scored against the current baseline.

---

## 8. Known Limitations

1. **SQLite Concurrency**: SQLite file storage is ideal for single-instance assessments and local development, but not designed for high-concurrency multi-tenant streaming at scale.
2. **Fixed Scoring Thresholds**: The composite weights ($35/25/25/15$) and threshold ($50.0$) are fixed constants rather than machine-learned parameters.
3. **No Authentication Layer**: Kept intentionally minimal without auth middleware to focus entirely on log analysis and detection correctness.

---

## 9. Future Roadmap & Improvements

- [ ] **Adaptive Thresholds & Dynamic Baselines**: Implement Exponential Moving Averages (EMA) or Isolation Forests per service endpoint.
- [ ] **Streaming Ingestion & Kafka / Redis Queue**: Support high-throughput real-time log stream ingestion.
- [ ] **Automated Alerting Integrations**: Webhook notifications to PagerDuty, Slack, and Discord for Critical ($\ge 75$) anomalies.
- [ ] **Exportable Triage Reports**: Downloadable PDF/JSON incident post-mortems for security audits.
