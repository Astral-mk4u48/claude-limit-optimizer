import { beforeEach, describe, expect, it } from "vitest";
import { POST as checkUsagePost } from "./route";
import { GET as healthzGet } from "@/app/api/healthz/route";
import { POST as exportPost } from "@/app/api/export/route";
import { STARTER_PRESETS } from "@/lib/presets";
import { checkApiRateLimit, resetMemoryRateLimiter } from "@/lib/rate-limit";

function makeJsonRequest(url: string, body: unknown, ip = "127.0.0.1"): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/check-usage, /api/export, /api/healthz", () => {
  beforeEach(() => {
    resetMemoryRateLimiter();
  });

  it("returns 200 on /api/healthz", async () => {
    const res = await healthzGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ok");
    expect(json.storage.ok).toBe(true);
  });

  it("parses valid header audit payload and returns quota + workload optimization", async () => {
    const preset = STARTER_PRESETS[0]!;
    const res = await checkUsagePost(
      makeJsonRequest("http://localhost/api/check-usage", {
        mode: "headers",
        projectName: preset.projectName,
        model: preset.model,
        rawHeaders: preset.buildHeaders(),
        workload: preset.workload,
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.projectName).toBe("docs-indexer-prod");
    expect(json.limits.status).toBe("healthy");
    expect(json.limits.inferredTier).toBe("Tier 1");
    expect(json.workload.turnsInSession).toBe(6);
  });

  it("rejects invalid API key format with 400 INVALID_API_KEY", async () => {
    const res = await checkUsagePost(
      makeJsonRequest("http://localhost/api/check-usage", {
        mode: "live",
        apiKey: "not-a-valid-key",
        projectName: "docs-indexer-prod",
        model: "claude-sonnet-4-20250514",
      })
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe("INVALID_API_KEY");
  });

  it("returns 404 PROJECT_NOT_FOUND when strictProjectLookup misses", async () => {
    const preset = STARTER_PRESETS[0]!;
    const res = await checkUsagePost(
      makeJsonRequest("http://localhost/api/check-usage", {
        mode: "headers",
        projectName: "unknown-workspace-slug",
        strictProjectLookup: true,
        model: preset.model,
        rawHeaders: preset.buildHeaders(),
      })
    );

    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe("PROJECT_NOT_FOUND");
  });

  it("returns 422 NO_RATE_LIMIT_HEADERS when pasted headers lack Anthropic quota fields", async () => {
    const res = await checkUsagePost(
      makeJsonRequest("http://localhost/api/check-usage", {
        mode: "headers",
        projectName: "docs-indexer-prod",
        model: "claude-sonnet-4-20250514",
        rawHeaders: "HTTP/2 200\ncontent-type: application/json",
      })
    );

    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.code).toBe("NO_RATE_LIMIT_HEADERS");
  });

  it("exports CSV and ICS files via /api/export", async () => {
    const preset = STARTER_PRESETS[2]!;
    const checkRes = await checkUsagePost(
      makeJsonRequest("http://localhost/api/check-usage", {
        mode: "headers",
        projectName: preset.projectName,
        model: preset.model,
        rawHeaders: preset.buildHeaders(),
        workload: preset.workload,
      })
    );
    const snapshot = await checkRes.json();

    const csvRes = await exportPost(
      makeJsonRequest("http://localhost/api/export", {
        format: "csv",
        history: [snapshot],
        reminders: preset.reminders,
      })
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("cli-refactor-agent");

    const icsRes = await exportPost(
      makeJsonRequest("http://localhost/api/export", {
        format: "ics",
        history: [snapshot],
        reminders: preset.reminders,
      })
    );
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get("content-type")).toContain("text/calendar");
    const icsText = await icsRes.text();
    expect(icsText).toContain("BEGIN:VCALENDAR");
  });

  it("enforces sliding-window rate limit after burst threshold", async () => {
    const key = "burst-client";
    for (let i = 0; i < 3; i++) {
      const ok = await checkApiRateLimit(key, 3, 60_000);
      expect(ok.allowed).toBe(true);
    }
    const blocked = await checkApiRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });
});
