import { env } from "./env.js";
import { logger } from "./logger.js";

/**
 * Sentry is loaded lazily and only when SENTRY_DSN is configured, so the API
 * boots cleanly in dev / CI without the dependency. The wrapper exposes a
 * stable surface (`captureException` / handlers) regardless of whether the
 * real client is active.
 */
type SentryModule = typeof import("@sentry/node");

let sentry: SentryModule | null = null;
let initialized = false;

export async function initSentry() {
  if (initialized) return;
  initialized = true;
  if (!env.SENTRY_DSN) {
    logger.info("sentry_disabled");
    return;
  }
  try {
    sentry = await import("@sentry/node");
    sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.NODE_ENV,
      tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
      // Strip cookies + auth headers from breadcrumbs by default.
      beforeSend(event) {
        if (event.request?.headers) {
          delete (event.request.headers as any).authorization;
          delete (event.request.headers as any).cookie;
        }
        return event;
      },
    });
    logger.info({ env: env.NODE_ENV }, "sentry_enabled");
  } catch (err) {
    logger.warn({ err }, "sentry_init_failed");
    sentry = null;
  }
}

export function captureException(err: unknown, ctx?: Record<string, unknown>) {
  if (!sentry) return;
  sentry.captureException(err, ctx ? { extra: ctx } : undefined);
}

export function getSentry(): SentryModule | null {
  return sentry;
}
