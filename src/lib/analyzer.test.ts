import { describe, expect, it } from "vitest";
import {
  computeWorkloadOptimization,
  estimateClaudeTokens,
  parseAnthropicHeaders,
} from "./analyzer";
import { buildReminderIcs, buildUsageCsv } from "./exporters";
import { STARTER_PRESETS } from "./presets";

describe("parseAnthropicHeaders", () => {
  it("parses healthy Tier 1 rate-limit headers and infers tier", () => {
    const nowMs = Date.parse("2026-12-29T12:00:00.000Z");
    const raw = STARTER_PRESETS[0]!.buildHeaders(nowMs);
    const parsed = parseAnthropicHeaders(raw, "claude-sonnet-4-20250514", nowMs);

    expect(parsed.httpStatus).toBe(200);
    expect(parsed.status).toBe("healthy");
    expect(parsed.inferredTier).toBe("Tier 1");
    expect(parsed.buckets.length).toBe(4);

    const inputBucket = parsed.buckets.find((b) => b.name === "input_tokens");
    expect(inputBucket?.limit).toBe(30_000);
    expect(inputBucket?.remaining).toBe(24_800);
    expect(inputBucket?.used).toBe(5_200);
    expect(parsed.earliestResetInSeconds).toBe(48);
  });

  it("detects HTTP 429 rate-limited response and retry-after countdown", () => {
    const nowMs = Date.parse("2026-12-29T12:00:00.000Z");
    const raw = STARTER_PRESETS[2]!.buildHeaders(nowMs);
    const parsed = parseAnthropicHeaders(raw, "claude-sonnet-4-20250514", nowMs);

    expect(parsed.httpStatus).toBe(429);
    expect(parsed.status).toBe("rate_limited");
    expect(parsed.retryAfterSeconds).toBe(38);
    expect(parsed.earliestResetInSeconds).toBe(38);
  });
});

describe("estimateClaudeTokens & computeWorkloadOptimization", () => {
  it("estimates non-zero tokens for system prompt snippets", () => {
    const tokens = estimateClaudeTokens(
      "You are an engineering assistant. Keep diffs minimal and avoid unverified imports."
    );
    expect(tokens).toBeGreaterThan(10);
    expect(tokens).toBeLessThan(40);
  });

  it("quantifies quadratic context growth and research offload savings", () => {
    const nowMs = Date.parse("2026-12-29T12:00:00.000Z");
    const preset = STARTER_PRESETS[1]!;
    const limits = parseAnthropicHeaders(preset.buildHeaders(nowMs), preset.model, nowMs);
    const analysis = computeWorkloadOptimization(preset.model, limits, preset.workload);

    expect(analysis.turnsInSession).toBe(18);
    expect(analysis.tokensSavedByResearchOffload).toBeGreaterThan(50_000);
    expect(analysis.tokensSavedByCaching).toBeGreaterThan(20_000);
    expect(analysis.optimizedSessionUsd).toBeLessThan(analysis.baselineSessionUsd);
    expect(analysis.recommendations.length).toBeGreaterThanOrEqual(2);
  });
});

describe("exporters", () => {
  it("generates RFC 4180 CSV and valid VCALENDAR .ics reminders", () => {
    const nowMs = Date.parse("2026-12-29T12:00:00.000Z");
    const preset = STARTER_PRESETS[2]!;
    const limits = parseAnthropicHeaders(preset.buildHeaders(nowMs), preset.model, nowMs);
    const workload = computeWorkloadOptimization(preset.model, limits, preset.workload);

    const snapshot = {
      checkedAt: new Date(nowMs).toISOString(),
      mode: "headers" as const,
      projectName: preset.projectName,
      model: preset.model,
      modelLabel: "Claude Sonnet 4",
      limits,
      workload,
      autoResetHint: "Window exhausted.",
    };

    const csv = buildUsageCsv([snapshot], preset.reminders);
    const lines = csv.trim().split("\r\n");
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain("project_name");
    expect(lines[1]).toContain("cli-refactor-agent");

    const ics = buildReminderIcs(snapshot, preset.reminders);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("cli-refactor-agent");
  });
});
