import type { UsageCheckResult } from "./analyzer";
import type { ReminderItem } from "./schemas";

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildUsageCsv(
  history: UsageCheckResult[],
  reminders: ReminderItem[]
): string {
  const columns = [
    "checked_at_utc",
    "project_name",
    "model",
    "mode",
    "status",
    "http_status",
    "inferred_tier",
    "requests_remaining",
    "requests_limit",
    "requests_used_pct",
    "input_tokens_remaining",
    "input_tokens_limit",
    "input_tokens_used_pct",
    "output_tokens_remaining",
    "output_tokens_limit",
    "output_tokens_used_pct",
    "earliest_reset_at_utc",
    "retry_after_seconds",
    "session_turns",
    "cumulative_baseline_input_tokens",
    "tokens_saved_research_offload",
    "tokens_saved_prompt_caching",
    "baseline_session_usd",
    "optimized_session_usd",
    "active_reminders_count",
  ];

  const activeRemindersCount = reminders.filter((r) => r.enabled).length;
  const rows: string[] = [columns.join(",")];

  for (const item of history) {
    const req = item.limits.buckets.find((b) => b.name === "requests");
    const inp =
      item.limits.buckets.find((b) => b.name === "input_tokens") ??
      item.limits.buckets.find((b) => b.name === "tokens");
    const out = item.limits.buckets.find((b) => b.name === "output_tokens");

    const values = [
      item.checkedAt,
      item.projectName,
      item.model,
      item.mode,
      item.limits.status,
      item.limits.httpStatus,
      item.limits.inferredTier,
      req?.remaining ?? "",
      req?.limit ?? "",
      req?.usedPct ?? "",
      inp?.remaining ?? "",
      inp?.limit ?? "",
      inp?.usedPct ?? "",
      out?.remaining ?? "",
      out?.limit ?? "",
      out?.usedPct ?? "",
      item.limits.earliestResetAt ?? "",
      item.limits.retryAfterSeconds ?? "",
      item.workload.turnsInSession,
      item.workload.cumulativeBaselineInputTokens,
      item.workload.tokensSavedByResearchOffload,
      item.workload.tokensSavedByCaching,
      item.workload.baselineSessionUsd,
      item.workload.optimizedSessionUsd,
      activeRemindersCount,
    ];

    rows.push(values.map(escapeCsvCell).join(","));
  }

  return rows.join("\r\n") + "\r\n";
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildReminderIcs(
  result: UsageCheckResult,
  reminders: ReminderItem[]
): string {
  const now = new Date();
  const baseResetMs = result.limits.earliestResetAt
    ? Date.parse(result.limits.earliestResetAt)
    : now.getTime() + 60_000;

  const activeReminders = reminders.filter((r) => r.enabled);
  const events: string[] = [];

  for (const reminder of activeReminders) {
    let targetMs = baseResetMs;
    if (reminder.triggerType === "rolling_5h_window") {
      targetMs = now.getTime() + 5 * 60 * 60 * 1000;
    } else if (reminder.leadSeconds > 0) {
      targetMs = Math.max(now.getTime() + 15_000, baseResetMs - reminder.leadSeconds * 1000);
    }

    const start = new Date(targetMs);
    const end = new Date(targetMs + 5 * 60 * 1000);
    const uid = `${reminder.id}-${result.projectName}@claude-limit-optimizer`;
    const summary = `[Claude Limit] ${reminder.label} (${result.projectName})`;
    const description = `Project: ${result.projectName} | Model: ${result.model} | Status: ${result.limits.status} | Reset: ${result.limits.earliestResetAt ?? "pending"}`;

    events.push(
      [
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${formatIcsUtc(now)}`,
        `DTSTART:${formatIcsUtc(start)}`,
        `DTEND:${formatIcsUtc(end)}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${summary}`,
        "TRIGGER:-PT0M",
        "END:VALARM",
        "END:VEVENT",
      ].join("\r\n")
    );
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Claude Limit Optimizer//Quota Reminder//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function buildWatchCommand(model: string, projectName: string): string {
  return [
    `# Poll Anthropic rate-limit headers for ${projectName} (1-token probe)`,
    `curl -sS -i https://api.anthropic.com/v1/messages \\`,
    `  -H "x-api-key: $ANTHROPIC_API_KEY" \\`,
    `  -H "anthropic-version: 2023-06-01" \\`,
    `  -H "content-type: application/json" \\`,
    `  -d '{"model":"${model}","max_tokens":1,"messages":[{"role":"user","content":"."}]}' \\`,
    `  | grep -iE "^(HTTP/|anthropic-ratelimit-|retry-after:|request-id:)"`,
  ].join("\n");
}

export function buildMarkdownReport(result: UsageCheckResult): string {
  const bucketLines = result.limits.buckets.map(
    (b) =>
      `- ${b.label}: ${b.remaining.toLocaleString()} / ${b.limit.toLocaleString()} remaining (${b.usedPct}% used)`
  );

  const recLines = result.workload.recommendations.map(
    (r) => `- ${r.title}: ${r.impactSummary} ($${r.usdSavedPerSession.toFixed(3)} saved/session)`
  );

  return [
    `# Claude Limit Audit: ${result.projectName}`,
    ``,
    `- Checked at: ${result.checkedAt}`,
    `- Model: ${result.modelLabel} (${result.model})`,
    `- Status: ${result.limits.status} (HTTP ${result.limits.httpStatus}, ${result.limits.inferredTier})`,
    `- Next reset: ${result.limits.earliestResetAt ?? "Not reported"}`,
    ``,
    `## Rate-Limit Headroom`,
    ...(bucketLines.length > 0 ? bucketLines : ["- No rate-limit buckets returned."]),
    ``,
    `## Multi-Turn Context Burn (${result.workload.turnsInSession} turns)`,
    `- Cumulative baseline input: ${result.workload.cumulativeBaselineInputTokens.toLocaleString()} tokens ($${result.workload.baselineSessionUsd.toFixed(4)})`,
    `- Optimized session cost: $${result.workload.optimizedSessionUsd.toFixed(4)}`,
    `- Research offload savings: ${result.workload.tokensSavedByResearchOffload.toLocaleString()} tokens`,
    `- Prompt caching ITPM relief: ${result.workload.tokensSavedByCaching.toLocaleString()} tokens`,
    ``,
    `## Recommended Actions`,
    ...(recLines.length > 0 ? recLines : ["- Current workload fits cleanly within window capacity."]),
  ].join("\n");
}
