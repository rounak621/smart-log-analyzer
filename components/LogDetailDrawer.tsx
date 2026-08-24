"use client";

import React, { useState } from "react";
import {
  X,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
} from "lucide-react";
import { ScoreBreakdown } from "@/lib/anomaly-detection";
import { SignalBar } from "@/components/SignalBar";

export interface LogDetailEntry {
  id: number;
  timestamp: string | null;
  source: string;
  eventType: string;
  severity: string;
  statusCode: number | null;
  rawMessage: string;
  isValid: boolean;
  validationIssue: string | null;
  createdAt: string;
  flaggedEntry?: {
    id: number;
    anomalyScore: number;
    scoreBreakdown: string;
    scoreBreakdownParsed?: ScoreBreakdown | null;
    reasonSummary: string;
    aiExplanation: string | null;
    aiRootCause: string | null;
    aiNextStep: string | null;
    aiStatus: "pending" | "generated" | "failed";
    analystVerdict?: "unconfirmed" | "true_positive" | "false_positive" | string;
    verdictAt?: string | null;
    createdAt: string;
  } | null;
}

interface LogDetailDrawerProps {
  log: LogDetailEntry | null;
  onClose: () => void;
  onLogUpdated?: (updated: LogDetailEntry) => void;
}

export const LogDetailDrawer: React.FC<LogDetailDrawerProps> = ({
  log,
  onClose,
  onLogUpdated,
}) => {
  const [isExplaining, setIsExplaining] = useState(false);
  const [copied, setCopied] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [isUpdatingVerdict, setIsUpdatingVerdict] = useState(false);

  if (!log) return null;

  const handleSetVerdict = async (verdict: "true_positive" | "false_positive" | "unconfirmed") => {
    if (!log.flaggedEntry) return;
    setIsUpdatingVerdict(true);
    try {
      const currentVerdict = log.flaggedEntry.analystVerdict || "unconfirmed";
      const newVerdict = currentVerdict === verdict ? "unconfirmed" : verdict;
      const res = await fetch(`/api/flagged/${log.flaggedEntry.id}/verdict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verdict: newVerdict }),
      });
      if (res.ok && onLogUpdated) {
        const updatedRes = await fetch(`/api/logs/${log.id}`);
        if (updatedRes.ok) {
          const freshData = await updatedRes.json();
          onLogUpdated(freshData);
        }
      }
    } catch (err) {
      console.error("Failed to update verdict:", err);
    } finally {
      setIsUpdatingVerdict(false);
    }
  };

  const isFlagged = Boolean(log.flaggedEntry);
  const isInvalid = !log.isValid;
  const anomalyScore = log.flaggedEntry?.anomalyScore ?? 0;
  const isCritical = anomalyScore >= 75;

  let parsedBreakdown: ScoreBreakdown | null = log.flaggedEntry?.scoreBreakdownParsed ?? null;
  if (!parsedBreakdown && log.flaggedEntry?.scoreBreakdown) {
    try {
      parsedBreakdown = JSON.parse(log.flaggedEntry.scoreBreakdown);
    } catch {
      // ignore
    }
  }

  const handleCopyRaw = () => {
    navigator.clipboard.writeText(log.rawMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTriggerAiExplain = async (forceRegenerate = false) => {
    if (!log.flaggedEntry) return;
    setIsExplaining(true);
    setExplainError(null);

    try {
      const res = await fetch(`/api/flagged/${log.flaggedEntry.id}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRegenerate }),
      });

      const json = await res.json();
      if (!res.ok) {
        setExplainError(json.error || "Failed to generate AI explanation");
      }

      // Update local state and trigger parent refresh
      if (onLogUpdated) {
        const updatedRes = await fetch(`/api/logs/${log.id}`);
        if (updatedRes.ok) {
          const freshData = await updatedRes.json();
          onLogUpdated(freshData);
        }
      }
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : "Network error");
    } finally {
      setIsExplaining(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over panel */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-2xl bg-surface border-l border-border text-text-primary flex flex-col shadow-xl">
          {/* Header */}
          <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-bg">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-text-muted">LOG ENTRY</span>
                <span className="text-sm font-bold font-mono text-text-primary">#{log.id}</span>
              </div>

              {/* Status Badge */}
              {isInvalid ? (
                <div className="flex items-center gap-1.5 text-xs text-invalid">
                  <span className="w-1.5 h-1.5 rounded-full bg-invalid" />
                  <span>Malformed Data</span>
                </div>
              ) : isCritical ? (
                <div className="flex items-center gap-1.5 text-xs text-critical font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-critical" />
                  <span>Critical Anomaly ({anomalyScore.toFixed(0)})</span>
                </div>
              ) : isFlagged ? (
                <div className="flex items-center gap-1.5 text-xs text-moderate font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-moderate" />
                  <span>Anomaly Detected ({anomalyScore.toFixed(0)})</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-normal font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-normal" />
                  <span>Normal Baseline</span>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-text-muted hover:text-text-primary hover:bg-border/40 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* DATA QUALITY ISSUE BANNER (if invalid) */}
            {isInvalid && (
              <div className="bg-bg border border-invalid/30 rounded-md p-4 space-y-2">
                <h4 className="text-xs font-semibold text-invalid">
                  Data Ingestion Validation Failure
                </h4>
                <p className="text-xs text-text-muted font-mono">
                  Reason: {log.validationIssue || "Schema validation failed"}
                </p>
                <p className="text-xs text-text-muted leading-relaxed">
                  This entry was flagged during ingestion and quarantined with <code className="bg-surface px-1 py-0.5 rounded text-invalid">isValid=false</code>.
                  It is excluded from baseline statistics and anomaly detection pipelines.
                </p>
              </div>
            )}

            {/* DETERMINISTIC ANOMALY SCORE BREAKDOWN (if flagged) */}
            {isFlagged && log.flaggedEntry && (
              <div className="bg-bg border border-border rounded-md p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
                    Anomaly Score Attribution
                  </h3>
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`text-xl font-bold font-mono ${
                        isCritical ? "text-critical" : "text-moderate"
                      }`}
                    >
                      {anomalyScore.toFixed(1)}
                    </span>
                    <span className="text-xs text-text-muted font-mono">/ 100</span>
                  </div>
                </div>

                {/* Reason Summary */}
                <div className="bg-surface border border-border rounded-md p-3">
                  <span className="text-[11px] font-medium text-text-muted uppercase tracking-wider block mb-1">
                    Machine Reason Summary
                  </span>
                  <p className="text-xs font-mono text-text-primary">
                    {log.flaggedEntry.reasonSummary}
                  </p>
                </div>

                {/* Signature SignalBar */}
                {parsedBreakdown && (
                  <div className="pt-2">
                    <SignalBar breakdown={parsedBreakdown} height={8} detailed={true} />
                  </div>
                )}
              </div>
            )}

            {/* GOOGLE GEMINI AI TRIAGE & ROOT CAUSE (if flagged) */}
            {isFlagged && log.flaggedEntry && (
              <div className="bg-bg border border-border rounded-md p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-accent" />
                    <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
                      Gemini AI Root Cause & Triage
                    </h3>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {log.flaggedEntry.aiStatus === "generated" && (
                      <span className="text-[11px] text-text-muted">
                        Cached
                      </span>
                    )}
                    {log.flaggedEntry.aiStatus === "failed" && (
                      <span className="text-[11px] text-critical">
                        Failed
                      </span>
                    )}

                    <button
                      onClick={() => handleTriggerAiExplain(log.flaggedEntry?.aiStatus === "generated")}
                      disabled={isExplaining}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-accent hover:bg-accent/90 text-white disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isExplaining ? "animate-spin" : ""}`} />
                      {isExplaining
                        ? "Querying Gemini..."
                        : log.flaggedEntry.aiStatus === "generated"
                        ? "Regenerate"
                        : log.flaggedEntry.aiStatus === "failed"
                        ? "Retry Analysis"
                        : "Generate AI Analysis"}
                    </button>
                  </div>
                </div>

                {explainError && (
                  <div className="p-3 bg-surface border border-critical/40 rounded-md text-xs text-critical space-y-1">
                    <p className="font-medium">AI Generation Notice:</p>
                    <p className="text-text-muted">{explainError}</p>
                  </div>
                )}

                {/* AI Content Display */}
                {log.flaggedEntry.aiStatus === "generated" && log.flaggedEntry.aiExplanation ? (
                  <div className="space-y-3 text-xs">
                    {/* Plain English Explanation */}
                    <div className="bg-surface border border-border rounded-md p-3.5">
                      <div className="text-[11px] font-medium text-text-muted uppercase tracking-wider mb-1">
                        Plain-English Explanation
                      </div>
                      <p className="text-text-primary leading-relaxed">
                        {log.flaggedEntry.aiExplanation}
                      </p>
                    </div>

                    {/* Technical Root Cause */}
                    <div className="bg-surface border border-border rounded-md p-3.5">
                      <div className="text-[11px] font-medium text-moderate uppercase tracking-wider mb-1">
                        Probable Root Cause
                      </div>
                      <p className="text-text-primary font-mono text-[11px] leading-relaxed">
                        {log.flaggedEntry.aiRootCause || "Root cause not generated"}
                      </p>
                    </div>

                    {/* Actionable Next Step */}
                    <div className="bg-surface border border-border rounded-md p-3.5">
                      <div className="text-[11px] font-medium text-normal uppercase tracking-wider mb-1">
                        Recommended Next Step
                      </div>
                      <p className="text-normal leading-relaxed font-medium">
                        {log.flaggedEntry.aiNextStep || "Review service logs."}
                      </p>
                    </div>
                  </div>
                ) : log.flaggedEntry.aiStatus === "pending" ? (
                  <div className="p-4 bg-surface border border-border rounded-md text-center space-y-2">
                    <p className="text-xs text-text-muted">
                      AI triage has not been generated yet for this flagged entry.
                    </p>
                    <button
                      onClick={() => handleTriggerAiExplain(false)}
                      disabled={isExplaining}
                      className="text-xs text-accent hover:underline font-medium"
                    >
                      {isExplaining ? "Generating..." : "Click to run Gemini AI Analysis"}
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {/* ANALYST REVIEW & HUMAN-IN-THE-LOOP VERDICT (if flagged) */}
            {isFlagged && log.flaggedEntry && (
              <div className="bg-bg border border-border rounded-md p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
                    Analyst Review
                  </h3>
                  <span className="text-[11px] text-text-muted">
                    {log.flaggedEntry.analystVerdict === "true_positive"
                      ? "Confirmed Anomaly"
                      : log.flaggedEntry.analystVerdict === "false_positive"
                      ? "Marked False Positive"
                      : "Unconfirmed"}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleSetVerdict("true_positive")}
                    disabled={isUpdatingVerdict}
                    className={`flex-1 py-2 px-3 rounded-md text-xs font-medium border transition-colors ${
                      log.flaggedEntry.analystVerdict === "true_positive"
                        ? "bg-normal/15 text-normal border-normal/50"
                        : "bg-surface text-text-muted border-border hover:text-text-primary hover:bg-border/30"
                    }`}
                  >
                    {log.flaggedEntry.analystVerdict === "true_positive" ? "✓ Confirmed Anomaly" : "Confirm Anomaly"}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSetVerdict("false_positive")}
                    disabled={isUpdatingVerdict}
                    className={`flex-1 py-2 px-3 rounded-md text-xs font-medium border transition-colors ${
                      log.flaggedEntry.analystVerdict === "false_positive"
                        ? "bg-critical/15 text-critical border-critical/50"
                        : "bg-surface text-text-muted border-border hover:text-text-primary hover:bg-border/30"
                    }`}
                  >
                    {log.flaggedEntry.analystVerdict === "false_positive" ? "✕ Marked False Positive" : "Mark False Positive"}
                  </button>
                </div>
              </div>
            )}

            {/* RAW LOG ATTRIBUTES */}
            <div className="bg-bg border border-border rounded-md p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wider text-text-muted">
                  Ingested Log Attributes
                </h3>
                <button
                  onClick={handleCopyRaw}
                  className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-normal" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy Raw"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-surface p-3 rounded-md border border-border">
                  <span className="text-text-muted block text-[11px] mb-0.5">Timestamp (UTC)</span>
                  <span className="font-mono text-text-primary">
                    {log.timestamp ? new Date(log.timestamp).toUTCString() : "Missing"}
                  </span>
                </div>

                <div className="bg-surface p-3 rounded-md border border-border">
                  <span className="text-text-muted block text-[11px] mb-0.5">Source IP / Client</span>
                  <span className="font-mono text-text-primary truncate block">
                    {log.source || "Empty"}
                  </span>
                </div>

                <div className="bg-surface p-3 rounded-md border border-border">
                  <span className="text-text-muted block text-[11px] mb-0.5">Event / HTTP Route</span>
                  <span className="font-mono text-accent truncate block">
                    {log.eventType || "Empty"}
                  </span>
                </div>

                <div className="bg-surface p-3 rounded-md border border-border">
                  <span className="text-text-muted block text-[11px] mb-0.5">HTTP Status Code</span>
                  <span
                    className={`font-mono font-medium ${
                      !log.statusCode
                        ? "text-text-muted"
                        : log.statusCode >= 500
                        ? "text-critical"
                        : log.statusCode >= 400
                        ? "text-moderate"
                        : "text-normal"
                    }`}
                  >
                    {log.statusCode !== null ? log.statusCode : "N/A"}
                  </span>
                </div>
              </div>

              {/* Raw Message Payload */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-text-muted uppercase tracking-wider block">
                  Raw Log Payload
                </span>
                <pre className="bg-surface border border-border rounded-md p-3 text-[11px] font-mono text-text-primary overflow-x-auto whitespace-pre-wrap break-all max-h-48">
                  {log.rawMessage}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
