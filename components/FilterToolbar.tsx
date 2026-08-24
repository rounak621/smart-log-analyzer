"use client";

import React from "react";
import {
  Search,
  RefreshCw,
  UploadCloud,
  Database,
} from "lucide-react";

export type FilterType = "all" | "flagged" | "invalid" | "normal";

interface FilterToolbarProps {
  currentFilter: FilterType;
  onFilterChange: (filter: FilterType) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onRefresh: () => void;
  onOpenIngest: () => void;
  onReseed: () => void;
  isReseeding: boolean;
  isRefreshing: boolean;
  totalMatching: number;
}

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  currentFilter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  onRefresh,
  onOpenIngest,
  onReseed,
  isReseeding,
  isRefreshing,
  totalMatching,
}) => {
  const tabs: Array<{ id: FilterType; label: string }> = [
    { id: "all", label: "All Logs" },
    { id: "flagged", label: "Flagged Anomalies" },
    { id: "invalid", label: "Data Quality" },
    { id: "normal", label: "Normal Baseline" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Underline Tab Filters */}
        <div className="flex items-center gap-1 border-b border-border">
          {tabs.map((tab) => {
            const isActive = currentFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-2 text-xs font-medium transition-colors relative ${
                  isActive
                    ? "text-accent"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent rounded-t" />
                )}
              </button>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 self-end lg:self-auto">
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh logs"
            className="p-2 rounded-md bg-surface hover:bg-border/50 text-text-muted transition-colors border border-border text-xs flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-accent" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={onOpenIngest}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-accent hover:bg-accent/90 text-white font-medium text-xs transition-colors"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Ingest Batch</span>
          </button>

          <button
            onClick={onReseed}
            disabled={isReseeding}
            title="Wipe and re-seed ~300 logs with 18 anomalies and 7 malformed entries"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-surface hover:bg-border/50 text-text-muted border border-border font-medium text-xs transition-colors disabled:opacity-50"
          >
            <Database className={`w-3.5 h-3.5 ${isReseeding ? "animate-spin" : ""}`} />
            <span>{isReseeding ? "Seeding..." : "Load Sample Dataset"}</span>
          </button>
        </div>
      </div>

      {/* Search Input & Count */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search source IP, endpoint, error message..."
            className="w-full bg-surface border border-border focus:border-accent rounded-md pl-9 pr-3 py-1.5 text-xs text-text-primary placeholder-text-muted/60 focus:outline-none focus:ring-1 focus:ring-accent font-mono"
          />
        </div>

        <div className="text-xs text-text-muted self-end sm:self-auto">
          Showing <span className="font-medium text-text-primary">{totalMatching}</span> matching entries
        </div>
      </div>
    </div>
  );
};
