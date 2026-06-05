import type { Request, Response, NextFunction } from "express";
import { HttpError } from "../utils/errors.js";
import { logger } from "../config/logger.js";
import { captureException } from "../config/sentry.js";
import { incBusiness } from "../config/metrics.js";

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).type("application/problem+json").json({
    type: "about:blank",
    title: "Not Found",
    status: 404,
    detail: `No route for ${req.method} ${req.originalUrl}`,
    code: "NOT_FOUND",
    traceId: req.id,
  });
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    // 4xx — expected; counted but not reported to Sentry.
    incBusiness("http_client_errors_total", { code: err.code, status: String(err.status) });
    res.status(err.status).type("application/problem+json").json({
      type: "about:blank",
      title: err.name === "Error" ? err.code : err.name,
      status: err.status,
      detail: err.message,
      code: err.code,
      details: err.details,
      traceId: req.id,
    });
    return;
  }
  // 5xx — capture in Sentry + bump the counter so on-call gets paged.
  logger.error({ err, reqId: req.id }, "unhandled_error");
  incBusiness("http_server_errors_total");
  captureException(err, { reqId: req.id, path: req.originalUrl, method: req.method });
  res.status(500).type("application/problem+json").json({
    type: "about:blank",
    title: "Internal Server Error",
    status: 500,
    detail: "An unexpected error occurred.",
    code: "INTERNAL",
    traceId: req.id,
  });
}
