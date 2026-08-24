"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Shield, CheckCircle, Database } from "lucide-react";
import { DashboardStats } from "@/components/StatsHeader";

export default function ValidationReportPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch("/api/stats");
        if (res.ok) {
          const data = await res.json();
          setStats(data);
        }
      } catch (err) {
        console.error("Failed to fetch live stats for validation report:", err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchStats();
  }, []);

  const iterations = [
    {
      id: "iter-1",
      title: "Iteration 1: Initial Rarity Logic (OR Tiers)",
      sampleSize: "350 rows sampled from log-data.csv",
      flaggedCount: 139,
      flagRate: "39.7%",
      status: "High False Positives",
      finding:
        "Loose OR conditions (`||`) in rarity scoring allowed high-volume pairs on large datasets to qualify as 'rare' simply because their count represented a small percentage of a huge total.",
    },
    {
      id: "iter-2",
      title: "Iteration 2: Tiers Corrected from OR to AND",
      sampleSize: "350 rows sampled from log-data.csv",
      flaggedCount: 146,
      flagRate: "41.7%",
      status: "Worse (False Positive Skew)",
      finding:
        "Switching tier logic to AND (`&&`) corrected the lower bounds, but revealed the deeper root cause: the `occurrences === 1` branch awarded an unconditional flat 25 pts with no percentage check. In high-cardinality datasets (>95% singletons), being a one-off visitor is the norm, auto-crossing the 50.0 threshold when paired with any 4xx/5xx status.",
    },
    {
      id: "iter-3",
      title: "Iteration 3: Dataset-Relative Singleton Ratio Calibration",
      sampleSize: "350 rows sampled from log-data.csv",
      flaggedCount: 17,
      flagRate: "4.9%",
      status: "Validated & Calibrated",
      finding:
        "Rarity is now dynamically calibrated by computing dataset `singletonRatio` and deriving `confidenceFactor = clamp(1 - singletonRatio, 0.3, 1.0)`. On high-cardinality datasets, rarity contribution is dampened by up to 70% ($25 \\times 0.30 \\rightarrow 8\\text{ pts}$), isolating genuine multi-signal compound anomalies.",
    },
  ];

  return (
    <div className="min-h-screen bg-bg text-text-primary flex flex-col font-sans">
      {/* Top Navbar */}
      <header className="border-b border-border bg-surface sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </Link>
            <span className="text-border">|</span>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-accent" />
              <h1 className="text-sm font-semibold text-text-primary">
                Detection Engine Validation Report
              </h1>
            </div>
          </div>

          <span className="text-xs text-text-muted font-mono">Postmortem & Calibration Journey</span>
        </div>
      </header>

      {/* Main Document Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Document Header */}
        <div className="border-b border-border pb-6 space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-mono bg-surface border border-border text-accent">
            INTERNAL ENGINEERING POSTMORTEM
          </div>
          <h2 className="text-2xl font-bold text-text-primary">
            Detection Engine Real-World Validation & Calibration
          </h2>
          <p className="text-xs text-text-muted leading-relaxed max-w-3xl">
            A self-documented engineering trace detailing how the multi-signal anomaly engine was stress-tested against synthetic ground-truth and real-world reference datasets (`log-data.csv`), identifying false-positive skew, and implementing dataset-relative calibration.
          </p>
        </div>

        {/* SECTION A: Why Validate Against Real Data */}
        <section className="bg-surface border border-border rounded-md p-6 space-y-3">
          <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
            <span>Section A — Motivation: Why Validate Against Real-World Data</span>
          </h3>
          <p className="text-xs text-text-muted leading-relaxed">
            Synthetic seed datasets are intentionally constructed with known ground-truth anomalies. However, synthetic models often feature clean, predictable source IP distributions and baseline ratios. Testing against uncurated production logs (<code className="font-mono text-text-primary text-[11px]">log-data.csv</code> — 10,000 real-world production rows across Jan 1–7 2023) is necessary to uncover high-cardinality edge cases that hand-crafted test data fails to simulate.
          </p>
        </section>

        {/* SECTION B, C, D: Iteration Progression Chart */}
        <section className="bg-surface border border-border rounded-md p-6 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              Flagged Anomaly Progression Across Calibration Iterations
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Testing a 350-row sample from real-world reference dataset <code className="font-mono text-text-primary text-[11px]">log-data.csv</code>:
            </p>
          </div>

          {/* Visual Progression Bar Chart */}
          <div className="space-y-4 pt-2">
            {iterations.map((item) => (
              <div key={item.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-text-primary">{item.title}</span>
                  <span className="font-mono text-text-muted">
                    {item.flaggedCount} / 350 flagged ({item.flagRate})
                  </span>
                </div>
                <div className="w-full bg-bg h-3 rounded overflow-hidden flex">
                  <div
                    style={{
                      width: `${(item.flaggedCount / 350) * 100}%`,
                      backgroundColor: item.flaggedCount === 17 ? "#2CB67D" : "#E5484D",
                      opacity: 0.85,
                    }}
                    className="h-full transition-all"
                  />
                  <div className="flex-1 bg-border/30" />
                </div>
              </div>
            ))}
          </div>

          {/* Detailed Findings Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {iterations.map((item) => (
              <div key={item.id} className="bg-bg border border-border rounded-md p-4 space-y-2">
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded border inline-block ${
                    item.flaggedCount === 17
                      ? "text-normal border-normal/30 bg-normal/10"
                      : "text-critical border-critical/30 bg-critical/10"
                  }`}
                >
                  {item.status}
                </span>
                <h4 className="text-xs font-semibold text-text-primary">{item.title}</h4>
                <p className="text-[11px] text-text-muted leading-relaxed">{item.finding}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION E: Current Live Validated State */}
        <section className="bg-surface border border-border rounded-md p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-normal" />
                <span>Section E — Live System State</span>
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Live metrics dynamically fetched from the application database via <code className="font-mono text-text-primary text-[11px]">/api/stats</code>:
              </p>
            </div>
            {isLoading && <span className="text-xs text-text-muted animate-pulse font-mono">Fetching live metrics...</span>}
          </div>

          {stats ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="bg-bg p-4 rounded-md border border-border space-y-1">
                <span className="text-text-muted text-[11px] uppercase tracking-wider block">Total Database Logs</span>
                <span className="text-xl font-bold font-mono text-text-primary">{stats.totalEntries.toLocaleString()}</span>
                <span className="text-[11px] text-text-muted block">{stats.validEntries} valid baseline records</span>
              </div>

              <div className="bg-bg p-4 rounded-md border border-border space-y-1">
                <span className="text-text-muted text-[11px] uppercase tracking-wider block">Flagged Anomalies</span>
                <span className="text-xl font-bold font-mono text-moderate">{stats.flaggedEntries}</span>
                <span className="text-[11px] text-text-muted block">Composite score &ge; 50.0</span>
              </div>

              <div className="bg-bg p-4 rounded-md border border-border space-y-1">
                <span className="text-text-muted text-[11px] uppercase tracking-wider block">Analyst Reviewed</span>
                <span className="text-xl font-bold font-mono text-accent">
                  {stats.analystStats?.reviewedCount ?? 0}
                </span>
                <span className="text-[11px] text-text-muted block">
                  {stats.analystStats?.truePositiveCount ?? 0} true pos, {stats.analystStats?.falsePositiveCount ?? 0} false pos
                </span>
              </div>

              <div className="bg-bg p-4 rounded-md border border-border space-y-1">
                <span className="text-text-muted text-[11px] uppercase tracking-wider block">Human Precision</span>
                <span className="text-xl font-bold font-mono text-normal">
                  {stats.analystStats?.precisionPercentage !== null && stats.analystStats?.precisionPercentage !== undefined
                    ? `${stats.analystStats.precisionPercentage}%`
                    : "Not yet reviewed"}
                </span>
                <span className="text-[11px] text-text-muted block">Based on analyst verdict reviews</span>
              </div>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-text-muted">
              Failed to load live database state. Ensure the database connection is active.
            </div>
          )}
        </section>

        {/* Footer info */}
        <div className="text-center text-xs text-text-muted pt-4 border-t border-border flex items-center justify-between">
          <span>Smart Log Analyzer & Anomaly Detector &mdash; Engineering Validation Documentation</span>
          <Link href="/" className="text-accent hover:underline font-medium">
            Return to Dashboard &rarr;
          </Link>
        </div>
      </main>
    </div>
  );
}
