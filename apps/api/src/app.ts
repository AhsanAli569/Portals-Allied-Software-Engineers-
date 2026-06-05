import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { env, corsOrigins } from "./config/env.js";
import { logger } from "./config/logger.js";
import { requestId } from "./middleware/requestId.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { v1 } from "./routes/index.js";
import { metricsHandler, metricsMiddleware } from "./config/metrics.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY);
  app.disable("x-powered-by");
  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      customProps: (req) => ({ reqId: (req as any).id }),
      // Redact authorization headers + cookies from access logs.
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
        ],
        censor: "[redacted]",
      },
      // Health checks would otherwise dominate the log volume.
      autoLogging: {
        ignore: (req) => req.url === "/api/v1/healthz" || req.url === "/api/v1/readyz" || req.url === "/metrics",
      },
    }),
  );
  // Strict transport security + a tight CSP for the API surface. Note that
  // the Next.js app sets its own CSP for the browser pages; this CSP applies
  // only to direct API responses (errors, static assets, OpenAPI docs).
  app.use(
    helmet({
      hsts: env.NODE_ENV === "production" ? { maxAge: 15552000, includeSubDomains: true, preload: true } : false,
      crossOriginResourcePolicy: { policy: "same-site" },
      crossOriginOpenerPolicy: { policy: "same-origin" },
      referrerPolicy: { policy: "no-referrer" },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'", ...corsOrigins],
        },
      },
    }),
  );
  app.use(metricsMiddleware);
  // Dev convenience: allow any localhost/127.0.0.1 origin (covers the
  // Windsurf browser-preview proxy which uses a random ephemeral port).
  // Production still uses the strict allowlist from CORS_ORIGINS.
  const isLocalDevOrigin = (origin: string): boolean =>
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (corsOrigins.includes(origin)) return cb(null, true);
        if (env.NODE_ENV !== "production" && isLocalDevOrigin(origin)) {
          return cb(null, true);
        }
        cb(new Error("CORS origin not allowed"));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  // Prometheus scrape endpoint (gated by METRICS_AUTH_TOKEN when set).
  app.get("/metrics", metricsHandler);

  // Global rate limit — generous, but a final safety net against runaway clients.
  const globalLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.NODE_ENV === "production" ? 300 : 1000,
    standardHeaders: true,
    legacyHeaders: false,
    // Don't count successful health probes / metrics scrapes.
    skip: (req) => req.path === "/api/v1/healthz" || req.path === "/api/v1/readyz" || req.path === "/metrics",
  });
  app.use(globalLimiter);

  // Auth-sensitive rate limits (tighter, by IP + email when available).
  const authLimiter = rateLimit({
    windowMs: 60_000,
    limit: env.NODE_ENV === "production" ? 15 : 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase() : "";
      return `${req.ip}|${email}`;
    },
  });
  app.use("/api/v1/auth", authLimiter);
  app.use("/api/v1/career/login", authLimiter);
  app.use("/api/v1/career/register", authLimiter);
  app.use(
    "/api/v1/career/otp",
    rateLimit({
      windowMs: 60_000,
      limit: env.NODE_ENV === "production" ? 3 : 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.use("/api/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const __env = env; // re-export to silence unused
