import { describe, it, expect } from "vitest";
import { env, corsOrigins } from "../env.js";

// The vitest config provides a valid environment, so importing `env` here
// exercises the successful parse/coerce path of the Zod schema.
describe("env config", () => {
  it("coerces and defaults primitive values", () => {
    expect(env.NODE_ENV).toBe("test");
    expect(env.API_PORT).toBe(4000); // default
    expect(typeof env.API_PORT).toBe("number"); // coerced from string
    expect(env.ACCESS_TOKEN_TTL).toBe("15m");
    // NOTE: z.coerce.boolean() uses JS truthiness, so any non-empty string
    // (even "false") coerces to true. This documents that gotcha.
    expect(env.METRICS_ENABLED).toBe(true);
    expect(env.SENTRY_TRACES_SAMPLE_RATE).toBe(0.05); // default
    expect(env.TRUST_PROXY).toBe(1); // default
  });

  it("keeps optional integrations unset when not provided", () => {
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.SENTRY_DSN).toBeUndefined();
  });

  it("splits, trims and de-blanks CORS_ORIGINS into a list", () => {
    expect(corsOrigins).toEqual(["http://localhost:3000", "http://localhost:3001"]);
  });
});
