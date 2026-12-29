import type { ClaudeModelId } from "./models";
import type { ReminderItem, WorkloadInput } from "./schemas";

export interface StarterPreset {
  id: "basic-usage-check" | "advanced-usage-monitoring" | "custom-limit-reset-reminders";
  name: string;
  shortLabel: string;
  description: string;
  projectName: string;
  model: ClaudeModelId;
  workload: WorkloadInput;
  reminders: ReminderItem[];
  buildHeaders: (nowMs?: number) => string;
}

function isoAfter(nowMs: number, seconds: number): string {
  return new Date(nowMs + seconds * 1000).toISOString();
}

export const STARTER_PRESETS: StarterPreset[] = [
  {
    id: "basic-usage-check",
    name: "Basic Usage Check",
    shortLabel: "Basic Check",
    description: "Healthy Tier 1 Sonnet 4 quota snapshot with a 6-turn coding session.",
    projectName: "docs-indexer-prod",
    model: "claude-sonnet-4-20250514",
    workload: {
      systemPromptText: "",
      systemPromptTokens: 2_100,
      avgUserTurnTokens: 420,
      avgAssistantTurnTokens: 860,
      turnsInSession: 6,
      researchTurnSharePct: 20,
      promptCachingEnabled: false,
    },
    reminders: [
      {
        id: "rem-itpm-80",
        label: "Alert at 80% ITPM usage",
        triggerType: "threshold_pct",
        thresholdPct: 80,
        leadSeconds: 0,
        enabled: true,
      },
      {
        id: "rem-window-reset",
        label: "Notify 10s before minute reset",
        triggerType: "window_reset",
        leadSeconds: 10,
        enabled: true,
      },
    ],
    buildHeaders: (nowMs = Date.now()) =>
      [
        "HTTP/2 200",
        "request-id: req_0196c8e2a4b77d21a904f8c1",
        "anthropic-organization-id: org_01HZX74Q9W8A2V1K9B3N5M6P",
        "anthropic-ratelimit-requests-limit: 50",
        "anthropic-ratelimit-requests-remaining: 42",
        `anthropic-ratelimit-requests-reset: ${isoAfter(nowMs, 48)}`,
        "anthropic-ratelimit-input-tokens-limit: 30000",
        "anthropic-ratelimit-input-tokens-remaining: 24800",
        `anthropic-ratelimit-input-tokens-reset: ${isoAfter(nowMs, 48)}`,
        "anthropic-ratelimit-output-tokens-limit: 8000",
        "anthropic-ratelimit-output-tokens-remaining: 7120",
        `anthropic-ratelimit-output-tokens-reset: ${isoAfter(nowMs, 48)}`,
        "anthropic-ratelimit-tokens-limit: 38000",
        "anthropic-ratelimit-tokens-remaining: 31920",
        `anthropic-ratelimit-tokens-reset: ${isoAfter(nowMs, 48)}`,
      ].join("\n"),
  },
  {
    id: "advanced-usage-monitoring",
    name: "Advanced Usage Monitoring",
    shortLabel: "Advanced Monitor",
    description:
      "Tier 2 Opus 4 under heavy 18-turn research pressure where quadratic context growth nears exhaustion.",
    projectName: "research-synthesis-api",
    model: "claude-opus-4-20250514",
    workload: {
      systemPromptText: "",
      systemPromptTokens: 6_400,
      avgUserTurnTokens: 780,
      avgAssistantTurnTokens: 1_550,
      turnsInSession: 18,
      researchTurnSharePct: 65,
      promptCachingEnabled: false,
    },
    reminders: [
      {
        id: "rem-itpm-75",
        label: "Alert at 75% ITPM burn",
        triggerType: "threshold_pct",
        thresholdPct: 75,
        leadSeconds: 0,
        enabled: true,
      },
      {
        id: "rem-rolling-5h",
        label: "5-hour rolling session budget reset",
        triggerType: "rolling_5h_window",
        leadSeconds: 300,
        enabled: true,
      },
    ],
    buildHeaders: (nowMs = Date.now()) =>
      [
        "HTTP/2 200",
        "request-id: req_0196c8f9d1204c88b310e7a2",
        "anthropic-organization-id: org_01HZX74Q9W8A2V1K9B3N5M6P",
        "anthropic-ratelimit-requests-limit: 1000",
        "anthropic-ratelimit-requests-remaining: 784",
        `anthropic-ratelimit-requests-reset: ${isoAfter(nowMs, 34)}`,
        "anthropic-ratelimit-input-tokens-limit: 450000",
        "anthropic-ratelimit-input-tokens-remaining: 54000",
        `anthropic-ratelimit-input-tokens-reset: ${isoAfter(nowMs, 34)}`,
        "anthropic-ratelimit-output-tokens-limit: 90000",
        "anthropic-ratelimit-output-tokens-remaining: 19800",
        `anthropic-ratelimit-output-tokens-reset: ${isoAfter(nowMs, 34)}`,
        "anthropic-ratelimit-tokens-limit: 540000",
        "anthropic-ratelimit-tokens-remaining: 73800",
        `anthropic-ratelimit-tokens-reset: ${isoAfter(nowMs, 34)}`,
      ].join("\n"),
  },
  {
    id: "custom-limit-reset-reminders",
    name: "Custom Limit Reset Reminders",
    shortLabel: "Reset Reminders (429)",
    description:
      "HTTP 429 rate-limited response showing automatic reset countdown, recovery transition, and calendar alarms.",
    projectName: "cli-refactor-agent",
    model: "claude-sonnet-4-20250514",
    workload: {
      systemPromptText: "",
      systemPromptTokens: 4_800,
      avgUserTurnTokens: 640,
      avgAssistantTurnTokens: 1_240,
      turnsInSession: 14,
      researchTurnSharePct: 50,
      promptCachingEnabled: true,
    },
    reminders: [
      {
        id: "rem-reset-ready",
        label: "Resume queue at window reset",
        triggerType: "window_reset",
        leadSeconds: 5,
        enabled: true,
      },
      {
        id: "rem-rolling-5h-agent",
        label: "5-hour rolling session budget reset",
        triggerType: "rolling_5h_window",
        leadSeconds: 600,
        enabled: true,
      },
    ],
    buildHeaders: (nowMs = Date.now()) =>
      [
        "HTTP/2 429",
        "request-id: req_0196c912ff083a55c771d0b9",
        "anthropic-organization-id: org_01HZX74Q9W8A2V1K9B3N5M6P",
        "retry-after: 38",
        "anthropic-ratelimit-requests-limit: 50",
        "anthropic-ratelimit-requests-remaining: 11",
        `anthropic-ratelimit-requests-reset: ${isoAfter(nowMs, 38)}`,
        "anthropic-ratelimit-input-tokens-limit: 30000",
        "anthropic-ratelimit-input-tokens-remaining: 0",
        `anthropic-ratelimit-input-tokens-reset: ${isoAfter(nowMs, 38)}`,
        "anthropic-ratelimit-output-tokens-limit: 8000",
        "anthropic-ratelimit-output-tokens-remaining: 920",
        `anthropic-ratelimit-output-tokens-reset: ${isoAfter(nowMs, 38)}`,
        "anthropic-ratelimit-tokens-limit: 38000",
        "anthropic-ratelimit-tokens-remaining: 920",
        `anthropic-ratelimit-tokens-reset: ${isoAfter(nowMs, 38)}`,
      ].join("\n"),
  },
];

export function getPresetById(id: StarterPreset["id"]): StarterPreset {
  return STARTER_PRESETS.find((preset) => preset.id === id) ?? STARTER_PRESETS[0]!;
}
