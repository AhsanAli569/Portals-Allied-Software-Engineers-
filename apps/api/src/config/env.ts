import "dotenv/config";
import { z } from "zod";

const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("7d"),
  LOG_LEVEL: z.string().default("info"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  PUBLIC_WEB_URL: z.string().url().default("http://localhost:3000"),
  SEED_CEO_EMAIL: z.string().email().default("ceo@allied.example"),
  SEED_CEO_PASSWORD: z.string().min(10).default("ChangeMe!Now123"),

  // Real-time + notifications (all optional — degrade gracefully if absent).
  REDIS_URL: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default("Allied Software Engineers <no-reply@alliedsoftwareengineer.com>"),

  // Observability (Phase 7) — all optional, system runs without them.
  SENTRY_DSN: z.string().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.05),
  METRICS_ENABLED: z.coerce.boolean().default(true),
  METRICS_AUTH_TOKEN: z.string().optional(), // if set, /metrics requires Bearer
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
