import { z } from "zod";
import type { ClaudeModelId } from "./models";

export const ANTHROPIC_KEY_REGEX = /^sk-ant-(api03|admin01|oat01)-[A-Za-z0-9_-]{20,}$/;
export const PROJECT_SLUG_REGEX = /^[a-z0-9][a-z0-9-_]{1,62}$/;

export const modelIdSchema = z.enum([
  "claude-sonnet-4-20250514",
  "claude-opus-4-20250514",
  "claude-3-7-sonnet-20250219",
  "claude-3-5-haiku-20241022",
]) satisfies z.ZodType<ClaudeModelId>;

export const workloadInputSchema = z.object({
  systemPromptText: z.string().max(120_000).optional().default(""),
  systemPromptTokens: z.number().int().min(0).max(200_000).default(2_400),
  avgUserTurnTokens: z.number().int().min(10).max(50_000).default(480),
  avgAssistantTurnTokens: z.number().int().min(10).max(50_000).default(920),
  turnsInSession: z.number().int().min(1).max(60).default(8),
  researchTurnSharePct: z.number().min(0).max(100).default(35),
  promptCachingEnabled: z.boolean().default(false),
});

export type WorkloadInput = z.infer<typeof workloadInputSchema>;

export const checkUsageRequestSchema = z
  .object({
    mode: z.enum(["headers", "live"]).default("headers"),
    apiKey: z.string().trim().optional().default(""),
    projectName: z
      .string()
      .trim()
      .min(2, "Project name must be at least 2 characters.")
      .max(63, "Project name must be 63 characters or fewer.")
      .regex(
        PROJECT_SLUG_REGEX,
        "Project name must use lowercase letters, numbers, hyphens, or underscores."
      ),
    strictProjectLookup: z.boolean().optional().default(false),
    model: modelIdSchema.default("claude-sonnet-4-20250514"),
    rawHeaders: z.string().max(32_000).optional().default(""),
    workload: workloadInputSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "live") {
      if (!data.apiKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["apiKey"],
          message: "Anthropic API key is required in Live API Probe mode.",
        });
      } else if (!ANTHROPIC_KEY_REGEX.test(data.apiKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["apiKey"],
          message:
            "Invalid Anthropic API key format. Expected prefix sk-ant-api03-, sk-ant-admin01-, or sk-ant-oat01-.",
        });
      }
    } else {
      if (data.apiKey && !ANTHROPIC_KEY_REGEX.test(data.apiKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["apiKey"],
          message:
            "Invalid Anthropic API key format. Clear the field or enter a key starting with sk-ant-api03-.",
        });
      }
      if (!data.rawHeaders.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rawHeaders"],
          message: "Paste Anthropic HTTP response headers or load a starter preset.",
        });
      }
    }
  });

export type CheckUsageRequest = z.infer<typeof checkUsageRequestSchema>;

export const reminderItemSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().trim().min(2).max(80),
  triggerType: z.enum(["window_reset", "threshold_pct", "rolling_5h_window"]),
  thresholdPct: z.number().int().min(10).max(100).optional(),
  leadSeconds: z.number().int().min(0).max(18_000).default(10),
  enabled: z.boolean().default(true),
});

export type ReminderItem = z.infer<typeof reminderItemSchema>;
