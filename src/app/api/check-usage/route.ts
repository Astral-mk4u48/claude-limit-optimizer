import { NextResponse } from "next/server";
import crypto from "crypto";
import { checkUsageRequestSchema, workloadInputSchema } from "@/lib/schemas";
import {
  buildAutoResetHint,
  computeWorkloadOptimization,
  parseAnthropicHeaders,
  type UsageCheckResult,
} from "@/lib/analyzer";
import { CLAUDE_MODELS, isRegisteredProject, REGISTERED_PROJECTS } from "@/lib/models";
import { checkApiRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { ensureShutdownHooks } from "@/lib/shutdown";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip") ?? "local";
}

export async function POST(request: Request) {
  ensureShutdownHooks();

  const requestId = crypto.randomUUID();
  const clientIp = extractClientIp(request);

  const rl = await checkApiRateLimit(`check-usage:${clientIp}`);
  const rateHeaders = {
    "X-Request-Id": requestId,
    "X-RateLimit-Limit": String(rl.limit),
    "X-RateLimit-Remaining": String(rl.remaining),
    "X-RateLimit-Reset": rl.resetAtIso,
  };

  if (!rl.allowed) {
    logger.warn({ requestId, clientIp }, "Local API rate limit exceeded");
    return NextResponse.json(
      {
        code: "RATE_LIMIT_EXCEEDED",
        error: `Too many requests from this client. Wait ${rl.retryAfterSeconds}s and retry.`,
        retryAfterSeconds: rl.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...rateHeaders,
          "Retry-After": String(rl.retryAfterSeconds),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        code: "INVALID_JSON",
        error: "Request body must be valid JSON.",
      },
      { status: 400, headers: rateHeaders }
    );
  }

  const parsed = checkUsageRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const isApiKeyIssue = parsed.error.issues.some((i) => i.path[0] === "apiKey");
    logger.info(
      { requestId, issueCount: parsed.error.issues.length, isApiKeyIssue },
      "Validation failed for /api/check-usage"
    );

    return NextResponse.json(
      {
        code: isApiKeyIssue ? "INVALID_API_KEY" : "VALIDATION_ERROR",
        error: firstIssue?.message ?? "Invalid request parameters.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: rateHeaders }
    );
  }

  const input = parsed.data;
  const workloadInput = workloadInputSchema.parse(input.workload ?? {});

  if (input.strictProjectLookup && !isRegisteredProject(input.projectName)) {
    logger.info({ requestId, projectName: input.projectName }, "Project lookup missed");
    return NextResponse.json(
      {
        code: "PROJECT_NOT_FOUND",
        error: `Project "${input.projectName}" was not found in the registered workspace catalog.`,
        availableProjects: REGISTERED_PROJECTS.map((p) => p.slug),
      },
      { status: 404, headers: rateHeaders }
    );
  }

  const modelSpec = CLAUDE_MODELS[input.model];

  if (input.mode === "live") {
    try {
      const upstream = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": input.apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: input.model,
          max_tokens: 1,
          messages: [{ role: "user", content: "." }],
        }),
        signal: AbortSignal.timeout(12_000),
      });

      const headerMap: Record<string, string> = {};
      upstream.headers.forEach((value, key) => {
        headerMap[key.toLowerCase()] = value;
      });

      if (upstream.status === 401 || upstream.status === 403) {
        let upstreamMsg = "Anthropic rejected the provided API key.";
        try {
          const errJson = (await upstream.json()) as { error?: { message?: string } };
          if (errJson.error?.message) {
            upstreamMsg = errJson.error.message;
          }
        } catch {
          // Ignore malformed error body from upstream
        }

        logger.warn({ requestId, upstreamStatus: upstream.status }, "Anthropic auth failed");
        return NextResponse.json(
          {
            code: "INVALID_API_KEY",
            error: `Authentication failed (${upstream.status}): ${upstreamMsg}`,
          },
          { status: 401, headers: rateHeaders }
        );
      }

      if (upstream.status === 404) {
        return NextResponse.json(
          {
            code: "PROJECT_NOT_FOUND",
            error: `Anthropic returned 404 for model "${input.model}" under project "${input.projectName}". Verify model access for this workspace.`,
          },
          { status: 404, headers: rateHeaders }
        );
      }

      const limits = parseAnthropicHeaders(headerMap, input.model, Date.now(), upstream.status);
      const workload = computeWorkloadOptimization(input.model, limits, workloadInput);

      const result: UsageCheckResult = {
        checkedAt: new Date().toISOString(),
        mode: "live",
        projectName: input.projectName,
        model: input.model,
        modelLabel: modelSpec.label,
        limits,
        workload,
        autoResetHint: buildAutoResetHint(limits),
      };

      logger.info(
        {
          requestId,
          mode: "live",
          projectName: input.projectName,
          model: input.model,
          upstreamStatus: upstream.status,
          status: limits.status,
        },
        "Completed live Anthropic usage check"
      );

      return NextResponse.json(result, {
        status: 200,
        headers: {
          ...rateHeaders,
          "X-Upstream-Status": String(upstream.status),
        },
      });
    } catch (err) {
      logger.error({ requestId, err }, "Upstream Anthropic request failed");
      return NextResponse.json(
        {
          code: "UPSTREAM_UNREACHABLE",
          error:
            "Could not reach api.anthropic.com within 12 seconds. Check network access or switch to Header Audit mode.",
        },
        { status: 502, headers: rateHeaders }
      );
    }
  }

  const limits = parseAnthropicHeaders(input.rawHeaders, input.model, Date.now());
  if (limits.buckets.length === 0 && limits.retryAfterSeconds === null) {
    return NextResponse.json(
      {
        code: "NO_RATE_LIMIT_HEADERS",
        error:
          "No Anthropic rate-limit headers found. Include lines like anthropic-ratelimit-requests-limit and anthropic-ratelimit-input-tokens-remaining.",
      },
      { status: 422, headers: rateHeaders }
    );
  }

  const workload = computeWorkloadOptimization(input.model, limits, workloadInput);
  const result: UsageCheckResult = {
    checkedAt: new Date().toISOString(),
    mode: "headers",
    projectName: input.projectName,
    model: input.model,
    modelLabel: modelSpec.label,
    limits,
    workload,
    autoResetHint: buildAutoResetHint(limits),
  };

  logger.info(
    {
      requestId,
      mode: "headers",
      projectName: input.projectName,
      model: input.model,
      status: limits.status,
      buckets: limits.buckets.length,
    },
    "Completed header audit usage check"
  );

  return NextResponse.json(result, { status: 200, headers: rateHeaders });
}
