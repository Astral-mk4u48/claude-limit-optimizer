import { CLAUDE_MODELS, type ClaudeModelId } from "./models";
import type { WorkloadInput } from "./schemas";

export interface QuotaBucket {
  name: "requests" | "input_tokens" | "output_tokens" | "tokens";
  label: string;
  limit: number;
  remaining: number;
  used: number;
  usedPct: number;
  resetAt: string | null;
  resetInSeconds: number | null;
}

export interface ParsedRateLimits {
  httpStatus: number;
  requestId: string | null;
  organizationId: string | null;
  retryAfterSeconds: number | null;
  buckets: QuotaBucket[];
  inferredTier: "Tier 1" | "Tier 2" | "Tier 3" | "Tier 4" | "Custom";
  status: "healthy" | "warning" | "rate_limited";
  earliestResetAt: string | null;
  earliestResetInSeconds: number | null;
  headerCount: number;
}

export interface TurnProjection {
  turn: number;
  baselineInputTokens: number;
  optimizedInputTokens: number;
  cumulativeBaselineTokens: number;
  cumulativeOptimizedTokens: number;
  exceedsItpm: boolean;
}

export interface OptimizationRecommendation {
  id: string;
  title: string;
  impactSummary: string;
  tokensSaved: number;
  usdSavedPerSession: number;
  detail: string;
}

export interface WorkloadAnalysis {
  effectiveSystemTokens: number;
  turnsInSession: number;
  researchTurns: number;
  codingTurns: number;
  cumulativeBaselineInputTokens: number;
  cumulativeBaselineOutputTokens: number;
  cumulativeOptimizedInputTokens: number;
  tokensSavedByResearchOffload: number;
  tokensSavedByCaching: number;
  baselineSessionUsd: number;
  optimizedSessionUsd: number;
  firstTurnExceedingItpm: number | null;
  safeTurnsRemainingInWindow: number;
  turnProjections: TurnProjection[];
  recommendations: OptimizationRecommendation[];
}

export interface UsageCheckResult {
  checkedAt: string;
  mode: "headers" | "live";
  projectName: string;
  model: ClaudeModelId;
  modelLabel: string;
  limits: ParsedRateLimits;
  workload: WorkloadAnalysis;
  autoResetHint: string;
}

/**
 * Calibrated token estimator for Claude BPE tokenization.
 * Approximates subword splits across prose, JSON keys, and code punctuation.
 */
export function estimateClaudeTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;

  const chunks = trimmed.match(/[A-Za-z0-9]+|[^\sA-Za-z0-9]+|\n+/g) ?? [];
  let tokenCount = 0;

  for (const chunk of chunks) {
    if (chunk.startsWith("\n")) {
      tokenCount += chunk.length;
    } else if (/^[A-Za-z0-9]+$/.test(chunk)) {
      tokenCount += chunk.length <= 4 ? 1 : Math.ceil(chunk.length / 3.8);
    } else {
      tokenCount += Math.ceil(chunk.length / 1.5);
    }
  }

  return Math.max(1, Math.round(tokenCount));
}

function parseIntHeader(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseResetTimestamp(
  value: string | undefined,
  nowMs: number
): { iso: string | null; seconds: number | null } {
  if (!value) return { iso: null, seconds: null };
  const trimmed = value.trim();

  // Support relative shorthand like +45s when entered manually in CLI snippets
  const relMatch = /^\+(\d+)s$/i.exec(trimmed);
  if (relMatch && relMatch[1]) {
    const secs = Number.parseInt(relMatch[1], 10);
    return {
      iso: new Date(nowMs + secs * 1000).toISOString(),
      seconds: secs,
    };
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) return { iso: null, seconds: null };

  const diffSeconds = Math.max(0, Math.ceil((parsedMs - nowMs) / 1000));
  return {
    iso: new Date(parsedMs).toISOString(),
    seconds: diffSeconds,
  };
}

export function parseRawHeaderBlock(rawHeaders: string): {
  httpStatus: number;
  map: Record<string, string>;
} {
  const lines = rawHeaders
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let httpStatus = 200;
  const map: Record<string, string> = {};

  for (const line of lines) {
    const statusMatch = /^HTTP\/[\d.]+\s+(\d{3})/i.exec(line);
    if (statusMatch && statusMatch[1]) {
      httpStatus = Number.parseInt(statusMatch[1], 10);
      continue;
    }

    const colonIndex = line.indexOf(":");
    if (colonIndex <= 0) continue;

    const key = line.slice(0, colonIndex).trim().toLowerCase();
    const val = line.slice(colonIndex + 1).trim();
    if (key && val) {
      map[key] = val;
    }
  }

  return { httpStatus, map };
}

export function inferAnthropicTier(
  model: ClaudeModelId,
  requestsLimit: number | null,
  inputTokensLimit: number | null
): "Tier 1" | "Tier 2" | "Tier 3" | "Tier 4" | "Custom" {
  const spec = CLAUDE_MODELS[model];
  for (const tierSpec of spec.tiers) {
    const rpmMatch = requestsLimit !== null && requestsLimit === tierSpec.rpm;
    const itpmMatch = inputTokensLimit !== null && inputTokensLimit === tierSpec.itpm;
    if (rpmMatch && (inputTokensLimit === null || itpmMatch)) {
      return tierSpec.tier;
    }
    if (itpmMatch && requestsLimit === null) {
      return tierSpec.tier;
    }
  }
  return "Custom";
}

export function parseAnthropicHeaders(
  rawHeadersOrMap: string | Record<string, string>,
  model: ClaudeModelId,
  nowMs: number = Date.now(),
  explicitStatus?: number
): ParsedRateLimits {
  const parsed =
    typeof rawHeadersOrMap === "string"
      ? parseRawHeaderBlock(rawHeadersOrMap)
      : { httpStatus: explicitStatus ?? 200, map: rawHeadersOrMap };

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed.map)) {
    headers[k.toLowerCase()] = v;
  }

  const httpStatus = explicitStatus ?? parsed.httpStatus;
  const buckets: QuotaBucket[] = [];

  const bucketConfigs: Array<{
    name: QuotaBucket["name"];
    label: string;
    limitKey: string;
    remainingKey: string;
    resetKey: string;
  }> = [
    {
      name: "requests",
      label: "Requests / min (RPM)",
      limitKey: "anthropic-ratelimit-requests-limit",
      remainingKey: "anthropic-ratelimit-requests-remaining",
      resetKey: "anthropic-ratelimit-requests-reset",
    },
    {
      name: "input_tokens",
      label: "Input Tokens / min (ITPM)",
      limitKey: "anthropic-ratelimit-input-tokens-limit",
      remainingKey: "anthropic-ratelimit-input-tokens-remaining",
      resetKey: "anthropic-ratelimit-input-tokens-reset",
    },
    {
      name: "output_tokens",
      label: "Output Tokens / min (OTPM)",
      limitKey: "anthropic-ratelimit-output-tokens-limit",
      remainingKey: "anthropic-ratelimit-output-tokens-remaining",
      resetKey: "anthropic-ratelimit-output-tokens-reset",
    },
    {
      name: "tokens",
      label: "Combined Tokens / min",
      limitKey: "anthropic-ratelimit-tokens-limit",
      remainingKey: "anthropic-ratelimit-tokens-remaining",
      resetKey: "anthropic-ratelimit-tokens-reset",
    },
  ];

  for (const cfg of bucketConfigs) {
    const limit = parseIntHeader(headers[cfg.limitKey]);
    const remaining = parseIntHeader(headers[cfg.remainingKey]);
    if (limit === null || remaining === null || limit === 0) continue;

    const clampedRemaining = Math.min(remaining, limit);
    const used = Math.max(0, limit - clampedRemaining);
    const usedPct = Number(((used / limit) * 100).toFixed(1));
    const reset = parseResetTimestamp(headers[cfg.resetKey], nowMs);

    buckets.push({
      name: cfg.name,
      label: cfg.label,
      limit,
      remaining: clampedRemaining,
      used,
      usedPct,
      resetAt: reset.iso,
      resetInSeconds: reset.seconds,
    });
  }

  const retryAfterRaw = headers["retry-after"];
  let retryAfterSeconds: number | null = parseIntHeader(retryAfterRaw);
  if (retryAfterSeconds === null && retryAfterRaw) {
    const retryDateMs = Date.parse(retryAfterRaw);
    if (!Number.isNaN(retryDateMs)) {
      retryAfterSeconds = Math.max(0, Math.ceil((retryDateMs - nowMs) / 1000));
    }
  }

  const reqBucket = buckets.find((b) => b.name === "requests");
  const inputBucket =
    buckets.find((b) => b.name === "input_tokens") ??
    buckets.find((b) => b.name === "tokens");

  const inferredTier = inferAnthropicTier(
    model,
    reqBucket?.limit ?? null,
    inputBucket?.limit ?? null
  );

  const anyExhausted =
    httpStatus === 429 || buckets.some((bucket) => bucket.remaining === 0);
  const maxUsedPct = buckets.reduce((acc, b) => Math.max(acc, b.usedPct), 0);

  let status: ParsedRateLimits["status"] = "healthy";
  if (anyExhausted) {
    status = "rate_limited";
  } else if (maxUsedPct >= 75) {
    status = "warning";
  }

  const resetCandidates = buckets
    .filter((b) => b.resetAt !== null && b.resetInSeconds !== null)
    .sort((a, b) => (a.resetInSeconds ?? 999_999) - (b.resetInSeconds ?? 999_999));

  let earliestResetAt = resetCandidates[0]?.resetAt ?? null;
  let earliestResetInSeconds = resetCandidates[0]?.resetInSeconds ?? null;

  if (retryAfterSeconds !== null) {
    if (
      earliestResetInSeconds === null ||
      (anyExhausted && retryAfterSeconds > 0)
    ) {
      earliestResetInSeconds = retryAfterSeconds;
      earliestResetAt = new Date(nowMs + retryAfterSeconds * 1000).toISOString();
    }
  }

  return {
    httpStatus,
    requestId: headers["request-id"] ?? headers["x-request-id"] ?? null,
    organizationId: headers["anthropic-organization-id"] ?? null,
    retryAfterSeconds,
    buckets,
    inferredTier,
    status,
    earliestResetAt,
    earliestResetInSeconds,
    headerCount: Object.keys(headers).length,
  };
}

export function computeWorkloadOptimization(
  model: ClaudeModelId,
  limits: ParsedRateLimits,
  workload: WorkloadInput
): WorkloadAnalysis {
  const spec = CLAUDE_MODELS[model];
  const haikuSpec = CLAUDE_MODELS["claude-3-5-haiku-20241022"];

  const effectiveSystemTokens =
    workload.systemPromptText.trim().length > 0
      ? estimateClaudeTokens(workload.systemPromptText)
      : workload.systemPromptTokens;

  const turns = workload.turnsInSession;
  const researchTurns = Math.round((turns * workload.researchTurnSharePct) / 100);
  const codingTurns = Math.max(1, turns - researchTurns);

  const inputBucket =
    limits.buckets.find((b) => b.name === "input_tokens") ??
    limits.buckets.find((b) => b.name === "tokens");

  const itpmLimit = inputBucket?.limit ?? spec.tiers[0]!.itpm;
  const itpmRemaining = inputBucket?.remaining ?? itpmLimit;

  const perTurnGrowth = workload.avgUserTurnTokens + workload.avgAssistantTurnTokens;
  // Offloading research turns keeps a compact 180-token summary instead of re-sending full research threads.
  const researchRetentionRatio = 1 - (workload.researchTurnSharePct / 100) * 0.78;
  const optimizedTurnGrowth = Math.max(
    180,
    Math.round(perTurnGrowth * researchRetentionRatio)
  );

  let cumulativeBaselineInputTokens = 0;
  let cumulativeOptimizedInputTokens = 0;
  let firstTurnExceedingItpm: number | null = null;
  const turnProjections: TurnProjection[] = [];

  for (let t = 1; t <= turns; t++) {
    const baselineTurnInput =
      effectiveSystemTokens + (t - 1) * perTurnGrowth + workload.avgUserTurnTokens;

    const rawOptimizedTurnInput =
      effectiveSystemTokens +
      (t - 1) * optimizedTurnGrowth +
      Math.round(workload.avgUserTurnTokens * researchRetentionRatio);

    // Ephemeral prompt caching removes cached system + stable prefix from standard ITPM pressure.
    const cacheablePrefix = Math.round(
      effectiveSystemTokens + (t > 1 ? (t - 1) * optimizedTurnGrowth * 0.6 : 0)
    );
    const optimizedTurnInput = workload.promptCachingEnabled
      ? Math.max(workload.avgUserTurnTokens, rawOptimizedTurnInput - Math.round(cacheablePrefix * 0.8))
      : rawOptimizedTurnInput;

    cumulativeBaselineInputTokens += baselineTurnInput;
    cumulativeOptimizedInputTokens += optimizedTurnInput;

    const exceedsItpm = baselineTurnInput > itpmLimit;
    if (exceedsItpm && firstTurnExceedingItpm === null) {
      firstTurnExceedingItpm = t;
    }

    turnProjections.push({
      turn: t,
      baselineInputTokens: baselineTurnInput,
      optimizedInputTokens: optimizedTurnInput,
      cumulativeBaselineTokens: cumulativeBaselineInputTokens,
      cumulativeOptimizedTokens: cumulativeOptimizedInputTokens,
      exceedsItpm,
    });
  }

  const cumulativeBaselineOutputTokens = turns * workload.avgAssistantTurnTokens;

  // Compute isolated savings for research offload vs prompt caching
  let uncachedOffloadedTotal = 0;
  for (let t = 1; t <= turns; t++) {
    uncachedOffloadedTotal +=
      effectiveSystemTokens +
      (t - 1) * optimizedTurnGrowth +
      Math.round(workload.avgUserTurnTokens * researchRetentionRatio);
  }

  const tokensSavedByResearchOffload = Math.max(
    0,
    cumulativeBaselineInputTokens - uncachedOffloadedTotal
  );

  // Caching discount applies to repeated system prompt + prior history prefix across turns 2..N
  const repeatedPrefixTokens = Math.max(
    0,
    uncachedOffloadedTotal - effectiveSystemTokens - turns * workload.avgUserTurnTokens
  );
  const tokensSavedByCaching = Math.round(repeatedPrefixTokens * 0.8);

  const baselineSessionUsd = Number(
    (
      (cumulativeBaselineInputTokens / 1_000_000) * spec.inputUsdPerMTok +
      (cumulativeBaselineOutputTokens / 1_000_000) * spec.outputUsdPerMTok
    ).toFixed(4)
  );

  const researchOffloadUsdSaved = Number(
    ((tokensSavedByResearchOffload / 1_000_000) * spec.inputUsdPerMTok).toFixed(4)
  );

  const cacheUsdSaved = Number(
    (
      (tokensSavedByCaching / 1_000_000) *
      (spec.inputUsdPerMTok - spec.cacheReadUsdPerMTok)
    ).toFixed(4)
  );

  const optimizedInputBillable = Math.max(
    0,
    uncachedOffloadedTotal - tokensSavedByCaching
  );
  const optimizedSessionUsd = Number(
    (
      (optimizedInputBillable / 1_000_000) * spec.inputUsdPerMTok +
      (tokensSavedByCaching / 1_000_000) * spec.cacheReadUsdPerMTok +
      (cumulativeBaselineOutputTokens / 1_000_000) * spec.outputUsdPerMTok
    ).toFixed(4)
  );

  const haikuOffloadUsdSaved =
    model === "claude-3-5-haiku-20241022"
      ? 0
      : Number(
          (
            ((researchTurns * (effectiveSystemTokens + perTurnGrowth)) / 1_000_000) *
              (spec.inputUsdPerMTok - haikuSpec.inputUsdPerMTok) +
            ((researchTurns * workload.avgAssistantTurnTokens) / 1_000_000) *
              (spec.outputUsdPerMTok - haikuSpec.outputUsdPerMTok)
          ).toFixed(4)
        );

  const avgTurnInput = Math.max(1, Math.round(cumulativeBaselineInputTokens / turns));
  const safeTurnsRemainingInWindow = Math.max(
    0,
    Math.floor(itpmRemaining / avgTurnInput)
  );

  const recommendations: OptimizationRecommendation[] = [];

  if (tokensSavedByResearchOffload > 0) {
    const pct = Math.round(
      (tokensSavedByResearchOffload / Math.max(1, cumulativeBaselineInputTokens)) * 100
    );
    recommendations.push({
      id: "offload-research",
      title: "Separate exploratory research from implementation threads",
      impactSummary: `Reclaims ${tokensSavedByResearchOffload.toLocaleString()} input tokens (${pct}%)`,
      tokensSaved: tokensSavedByResearchOffload,
      usdSavedPerSession: researchOffloadUsdSaved,
      detail: `Moving ${researchTurns} exploratory research turns out of the main thread prevents quadratic history replay on every coding turn.`,
    });
  }

  if (tokensSavedByCaching > 0) {
    recommendations.push({
      id: "prompt-caching",
      title: "Enable ephemeral prompt caching on system and repo context",
      impactSummary: `Bypasses ${tokensSavedByCaching.toLocaleString()} ITPM tokens at 90% discount`,
      tokensSaved: tokensSavedByCaching,
      usdSavedPerSession: cacheUsdSaved,
      detail: `Marking the ${effectiveSystemTokens.toLocaleString()}-token system prompt and stable prefix with cache_control reduces billable input rate to $${spec.cacheReadUsdPerMTok}/MTok.`,
    });
  }

  if (haikuOffloadUsdSaved > 0.001 && researchTurns > 0) {
    recommendations.push({
      id: "route-haiku",
      title: "Route document lookup turns to Claude 3.5 Haiku",
      impactSummary: `Saves $${haikuOffloadUsdSaved.toFixed(3)} per session on ${researchTurns} turns`,
      tokensSaved: researchTurns * workload.avgUserTurnTokens,
      usdSavedPerSession: haikuOffloadUsdSaved,
      detail: `Use Claude 3.5 Haiku ($${haikuSpec.inputUsdPerMTok}/MTok) for broad doc scanning and keep ${spec.label} focused on ${codingTurns} high-leverage synthesis turns.`,
    });
  }

  return {
    effectiveSystemTokens,
    turnsInSession: turns,
    researchTurns,
    codingTurns,
    cumulativeBaselineInputTokens,
    cumulativeBaselineOutputTokens,
    cumulativeOptimizedInputTokens,
    tokensSavedByResearchOffload,
    tokensSavedByCaching,
    baselineSessionUsd,
    optimizedSessionUsd,
    firstTurnExceedingItpm,
    safeTurnsRemainingInWindow,
    turnProjections,
    recommendations,
  };
}

export function buildAutoResetHint(limits: ParsedRateLimits): string {
  if (limits.status === "rate_limited") {
    if (limits.earliestResetInSeconds !== null) {
      return `Window exhausted. Auto-reset scheduled in ${limits.earliestResetInSeconds}s.`;
    }
    return "Window exhausted. Back off with exponential jitter before retrying.";
  }
  if (limits.status === "warning") {
    return "Over 75% of window capacity used. Trim research history or enable prompt caching before the next burst.";
  }
  return "Quota headroom is healthy for the current minute window.";
}
