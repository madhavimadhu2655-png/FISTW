import pino from "pino";
import pinoHttp from "pino-http";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  transport:
    process.env.NODE_ENV === "production"
      ? undefined // structured JSON in prod, for log aggregation (Loki, CloudWatch, etc.)
      : { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss" } },
});

export const httpLogger = pinoHttp({
  logger,
  // Don't spam logs with the polling health check / metrics scrape
  autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/metrics" },
  redact: ["req.headers.authorization"],
});
