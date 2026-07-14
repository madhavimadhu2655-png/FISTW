import client from "prom-client";
import { Request, Response, NextFunction } from "express";

// Default Node.js process metrics (memory, event loop lag, GC, etc.)
client.collectDefaultMetrics({ prefix: "socialapp_" });

export const httpRequestCounter = new client.Counter({
  name: "socialapp_http_requests_total",
  help: "Total HTTP requests",
  labelNames: ["method", "route", "status"] as const,
});

export const httpRequestDuration = new client.Histogram({
  name: "socialapp_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status"] as const,
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
});

// Route-level metrics middleware. Uses req.route when available so
// "/api/posts/:id/like" is one metric series, not one per post ID.
export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequestCounter.inc(labels);
    const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
    httpRequestDuration.observe(labels, durationSeconds);
  });

  next();
}

export async function renderMetrics(): Promise<{ contentType: string; body: string }> {
  return { contentType: client.register.contentType, body: await client.register.metrics() };
}
