"use client";

import React, { useState } from "react";
import { X, UploadCloud, CheckCircle, AlertTriangle, Play } from "lucide-react";

interface IngestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onIngestSuccess: () => void;
}

const PRESET_SCENARIOS = [
  {
    label: "500 Server Error Burst",
    desc: "Simulates database connection timeout cascade (8 rapid 500s)",
    payload: [
      {
        timestamp: new Date().toISOString(),
        source: "192.168.1.88",
        eventType: "POST /api/orders",
        severity: "critical",
        statusCode: 500,
        rawMessage: "[CRITICAL_EXCEPTION] OrderService.checkout(): Connection pool timeout",
      },
      {
        timestamp: new Date(Date.now() + 5000).toISOString(),
        source: "192.168.1.88",
        eventType: "POST /api/orders",
        severity: "critical",
        statusCode: 500,
        rawMessage: "[CRITICAL_EXCEPTION] OrderService.checkout(): Connection pool timeout retry #1",
      },
      {
        timestamp: new Date(Date.now() + 10000).toISOString(),
        source: "192.168.1.88",
        eventType: "POST /api/orders",
        severity: "critical",
        statusCode: 500,
        rawMessage: "[CRITICAL_EXCEPTION] OrderService.checkout(): Connection pool timeout retry #2",
      },
    ],
  },
  {
    label: "Rare Endpoint & 403 Access",
    desc: "Untrusted external IP attempting database export",
    payload: [
      {
        timestamp: new Date().toISOString(),
        source: "45.33.32.156",
        eventType: "POST /admin/database-export",
        severity: "warning",
        statusCode: 403,
        rawMessage: "HTTP POST /admin/database-export from 45.33.32.156 [403 Forbidden]",
      },
    ],
  },
  {
    label: "Data Quality / Malformed Log",
    desc: "Missing timestamp and unparseable status code",
    payload: [
      {
        timestamp: null,
        source: "192.168.1.44",
        eventType: "GET /api/users",
        severity: "info",
        statusCode: "CORRUPT_STATUS",
        rawMessage: "Corrupt log packet from edge proxy",
      },
    ],
  },
  {
    label: "CSV Log Format",
    desc: "Test raw CSV ingestion format",
    payload: `Timestamp,IP_Address,Request_Type,Status_Code,User_Agent,Session_ID,Location
2026-08-24 10:00:00,192.168.1.50,GET /api/users,200,Chrome,1001,USA
2026-08-24 10:01:00,45.33.32.156,POST /admin/database-export,403,Firefox,1002,Russia
2026-08-24 10:02:00,192.168.1.88,POST /api/orders,500,Edge,1003,Germany`,
  },
];

export const IngestModal: React.FC<IngestModalProps> = ({
  isOpen,
  onClose,
  onIngestSuccess,
}) => {
  const [jsonText, setJsonText] = useState(
    JSON.stringify(PRESET_SCENARIOS[0].payload, null, 2)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSelectPreset = (preset: (typeof PRESET_SCENARIOS)[0]) => {
    if (typeof preset.payload === "string") {
      setJsonText(preset.payload);
    } else {
      setJsonText(JSON.stringify(preset.payload, null, 2));
    }
    setErrorMessage(null);
    setResultMessage(null);
  };

  const handleIngest = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setResultMessage(null);

    try {
      const trimmed = jsonText.trim();
      let res: Response;

      if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        let parsed;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          throw new Error("Invalid JSON format. Please ensure valid JSON array or object.");
        }

        res = await fetch("/api/logs/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        });
      } else {
        // Treat as CSV text
        res = await fetch("/api/logs/ingest", {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: trimmed,
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to ingest logs");
      }

      setResultMessage(
        `Successfully ingested ${data.stats.ingestedCount} logs (${data.stats.validCount} valid, ${data.stats.invalidCount} malformed, ${data.stats.flaggedCount} flagged anomalies).`
      );

      setTimeout(() => {
        onIngestSuccess();
        onClose();
      }, 1200);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      {/* Modal dialog */}
      <div className="relative bg-surface border border-border rounded-md max-w-2xl w-full p-6 text-text-primary shadow-xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <UploadCloud className="w-5 h-5 text-accent" />
            <h3 className="text-sm font-semibold text-text-primary">Ingest Log Batch</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-border/40 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preset Scenarios */}
        <div className="space-y-2">
          <label className="text-[11px] font-medium text-text-muted uppercase tracking-wider block">
            Load Quick Scenario Template
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {PRESET_SCENARIOS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className="text-left p-2.5 rounded-md bg-bg border border-border hover:border-accent/50 transition-colors text-xs group"
              >
                <span className="font-medium text-text-primary group-hover:text-accent block">
                  {preset.label}
                </span>
                <span className="text-[11px] text-text-muted line-clamp-2 mt-0.5">
                  {preset.desc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* JSON / CSV Editor */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-medium text-text-muted uppercase tracking-wider">
              Payload (JSON Array, Object, or CSV)
            </label>
            <span className="text-[11px] text-text-muted font-mono">POST /api/logs/ingest</span>
          </div>
          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={9}
            className="w-full bg-bg border border-border focus:border-accent rounded-md p-3 text-xs font-mono text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
            placeholder='[{"timestamp":"2026-08-24T10:00:00Z","source":"192.168.1.1","eventType":"GET /api/test","statusCode":200}]'
          />
        </div>

        {/* Status Messages */}
        {errorMessage && (
          <div className="p-3 bg-bg border border-critical/40 rounded-md text-xs text-critical flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-critical" />
            <span>{errorMessage}</span>
          </div>
        )}

        {resultMessage && (
          <div className="p-3 bg-bg border border-normal/40 rounded-md text-xs text-normal flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 text-normal" />
            <span>{resultMessage}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-text-muted hover:text-text-primary rounded-md hover:bg-border/30 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleIngest}
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent hover:bg-accent/90 text-white rounded-md transition-colors disabled:opacity-50"
          >
            <Play className={`w-3.5 h-3.5 ${isSubmitting ? "animate-spin" : ""}`} />
            {isSubmitting ? "Processing & Scoring..." : "Ingest & Run Anomaly Engine"}
          </button>
        </div>
      </div>
    </div>
  );
};
