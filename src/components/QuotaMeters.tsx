"use client";

import type { QuotaBucket } from "@/lib/analyzer";

interface QuotaMetersProps {
  buckets: QuotaBucket[];
  windowResetReached: boolean;
}

function getBarColor(usedPct: number, remaining: number, resetReached: boolean): string {
  if (resetReached) return "bg-ok";
  if (remaining === 0 || usedPct >= 95) return "bg-danger";
  if (usedPct >= 75) return "bg-warn";
  return "bg-accent";
}

function formatUtcClock(iso: string | null): string {
  if (!iso) return "Not reported";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not reported";
  return d.toISOString().slice(11, 19) + " UTC";
}

export function QuotaMeters({ buckets, windowResetReached }: QuotaMetersProps) {
  if (buckets.length === 0) {
    return (
      <div className="rounded-[var(--radius-mid)] border border-border bg-well p-4 text-[14px] text-muted">
        No per-minute quota buckets were reported in this response.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {buckets.map((bucket) => {
        const displayRemaining = windowResetReached ? bucket.limit : bucket.remaining;
        const displayUsedPct = windowResetReached ? 0 : bucket.usedPct;
        const fillWidth = Math.max(0, Math.min(100, displayUsedPct));
        const barColor = getBarColor(displayUsedPct, displayRemaining, windowResetReached);

        return (
          <div
            key={bucket.name}
            className="rounded-[var(--radius-mid)] border border-border bg-surface p-4"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold text-ink">{bucket.label}</span>
              <span className="font-mono text-[12px] font-medium text-muted tabular-nums">
                {displayUsedPct.toFixed(1)}% used
              </span>
            </div>

            <div className="mt-2 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-[20px] font-semibold text-ink">
                {displayRemaining.toLocaleString()}
              </span>
              <span className="text-[13px] text-muted">
                / {bucket.limit.toLocaleString()} left
              </span>
            </div>

            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-[var(--radius-pill)] bg-well"
              role="progressbar"
              aria-label={bucket.label}
              aria-valuenow={Math.round(displayUsedPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-[var(--radius-pill)] transition-all duration-200 ease-out ${barColor}`}
                style={{ width: `${fillWidth}%` }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[12px] text-muted">
              <span>
                {windowResetReached
                  ? "Window replenished"
                  : `${bucket.used.toLocaleString()} consumed`}
              </span>
              <span className="font-mono tabular-nums">
                Reset {formatUtcClock(bucket.resetAt)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
