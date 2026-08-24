"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  StatsHeader,
  DashboardStats,
} from "@/components/StatsHeader";
import {
  FilterToolbar,
  FilterType,
} from "@/components/FilterToolbar";
import {
  LogDetailDrawer,
  LogDetailEntry,
} from "@/components/LogDetailDrawer";
import { IngestModal } from "@/components/IngestModal";
import { SignalBar } from "@/components/SignalBar";
import { ScoreBreakdown } from "@/lib/anomaly-detection";
import {
  ChevronLeft,
  ChevronRight,
  Shield,
  Sparkles,
  Inbox,
  ExternalLink,
} from "lucide-react";

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [logs, setLogs] = useState<LogDetailEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isReseeding, setIsReseeding] = useState(false);

  // Filters & Pagination State
  const [currentFilter, setCurrentFilter] = useState<FilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Modals & Drawers
  const [selectedLog, setSelectedLog] = useState<LogDetailEntry | null>(null);
  const [isIngestOpen, setIsIngestOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1); // Reset to page 1 on new search
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch Dashboard Stats
  const fetchStats = useCallback(async () => {
    try {
      setLoadingStats(true);
      const res = await fetch("/api/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error("Failed to fetch stats:", err);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  // Fetch Paginated Logs
  const fetchLogs = useCallback(async () => {
    try {
      setLoadingLogs(true);
      const params = new URLSearchParams({
        filter: currentFilter,
        search: debouncedSearch,
        page: page.toString(),
        pageSize: pageSize.toString(),
        sortBy: "timestamp",
        sortOrder: "desc",
      });

      const res = await fetch(`/api/logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTotalCount(data.pagination?.totalCount || 0);
        setTotalPages(data.pagination?.totalPages || 1);
      }
    } catch (err) {
      console.error("Failed to fetch logs:", err);
    } finally {
      setLoadingLogs(false);
    }
  }, [currentFilter, debouncedSearch, page, pageSize]);

  // Initial load and filter updates
  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Handle Refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([fetchStats(), fetchLogs()]);
    setIsRefreshing(false);
  };

  // Handle 1-click Re-seed
  const handleReseed = async () => {
    setIsReseeding(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        showToast(
          `Seeded dataset with ${data.stats.totalIngested} logs (${data.stats.flaggedCount} anomalies, ${data.stats.invalidCount} malformed entries)`
        );
        await Promise.all([fetchStats(), fetchLogs()]);
      } else {
        showToast(`Seeding failed: ${data.error}`);
      }
    } catch (err) {
      showToast("Error connecting to seed API");
    } finally {
      setIsReseeding(false);
    }
  };

  // Handle updating single log entry after AI generation
  const handleLogUpdated = (updated: LogDetailEntry) => {
    setSelectedLog(updated);
    setLogs((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    fetchStats(); // Update stats if AI triage state changed
  };

  /** Try to parse the scoreBreakdown for a flagged entry */
  const getBreakdown = (log: LogDetailEntry): ScoreBreakdown | null => {
    if (!log.flaggedEntry) return null;
    if (log.flaggedEntry.scoreBreakdownParsed) return log.flaggedEntry.scoreBreakdownParsed;
    try {
      return JSON.parse(log.flaggedEntry.scoreBreakdown);
    } catch {
      return null;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg text-text-primary">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-surface border border-border text-text-primary px-4 py-3 rounded-md flex items-center gap-3 text-xs">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Navbar */}
      <header className="border-b border-border bg-surface sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="w-5 h-5 text-accent" />
            <div>
              <h1 className="text-sm font-semibold text-text-primary">
                Smart Log Analyzer & Anomaly Detector
              </h1>
              <p className="text-[11px] text-text-muted">
                Deterministic multi-signal scoring with Gemini AI root-cause analysis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <Link
              href="/validation"
              className="text-text-muted hover:text-text-primary transition-colors flex items-center gap-1 font-medium"
            >
              Validation Report &rarr;
            </Link>
            <div className="hidden md:flex items-center gap-2 text-text-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-normal inline-block" />
              <span>Engine Active</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Header Stats Cards */}
        <StatsHeader stats={stats} isLoading={loadingStats} />

        {/* Filters and Action Bar */}
        <FilterToolbar
          currentFilter={currentFilter}
          onFilterChange={(f) => {
            setCurrentFilter(f);
            setPage(1);
          }}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onRefresh={handleRefresh}
          onOpenIngest={() => setIsIngestOpen(true)}
          onReseed={handleReseed}
          isReseeding={isReseeding}
          isRefreshing={isRefreshing}
          totalMatching={totalCount}
        />

        {/* LOG STREAM TABLE */}
        <div className="bg-surface border border-border rounded-lg overflow-hidden">
          {loadingLogs ? (
            <div className="p-12 text-center space-y-3">
              <div className="inline-block w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-text-muted">Loading log stream...</p>
            </div>
          ) : logs.length === 0 ? (
            /* EMPTY DATASET STATE */
            <div className="p-16 text-center space-y-4 max-w-md mx-auto">
              <Inbox className="w-10 h-10 text-text-muted mx-auto" />
              <div>
                <h3 className="text-sm font-semibold text-text-primary">No Log Entries Found</h3>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  {searchQuery || currentFilter !== "all"
                    ? "No logs match the current filter or search criteria. Try clearing the filter."
                    : "The database is currently empty. Ingest a batch of logs or load our realistic synthetic dataset to test anomaly detection."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  onClick={handleReseed}
                  disabled={isReseeding}
                  className="px-4 py-2 text-xs font-medium bg-accent hover:bg-accent/90 text-white rounded-md transition-colors"
                >
                  {isReseeding ? "Seeding..." : "Load Sample Dataset (300 logs)"}
                </button>
                <button
                  onClick={() => setIsIngestOpen(true)}
                  className="px-4 py-2 text-xs font-medium bg-surface hover:bg-border/50 text-text-muted border border-border rounded-md transition-colors"
                >
                  Ingest Custom Logs
                </button>
              </div>
            </div>
          ) : (
            /* LOG TABLE */
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg border-b border-border text-[11px] font-medium text-text-muted uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4 w-12">ID</th>
                    <th className="py-2.5 px-4 w-32">Score</th>
                    <th className="py-2.5 px-4 w-44">Timestamp (UTC)</th>
                    <th className="py-2.5 px-4 w-36">Source</th>
                    <th className="py-2.5 px-4">Event / Route</th>
                    <th className="py-2.5 px-4 w-16 text-right">Status</th>
                    <th className="py-2.5 px-4">Reason</th>
                    <th className="py-2.5 px-4 w-20 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {logs.map((log) => {
                    const isFlagged = Boolean(log.flaggedEntry);
                    const isInvalid = !log.isValid;
                    const score = log.flaggedEntry?.anomalyScore ?? 0;
                    const isCritical = score >= 75;
                    const breakdown = getBreakdown(log);

                    // Left border indicator color
                    let borderColor = "border-l-transparent";
                    if (isCritical) {
                      borderColor = "border-l-critical";
                    } else if (isFlagged) {
                      borderColor = "border-l-moderate";
                    } else if (isInvalid) {
                      borderColor = "border-l-invalid";
                    }

                    return (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className={`transition-colors cursor-pointer hover:bg-border/20 border-l-2 ${borderColor}`}
                      >
                        {/* ID */}
                        <td className="py-2 px-4 font-mono text-text-muted text-[11px]">#{log.id}</td>

                        {/* Score + Signal Bar */}
                        <td className="py-2 px-4">
                          {isInvalid ? (
                            <div className="flex items-center gap-1.5">
                              <span className="w-1 h-1 rounded-full bg-invalid inline-block" />
                              <span className="text-invalid text-[11px]">Invalid</span>
                            </div>
                          ) : isFlagged && breakdown ? (
                            <div className="flex items-center gap-2">
                              <span className={`text-xs font-medium tabular-nums ${isCritical ? "text-critical" : "text-moderate"}`}>
                                {score.toFixed(0)}
                              </span>
                              <div className="w-16">
                                <SignalBar breakdown={breakdown} height={4} />
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="w-1 h-1 rounded-full bg-normal inline-block" />
                              <span className="text-text-muted text-[11px]">Normal</span>
                            </div>
                          )}
                        </td>

                        {/* Timestamp */}
                        <td className="py-2 px-4 font-mono text-text-muted text-[11px] whitespace-nowrap">
                          {log.timestamp ? (
                            <span title={new Date(log.timestamp).toISOString()}>
                              {new Date(log.timestamp).toISOString().replace("T", " ").replace("Z", "")}
                            </span>
                          ) : (
                            <span className="text-invalid italic">Missing</span>
                          )}
                        </td>

                        {/* Source IP / Service */}
                        <td className="py-2 px-4 font-mono text-text-primary text-[11px] truncate max-w-[140px]" title={log.source}>
                          {log.source || <span className="text-invalid italic">Empty</span>}
                        </td>

                        {/* Event / Route */}
                        <td className="py-2 px-4 font-mono text-accent text-[11px] truncate max-w-[220px]" title={log.eventType}>
                          {log.eventType || <span className="text-invalid italic">Empty</span>}
                        </td>

                        {/* Status Code */}
                        <td className="py-2 px-4 text-right font-mono text-[11px]">
                          {log.statusCode !== null ? (
                            <span
                              className={`tabular-nums ${
                                log.statusCode >= 500
                                  ? "text-critical"
                                  : log.statusCode >= 400
                                  ? "text-moderate"
                                  : "text-normal"
                              }`}
                            >
                              {log.statusCode}
                            </span>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>

                        {/* Reason / Issue Summary */}
                        <td className="py-2 px-4 max-w-[260px] truncate text-[11px]">
                          {isInvalid ? (
                            <span className="text-invalid" title={log.validationIssue || ""}>
                              {log.validationIssue}
                            </span>
                          ) : isFlagged && log.flaggedEntry ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-text-primary truncate" title={log.flaggedEntry.reasonSummary}>
                                {log.flaggedEntry.reasonSummary}
                              </span>
                              {log.flaggedEntry.aiStatus === "generated" && (
                                <span title="Gemini AI Root Cause Generated">
                                  <Sparkles className="w-3 h-3 text-accent shrink-0" />
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-text-muted">Baseline traffic</span>
                          )}
                        </td>

                        {/* Action */}
                        <td className="py-2 px-4 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLog(log);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-accent hover:bg-border/30 text-[11px] font-medium transition-colors"
                          >
                            Inspect <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          {logs.length > 0 && (
            <div className="bg-bg border-t border-border px-4 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="bg-surface border border-border text-text-primary rounded-md px-2 py-1 focus:outline-none focus:border-accent text-xs"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
                <span>
                  Page <span className="text-text-primary font-medium">{page}</span> of{" "}
                  <span className="text-text-primary font-medium">{totalPages}</span>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="p-1.5 rounded-md bg-surface border border-border text-text-muted hover:bg-border/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="p-1.5 rounded-md bg-surface border border-border text-text-muted hover:bg-border/50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Slide-over Inspection Drawer */}
      <LogDetailDrawer
        log={selectedLog}
        onClose={() => setSelectedLog(null)}
        onLogUpdated={handleLogUpdated}
      />

      {/* Ingestion Dialog */}
      <IngestModal
        isOpen={isIngestOpen}
        onClose={() => setIsIngestOpen(false)}
        onIngestSuccess={() => {
          showToast("Batch ingestion processed successfully.");
          handleRefresh();
        }}
      />
    </div>
  );
}
