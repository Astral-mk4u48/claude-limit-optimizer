import pino from "pino";

const VALID_LEVELS = new Set(["trace", "debug", "info", "warn", "error", "fatal", "silent"]);
const envLevel = (process.env.LOG_LEVEL ?? "info").toLowerCase();
const level = VALID_LEVELS.has(envLevel) ? envLevel : "info";

export const logger = pino({
  level,
  base: {
    service: "claude-limit-optimizer",
  },
  redact: {
    paths: [
      "apiKey",
      "*.apiKey",
      "headers.x-api-key",
      "headers.authorization",
      "req.headers.authorization",
    ],
    censor: "[REDACTED]",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
