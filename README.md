# Claude Limit Optimizer

Inspect live Anthropic API rate-limit headers, quantify quadratic multi-turn research token burn, schedule limit reset reminders, and export CSV usage diagnostics.

## Architecture & Features

Hitting Anthropic rate limits during coding sessions usually happens when exploratory research turns accumulate in the same conversation thread. Because every follow-up request resends the full prior transcript, input token consumption grows quadratically and saturates Tier 1 or Tier 2 ITPM windows far earlier than expected.

I built Claude Limit Optimizer as a Next.js App Router workbench with two inspection modes:

- **Live API Probe**: Sends a minimal 1-token authenticated request to `https://api.anthropic.com/v1/messages` without storing or logging the API key, then parses the returned `anthropic-ratelimit-*` and `retry-after` headers.
- **Header Audit**: Parses raw HTTP response headers pasted from `curl -i` or gateway logs alongside a configurable session workload profile (system prompt text, turn count, research turn ratio, and `cache_control` caching) to compute turn-by-turn input growth and exact token/cost deltas.
- **Reset Reminders & Exporters**: Tracks live reset countdowns with automatic window-reset transitions, desktop Notification API alerts, RFC 5545 `.ics` calendar exports, RFC 4180 `.csv` history exports, JSON snapshots, and Markdown reports.
- **Production Guardrails**: Every API route enforces strict Zod boundary validation, Pino structured JSON logging with automatic `x-api-key` redaction, sliding-window rate limiting backed by Upstash Redis (with an in-memory fallback), graceful `SIGTERM`/`SIGINT` shutdown hooks, and a `/api/healthz` readiness probe.

```mermaid
flowchart LR
  Browser["Workbench UI (React 19)"] -->|"POST /api/check-usage"| RL["Rate Limiter (Upstash Redis / Memory)"]
  RL --> Zod["Zod Schema & Project Validation"]
  Zod -->|"Live API Probe"| Anthropic["api.anthropic.com/v1/messages"]
  Zod -->|"Header Audit"| Parser["Anthropic Header Parser"]
  Anthropic --> Parser
  Parser --> Engine["Multi-Turn Context Burn Engine"]
  Engine -->|"JSON Telemetry"| Browser
  Browser -->|"POST /api/export"| Exporter["CSV / ICS / Markdown Exporters"]
  Browser -->|"GET /api/healthz"| Health["Readiness Probe"]
```

## Trade-offs & Known Limitations

- **Client-side token approximation**: When estimating tokens from pasted system prompts, I used a lightweight calibrated regex heuristic rather than bundling a multi-megabyte BPE vocabulary into the browser bundle. For billing-exact counts on arbitrary prompts, pair this tool with Anthropic's `/v1/messages/count_tokens` endpoint.
- **Ephemeral session history**: Usage check history and reminder states live in browser state and download cleanly to CSV or JSON, avoiding mandatory database setup for individual developers. If I later add multi-user organization dashboards, I would persist check snapshots in Postgres and schedule webhook reminders via a durable queue.
- **Stateless rate-limit fallback**: Without `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, the local rate limiter falls back to a bounded per-instance `Map`, which resets across serverless cold starts. Configure Upstash Redis in production for globally consistent throttling across regions.

## Local Setup

```bash
git clone https://github.com/Astral-mk4u48/claude-limit-optimizer.git
cd claude-limit-optimizer
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. Run checks locally with:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Deployment

- **Production App**: https://claude-limit-optimizer.vercel.app
- **Health Endpoint**: https://claude-limit-optimizer.vercel.app/api/healthz
- **Usage Check API**: `POST https://claude-limit-optimizer.vercel.app/api/check-usage`
- **Export API**: `POST https://claude-limit-optimizer.vercel.app/api/export`

## License

MIT
