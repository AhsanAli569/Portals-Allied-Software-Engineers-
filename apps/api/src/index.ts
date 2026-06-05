import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { prisma } from "./db/prisma.js";
import { attachRealtime } from "./realtime/io.js";
import { disconnectRedis } from "./realtime/redis.js";
import { EmailService } from "./services/EmailService.js";
import { initSentry, captureException } from "./config/sentry.js";
import { initMetrics } from "./config/metrics.js";

// Phase 7: initialise Sentry + Prometheus before the app handles any traffic.
// `initSentry` is a no-op if SENTRY_DSN is unset.
await initSentry();
await initMetrics();

const app = createApp();

const server = app.listen(env.API_PORT, async () => {
  logger.info({ port: env.API_PORT, env: env.NODE_ENV }, "api_listening");
  // Socket.IO mounts on the same HTTP server so the same port serves both
  // REST and the WebSocket upgrade (/socket.io).
  try {
    await attachRealtime(server);
  } catch (err) {
    logger.error({ err }, "realtime_attach_failed");
  }
});

// Lightweight in-process email outbox worker. In production this should be a
// separate process behind a job runner — but for now a 30s tick is enough.
const outboxInterval = setInterval(() => {
  void EmailService.processOutbox().catch((err) => logger.warn({ err }, "outbox_tick_failed"));
}, 30_000);
outboxInterval.unref();

// Top-level safety nets: log + report, but DO NOT crash on every error in
// production — the alternative is the entire pod cycling on a single bad
// request. SIGTERM is the proper restart signal.
process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "unhandled_rejection");
  captureException(reason);
});
process.on("uncaughtException", (err) => {
  logger.error({ err }, "uncaught_exception");
  captureException(err);
  // Uncaught exceptions are fatal — let the orchestrator restart us cleanly.
  shutdown("uncaughtException").catch(() => process.exit(1));
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutdown_start");

  // Stop accepting new requests immediately.
  server.close(async () => {
    try {
      clearInterval(outboxInterval);
      await Promise.allSettled([prisma.$disconnect(), disconnectRedis()]);
    } finally {
      logger.info("shutdown_complete");
      process.exit(0);
    }
  });

  // Hard exit if anything keeps us hanging — LB will already have stopped
  // routing because /readyz is failing.
  setTimeout(() => {
    logger.error("shutdown_timeout_force_exit");
    process.exit(1);
  }, 15_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
