import { logger } from "./logger";

let registered = false;
let shuttingDown = false;

export function isShuttingDown(): boolean {
  return shuttingDown;
}

export function ensureShutdownHooks(): void {
  if (registered || typeof process === "undefined" || typeof process.on !== "function") {
    return;
  }
  registered = true;

  const handleSignal = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Received shutdown signal, draining in-flight requests");
  };

  process.on("SIGTERM", handleSignal);
  process.on("SIGINT", handleSignal);
}
