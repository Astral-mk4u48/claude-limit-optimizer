"use client";

import type { WorkloadAnalysis } from "@/lib/analyzer";
import { IconAlertTriangle, IconCheck } from "@tabler/icons-react";

interface WorkloadBurnPanelProps {
  workload: WorkloadAnalysis;
  itpmLimit: number | null;
}

export function WorkloadBurnPanel({ workload, itpmLimit }: WorkloadBurnPanelProps) {
  const maxTurnTokens = Math.max(
    1,
    ...workload.turnProjections.map((t) => t.baselineInputTokens)
  );
  const visibleTurns = workload.turnProjections.slice(0, 12);
  const totalSavedTokens =
    workload.tokensSavedByResearchOffload + workload.tokensSavedByCaching;
  const costReductionPct =
    workload.baselineSessionUsd > 0
      ? Math.round(
          ((workload.baselineSessionUsd - workload.optimizedSessionUsd) /
            workload.baselineSessionUsd) *
            100
        )
      : 0;

  return (
    <section aria-labelledby="burn-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="burn-heading" className="text-[15px] font-semibold text-ink">
            Multi-Turn Research Context Burn
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Every follow-up turn resends prior conversation history. Splitting open-ended research from coding keeps input growth flat.
          </p>
        </div>

        {workload.firstTurnExceedingItpm !== null && itpmLimit !== null ? (
          <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-inner)] border border-warn-border bg-warn-soft px-2.5 py-1 text-[12px] font-semibold text-warn">
            <IconAlertTriangle size={15} stroke={1.5} aria-hidden="true" />
            <span>
              Turn {workload.firstTurnExceedingItpm} exceeds {itpmLimit.toLocaleString()} ITPM
            </span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-inner)] border border-ok-border bg-ok-soft px-2.5 py-1 text-[12px] font-semibold text-ok">
            <IconCheck size={15} stroke={1.5} aria-hidden="true" />
            <span>All {workload.turnsInSession} turns fit within ITPM</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 border-y border-border py-4 sm:grid-cols-4">
        <div>
          <div className="text-[12px] font-medium text-muted">Baseline Input</div>
          <div className="mt-1 font-mono text-[16px] font-semibold text-ink tabular-nums">
            {workload.cumulativeBaselineInputTokens.toLocaleString()}
          </div>
          <div className="text-[12px] text-muted tabular-nums">
            {workload.turnsInSession} turns ({workload.researchTurns} research)
          </div>
        </div>

        <div>
          <div className="text-[12px] font-medium text-muted">Reclaimable Tokens</div>
          <div className="mt-1 font-mono text-[16px] font-semibold text-accent tabular-nums">
            {totalSavedTokens.toLocaleString()}
          </div>
          <div className="text-[12px] text-muted">Offload + caching</div>
        </div>

        <div>
          <div className="text-[12px] font-medium text-muted">Session Cost</div>
          <div className="mt-1 font-mono text-[16px] font-semibold text-ink tabular-nums">
            ${workload.baselineSessionUsd.toFixed(3)}
            <span className="ml-1.5 text-[13px] font-medium text-ok">
              to ${workload.optimizedSessionUsd.toFixed(3)}
            </span>
          </div>
          <div className="text-[12px] text-muted tabular-nums">
            {costReductionPct > 0 ? `${costReductionPct}% lower spend` : "Baseline rate"}
          </div>
        </div>

        <div>
          <div className="text-[12px] font-medium text-muted">Safe Turns Left</div>
          <div className="mt-1 font-mono text-[16px] font-semibold text-ink tabular-nums">
            {workload.safeTurnsRemainingInWindow}
          </div>
          <div className="text-[12px] text-muted">In current minute</div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
          <span>
            Per-turn input tokens (showing turns 1-{visibleTurns.length} of{" "}
            {workload.turnsInSession})
          </span>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-[var(--radius-pill)] bg-border-strong" />
              Unoptimized thread
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-[var(--radius-pill)] bg-accent" />
              Research offloaded
            </span>
          </div>
        </div>

        <div className="space-y-1.5 rounded-[var(--radius-mid)] border border-border bg-surface p-3">
          {visibleTurns.map((row) => {
            const baselinePct = Math.max(4, Math.round((row.baselineInputTokens / maxTurnTokens) * 100));
            const optimizedPct = Math.max(
              3,
              Math.round((row.optimizedInputTokens / maxTurnTokens) * 100)
            );
            return (
              <div
                key={row.turn}
                className="grid grid-cols-[44px_minmax(0,1fr)_96px] items-center gap-2 text-[12px]"
              >
                <span className="font-mono text-muted tabular-nums">T{row.turn}</span>
                <div className="relative h-3.5 w-full overflow-hidden rounded-[var(--radius-inner)] bg-well">
                  <div
                    className={`absolute inset-y-0 left-0 rounded-[var(--radius-inner)] transition-all duration-200 ease-out ${
                      row.exceedsItpm ? "bg-warn-border" : "bg-border-strong"
                    }`}
                    style={{ width: `${baselinePct}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-[var(--radius-inner)] bg-accent transition-all duration-200 ease-out"
                    style={{ width: `${optimizedPct}%` }}
                  />
                </div>
                <span className="text-right font-mono text-ink-secondary tabular-nums">
                  {row.baselineInputTokens.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {workload.recommendations.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[13px] font-semibold text-ink">Optimization Actions</h3>
          <div className="divide-y divide-border rounded-[var(--radius-mid)] border border-border bg-surface">
            {workload.recommendations.map((rec) => (
              <div key={rec.id} className="p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink">{rec.title}</span>
                  <span className="font-mono text-[12px] font-medium text-accent tabular-nums">
                    {rec.impactSummary}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-muted">{rec.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
