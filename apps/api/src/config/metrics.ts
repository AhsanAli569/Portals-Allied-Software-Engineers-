import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "./env.js";
import { logger } from "./logger.js";

/**
 * Prometheus metrics (Phase 7).
 *
 * `prom-client` is loaded dynamically so the API still runs if the package is
 * unavailable (e.g. minimal CI). Exposes:
 *
 *   process_*                — default Node metrics (event loop lag, GC, RSS)
 *   http_requests_total      — counter (method, route, status_class)
 *   http_request_duration_ms — histogram (method, route)
 *   business counters        — auth.login_success / .fail, notifications.sent, etc.
 *
 * Routes are reported using `req.route?.path` to keep cardinality bounded and
 * avoid blowing up Prometheus with /tasks/<uuid> variants.
 */

type PromModule = typeof import("prom-client");

let prom: PromModule | null = null;
let httpRequests: any = null;
let httpDuration: any = null;

const businessCounters = new Map<string, any>();

export async function initMetrics() {
  if (!env.METRICS_ENABLED) {
    logger.info("metrics_disabled");
    return;
  }
  try {
    prom = await import("prom-client");
    prom.collectDefaultMetrics({ prefix: "portals_" });

    httpRequests = new prom.Counter({
      name: "portals_http_requests_total",
      help: "HTTP requests processed by the API",
      labelNames: ["method", "route", "status_class"],
    });

    httpDuration = new prom.Histogram({
      name: "portals_http_request_duration_ms",
      help: "HTTP request duration in milliseconds",
      labelNames: ["method", "route"],
      buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
    });

    logger.info("metrics_enabled");
  } catch (err) {
    logger.warn({ err }, "metrics_init_failed");
    prom = null;
  }
}

/** Express middleware that records every request once `res` finishes. */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!prom) return next();
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const route = (req as any).route?.path ?? req.baseUrl ?? "unmatched";
    const labels = {
      method: req.method,
      route: typeof route === "string" ? route : "unmatched",
      status_class: `${Math.floor(res.statusCode / 100)}xx`,
    };
    httpRequests?.inc(labels);
    const durNs = Number(process.hrtime.bigint() - start);
    httpDuration?.observe({ method: labels.method, route: labels.route }, durNs / 1_000_000);
  });
  next();
}

/** Constant-time string comparison to avoid leaking the token via timing. */
function timingSafeStrEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** GET /metrics — Bearer-token gated if `METRICS_AUTH_TOKEN` is set. */
export async function metricsHandler(req: Request, res: Response) {
  if (!prom) {
    res.status(503).type("text/plain").send("metrics_disabled");
    return;
  }
  if (env.METRICS_AUTH_TOKEN) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!timingSafeStrEqual(token, env.METRICS_AUTH_TOKEN)) {
      res.status(401).type("text/plain").send("unauthorized");
      return;
    }
  }
  res.set("Content-Type", prom.register.contentType);
  res.send(await prom.register.metrics());
}

/** Increment a named business counter (auto-registered on first use). */
export function incBusiness(name: string, labels?: Record<string, string>) {
  if (!prom) return;
  let c = businessCounters.get(name);
  if (!c) {
    c = new prom.Counter({
      name: `portals_${name}`,
      help: `Business event counter: ${name}`,
      labelNames: labels ? Object.keys(labels) : [],
    });
    businessCounters.set(name, c);
  }
  if (labels) c.inc(labels);
  else c.inc();
}
