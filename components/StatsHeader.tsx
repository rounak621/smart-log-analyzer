"use client";

import React from "react";

export interface DashboardStats {
  totalEntries: number;
  validEntries: number;
  invalidEntries: number;
  flaggedEntries: number;
  criticalAnomalies: number;
  moderateAnomalies: number;
  avgAnomalyScore: number;
  lastIngestedAt: string | null;
  topSignals: Array<{ signal: string; count: number }>;
  analystStats?: {
    truePositiveCount: number;
    falsePositiveCount: number;
    unconfirmedCount: number;
    reviewedCount: number;
    precisionPercentage: number | null;
  };
}

interface StatsHeaderProps {
  stats: DashboardStats | null;
  isLoading: boolean;
}

// Muted signal colors for the aggregate stacked bar
const SIGNAL_BAR_COLORS: Record<string, string> = {
  SEVERITY: "#E5484D",
  RARITY: "#7C6DC6",
  BURST: "#D4883A",
  TIMING: "#4A90D9",
};

export const StatsHeader: React.FC<StatsHeaderProps> = ({ stats, isLoading }) => {
  if (isLoading || !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div
            key={n}
            className="bg-surface border border-border rounded-lg p-5 animate-pulse h-24"
          />
        ))}
      </div>
    );
  }

  const flaggedPercentage =
    stats.validEntries > 0
      ? ((stats.flaggedEntries / stats.validEntries) * 100).toFixed(1)
      : "0.0";

  const totalSignalCount = stats.topSignals.reduce((sum, s) => sum + s.count, 0);

  const precisionText =
    stats.analystStats?.precisionPercentage !== null &&
    stats.analystStats?.precisionPercentage !== undefined
      ? `${stats.analystStats.precisionPercentage}%`
      : "Not yet reviewed";

  const reviewedText = stats.analystStats?.reviewedCount
    ? `${stats.analystStats.reviewedCount} of ${stats.flaggedEntries} reviewed`
    : "0 of " + stats.flaggedEntries + " reviewed";

  return (
    <div className="space-y-3 mb-6">
      {/* 6 Primary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
        {/* Total Ingested Logs */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Total Ingested
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-text-primary">{stats.totalEntries.toLocaleString()}</span>
            <span className="text-xs text-text-muted">logs</span>
          </div>
          <div className="text-xs text-text-muted mt-2">
            <span className="text-normal font-medium">{stats.validEntries}</span> valid baseline
          </div>
        </div>

        {/* Flagged Anomalies */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Flagged Anomalies
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-moderate">{stats.flaggedEntries}</span>
            <span className="text-xs text-text-muted">({flaggedPercentage}%)</span>
          </div>
          <div className="text-xs text-text-muted mt-2">
            Score &ge; 50.0 composite threshold
          </div>
        </div>

        {/* Critical Anomalies (>=75) */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Critical Risk
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-critical">{stats.criticalAnomalies}</span>
            <span className="text-xs text-text-muted">score &ge; 75</span>
          </div>
          <div className="text-xs text-text-muted mt-2">
            Multi-signal high severity events
          </div>
        </div>

        {/* Malformed / Invalid Logs */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Data Quality Issues
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-invalid">{stats.invalidEntries}</span>
            <span className="text-xs text-text-muted">malformed</span>
          </div>
          <div className="text-xs text-text-muted mt-2">
            Isolated from anomaly scoring
          </div>
        </div>

        {/* Average Anomaly Score */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Avg Anomaly Score
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-text-primary">
              {stats.flaggedEntries > 0 ? stats.avgAnomalyScore : "0.0"}
            </span>
            <span className="text-xs text-text-muted">/ 100</span>
          </div>
          <div className="text-xs text-text-muted mt-2">
            {stats.lastIngestedAt
              ? `Last: ${new Date(stats.lastIngestedAt).toLocaleTimeString()}`
              : "No data"}
          </div>
        </div>

        {/* Analyst Precision */}
        <div className="bg-surface border border-border rounded-lg p-5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block mb-2">
            Analyst Precision
          </span>
          <div className="flex items-baseline gap-2">
            <span className={`font-semibold text-text-primary ${precisionText === "Not yet reviewed" ? "text-sm text-text-muted" : "text-2xl text-accent"}`}>
              {precisionText}
            </span>
          </div>
          <div className="text-xs text-text-muted mt-2 truncate" title={reviewedText}>
            {reviewedText}
          </div>
        </div>
      </div>

      {/* Signal Distribution — Aggregate Stacked Bar */}
      {stats.flaggedEntries > 0 && stats.topSignals.length > 0 && (
        <div className="bg-surface border border-border rounded-lg px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span>Detection Signals</span>
          </div>
          <div className="flex items-center gap-3 flex-1 max-w-md w-full">
            {/* Stacked bar */}
            <div className="flex-1 flex overflow-hidden rounded h-2">
              {stats.topSignals.map(({ signal, count }) => (
                <div
                  key={signal}
                  title={`${signal}: ${count} fires`}
                  style={{
                    width: totalSignalCount > 0 ? `${(count / totalSignalCount) * 100}%` : "0%",
                    backgroundColor: SIGNAL_BAR_COLORS[signal] || "#3a4050",
                    opacity: 0.8,
                  }}
                />
              ))}
            </div>
            {/* Legend */}
            <div className="flex items-center gap-3 text-[11px] text-text-muted shrink-0">
              {stats.topSignals.map(({ signal, count }) => (
                <span key={signal} className="flex items-center gap-1">
                  <span
                    className="w-1.5 h-1.5 rounded-full inline-block"
                    style={{ backgroundColor: SIGNAL_BAR_COLORS[signal] || "#3a4050" }}
                  />
                  {signal.charAt(0) + signal.slice(1).toLowerCase()}
                  <span className="font-mono text-text-primary">{count}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
