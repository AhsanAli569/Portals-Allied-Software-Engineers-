import { defineConfig } from "vitest/config";

// Unit tests for the API run in isolation from Postgres/Redis. We provide the
// minimum valid environment here so `src/config/env.ts` validates cleanly at
// import time (it calls `process.exit(1)` on invalid config).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://app:app@localhost:5432/portals_test?schema=public",
      JWT_ACCESS_SECRET: "test_access_secret_change_me_please_0123456789",
      JWT_REFRESH_SECRET: "test_refresh_secret_change_me_please_0123456789",
      ACCESS_TOKEN_TTL: "15m",
      REFRESH_TOKEN_TTL: "7d",
      PUBLIC_WEB_URL: "http://localhost:3000",
      CORS_ORIGINS: "http://localhost:3000,http://localhost:3001",
    },
  },
});
