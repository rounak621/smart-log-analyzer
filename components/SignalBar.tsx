"use client";

import React from "react";
import { ScoreBreakdown } from "@/lib/anomaly-detection";

/**
 * SignalBar — Compact horizontal stacked bar showing proportional signal segments.
 * The signature visual element for the redesigned dashboard.
 * Used in: StatsHeader, log table rows, LogDetailDrawer.
 */

interface SignalBarProps {
  breakdown: ScoreBreakdown;
  /** Height in pixels. Defaults to 6. */
  height?: number;
  /** Show tooltip labels on hover. Defaults to true. */
  showTooltips?: boolean;
  /** Render a larger, detailed version with labels. */
  detailed?: boolean;
}

// Muted signal colors — desaturated, not neon
const SIGNAL_COLORS = {
  severity: "#E5484D",   // critical red
  rarity: "#7C6DC6",     // muted indigo
  burst: "#D4883A",      // warm amber
  timing: "#4A90D9",     // muted blue
} as const;

export const SignalBar: React.FC<SignalBarProps> = ({
  breakdown,
  height = 6,
  showTooltips = true,
  detailed = false,
}) => {
  const maxTotal = breakdown.maxSeverity + breakdown.maxRarity + breakdown.maxBurst + breakdown.maxTiming; // 100
  const segments = [
    { key: "severity", label: "Severity", value: breakdown.severityScore, max: breakdown.maxSeverity, color: SIGNAL_COLORS.severity },
    { key: "rarity", label: "Rarity", value: breakdown.rarityScore, max: breakdown.maxRarity, color: SIGNAL_COLORS.rarity },
    { key: "burst", label: "Burst", value: breakdown.burstScore, max: breakdown.maxBurst, color: SIGNAL_COLORS.burst },
    { key: "timing", label: "Timing", value: breakdown.timingScore, max: breakdown.maxTiming, color: SIGNAL_COLORS.timing },
  ].filter(s => s.value > 0);

  if (detailed) {
    return (
      <div className="space-y-3">
        {/* Stacked bar */}
        <div className="flex items-center gap-3">
          <div
            className="flex-1 flex overflow-hidden rounded"
            style={{ height: `${Math.max(height, 8)}px` }}
          >
            {segments.map((s) => (
              <div
                key={s.key}
                title={showTooltips ? `${s.label}: ${s.value}/${s.max} pts` : undefined}
                style={{
                  width: `${(s.value / maxTotal) * 100}%`,
                  backgroundColor: s.color,
                  opacity: 0.85,
                }}
                className="transition-all"
              />
            ))}
            {/* Remaining (unfilled) */}
            <div className="flex-1 bg-border/50" />
          </div>
          <span className="text-sm font-semibold text-text-primary tabular-nums w-16 text-right">
            {breakdown.totalScore.toFixed(1)}
          </span>
        </div>

        {/* Legend row */}
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-text-muted">
          {[
            { key: "severity", label: "Severity", value: breakdown.severityScore, max: breakdown.maxSeverity, color: SIGNAL_COLORS.severity },
            { key: "rarity", label: "Rarity", value: breakdown.rarityScore, max: breakdown.maxRarity, color: SIGNAL_COLORS.rarity },
            { key: "burst", label: "Burst", value: breakdown.burstScore, max: breakdown.maxBurst, color: SIGNAL_COLORS.burst },
            { key: "timing", label: "Timing", value: breakdown.timingScore, max: breakdown.maxTiming, color: SIGNAL_COLORS.timing },
          ].map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: s.color, opacity: s.value > 0 ? 0.85 : 0.25 }}
              />
              <span>{s.label}</span>
              <span className="font-mono text-text-primary text-[11px]">
                {s.value}/{s.max}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Compact inline version
  return (
    <div
      className="flex overflow-hidden rounded"
      style={{ height: `${height}px`, minWidth: "48px" }}
    >
      {segments.map((s) => (
        <div
          key={s.key}
          title={showTooltips ? `${s.label}: ${s.value}/${s.max} pts` : undefined}
          style={{
            width: `${(s.value / maxTotal) * 100}%`,
            backgroundColor: s.color,
            opacity: 0.85,
          }}
          className="transition-all"
        />
      ))}
      <div className="flex-1 bg-border/40" />
    </div>
  );
};
