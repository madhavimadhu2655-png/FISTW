import "dotenv/config";
import { initSentry, Sentry } from "./observability/sentry";
initSentry(); // must run before other imports that might throw, per Sentry's own docs

import express from "express";
import http from "http";
import cors from "cors";
import helmet from "helmet";

import { authRouter } from "./routes/auth";
import { postsRouter } from "./routes/posts";
import { usersRouter } from "./routes/users";
import { chatRouter } from "./routes/chat";
import { mediaRouter } from "./routes/media";
import { storiesRouter } from "./routes/stories";
import { notificationsRouter } from "./routes/notifications";
import { searchRouter } from "./routes/search";
import { aiRouter } from "./routes/ai";
import { paymentsRouter } from "./routes/payments";
import { reportsRouter } from "./routes/reports";
import { adminRouter } from "./routes/admin";
import { stripeWebhookHandler } from "./payments/webhook";
import { attachSocketServer } from "./socket";
import { UPLOAD_DIR } from "./storage";
import { generalLimiter } from "./middleware/rateLimits";
import { httpLogger, logger } from "./observability/logger";
import { metricsMiddleware, renderMetrics } from "./observability/metrics";
import { prisma } from "./lib/prisma";

const app = express();
const corsOrigin = process.env.NODE_ENV === "production"
  ? process.env.CORS_ORIGIN || "http://localhost:3000"
  : true;

app.use(helmet());
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(httpLogger);
app.use(metricsMiddleware);

// Stripe webhook needs the exact raw request bytes to verify its
// signature, so it's mounted BEFORE the global JSON body parser below —
// otherwise express.json() would already have consumed/reserialized the
// body and signature verification would fail.
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhookHandler);

app.use(express.json({ limit: "1mb" }));
app.use(generalLimiter); // per-route limiters (auth, upload, ai) layer stricter caps on top

// Liveness/readiness probe — checks the DB too, since "process is up" and
// "app can actually serve requests" are different questions for a k8s/ECS
// health check to answer.
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  } catch (err) {
    logger.error({ err }, "Health check failed: database unreachable");
    res.status(503).json({ status: "error", detail: "database unreachable" });
  }
});

// Prometheus scrape endpoint. Not auth-protected here since it's expected
// to be reachable only from an internal network / scrape target in a real
// deployment — put it behind a firewall rule or Ingress allowlist before
// exposing this publicly.
app.get("/metrics", async (_req, res) => {
  const { contentType, body } = await renderMetrics();
  res.set("Content-Type", contentType);
  res.send(body);
});

// Served only when STORAGE_DRIVER=local (the dev default). In production
// with STORAGE_DRIVER=s3, files are served from S3/CloudFront instead and
// this line is inert.
app.use("/uploads", express.static(UPLOAD_DIR));

app.use("/api/auth", authRouter);
app.use("/api/posts", postsRouter);
app.use("/api/users", usersRouter);
app.use("/api/chat", chatRouter);
app.use("/api/media", mediaRouter);
app.use("/api/stories", storiesRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/search", searchRouter);
app.use("/api/ai", aiRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/admin", adminRouter);

if (process.env.SENTRY_DSN) {
  Sentry.setupExpressErrorHandler(app);
}

// Central error handler (last)
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err, path: req.path }, "Unhandled error");
  res.status(500).json({ error: "Internal server error" });
});

const httpServer = http.createServer(app);
attachSocketServer(httpServer, corsOrigin);

const port = Number(process.env.PORT) || 4000;
httpServer.listen(port, () => {
  logger.info(`API + Socket.IO listening on http://localhost:${port}`);
});
