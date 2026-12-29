export type ClaudeModelId =
  | "claude-sonnet-4-20250514"
  | "claude-opus-4-20250514"
  | "claude-3-7-sonnet-20250219"
  | "claude-3-5-haiku-20241022";

export interface TierLimitSpec {
  tier: "Tier 1" | "Tier 2" | "Tier 3" | "Tier 4";
  rpm: number;
  itpm: number;
  otpm: number;
}

export interface ClaudeModelSpec {
  id: ClaudeModelId;
  label: string;
  contextWindow: number;
  inputUsdPerMTok: number;
  outputUsdPerMTok: number;
  cacheReadUsdPerMTok: number;
  cacheWriteUsdPerMTok: number;
  tiers: TierLimitSpec[];
}

export const CLAUDE_MODELS: Record<ClaudeModelId, ClaudeModelSpec> = {
  "claude-sonnet-4-20250514": {
    id: "claude-sonnet-4-20250514",
    label: "Claude Sonnet 4",
    contextWindow: 200_000,
    inputUsdPerMTok: 3.0,
    outputUsdPerMTok: 15.0,
    cacheReadUsdPerMTok: 0.3,
    cacheWriteUsdPerMTok: 3.75,
    tiers: [
      { tier: "Tier 1", rpm: 50, itpm: 30_000, otpm: 8_000 },
      { tier: "Tier 2", rpm: 1_000, itpm: 450_000, otpm: 90_000 },
      { tier: "Tier 3", rpm: 2_000, itpm: 800_000, otpm: 160_000 },
      { tier: "Tier 4", rpm: 4_000, itpm: 2_000_000, otpm: 400_000 },
    ],
  },
  "claude-opus-4-20250514": {
    id: "claude-opus-4-20250514",
    label: "Claude Opus 4",
    contextWindow: 200_000,
    inputUsdPerMTok: 15.0,
    outputUsdPerMTok: 75.0,
    cacheReadUsdPerMTok: 1.5,
    cacheWriteUsdPerMTok: 18.75,
    tiers: [
      { tier: "Tier 1", rpm: 50, itpm: 30_000, otpm: 8_000 },
      { tier: "Tier 2", rpm: 1_000, itpm: 450_000, otpm: 90_000 },
      { tier: "Tier 3", rpm: 2_000, itpm: 800_000, otpm: 160_000 },
      { tier: "Tier 4", rpm: 4_000, itpm: 2_000_000, otpm: 400_000 },
    ],
  },
  "claude-3-7-sonnet-20250219": {
    id: "claude-3-7-sonnet-20250219",
    label: "Claude 3.7 Sonnet",
    contextWindow: 200_000,
    inputUsdPerMTok: 3.0,
    outputUsdPerMTok: 15.0,
    cacheReadUsdPerMTok: 0.3,
    cacheWriteUsdPerMTok: 3.75,
    tiers: [
      { tier: "Tier 1", rpm: 50, itpm: 20_000, otpm: 8_000 },
      { tier: "Tier 2", rpm: 1_000, itpm: 40_000, otpm: 16_000 },
      { tier: "Tier 3", rpm: 2_000, itpm: 80_000, otpm: 32_000 },
      { tier: "Tier 4", rpm: 4_000, itpm: 200_000, otpm: 80_000 },
    ],
  },
  "claude-3-5-haiku-20241022": {
    id: "claude-3-5-haiku-20241022",
    label: "Claude 3.5 Haiku",
    contextWindow: 200_000,
    inputUsdPerMTok: 0.8,
    outputUsdPerMTok: 4.0,
    cacheReadUsdPerMTok: 0.08,
    cacheWriteUsdPerMTok: 1.0,
    tiers: [
      { tier: "Tier 1", rpm: 50, itpm: 50_000, otpm: 10_000 },
      { tier: "Tier 2", rpm: 1_000, itpm: 100_000, otpm: 20_000 },
      { tier: "Tier 3", rpm: 2_000, itpm: 200_000, otpm: 40_000 },
      { tier: "Tier 4", rpm: 4_000, itpm: 400_000, otpm: 80_000 },
    ],
  },
};

export const MODEL_LIST: ClaudeModelSpec[] = Object.values(CLAUDE_MODELS);

export interface WorkspaceProject {
  slug: string;
  label: string;
  environment: "production" | "staging" | "development";
  defaultModel: ClaudeModelId;
}

export const REGISTERED_PROJECTS: WorkspaceProject[] = [
  {
    slug: "docs-indexer-prod",
    label: "Docs Indexer (Prod)",
    environment: "production",
    defaultModel: "claude-sonnet-4-20250514",
  },
  {
    slug: "research-synthesis-api",
    label: "Research Synthesis API",
    environment: "production",
    defaultModel: "claude-opus-4-20250514",
  },
  {
    slug: "cli-refactor-agent",
    label: "CLI Refactor Agent",
    environment: "development",
    defaultModel: "claude-sonnet-4-20250514",
  },
  {
    slug: "pr-review-pipeline",
    label: "PR Review Pipeline",
    environment: "staging",
    defaultModel: "claude-3-7-sonnet-20250219",
  },
  {
    slug: "support-triage-worker",
    label: "Support Triage Worker",
    environment: "production",
    defaultModel: "claude-3-5-haiku-20241022",
  },
];

export function isRegisteredProject(slug: string): boolean {
  return REGISTERED_PROJECTS.some((project) => project.slug === slug);
}
