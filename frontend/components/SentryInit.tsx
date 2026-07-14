"use client";

import { useEffect } from "react";

// Deliberately a runtime check, not a build-time one — lets the same
// build be deployed to environments with/without Sentry configured,
// rather than needing a rebuild to toggle it.
export function SentryInit() {
  useEffect(() => {
    const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    if (!dsn) return;

    import("@sentry/nextjs").then((Sentry) => {
      Sentry.init({
        dsn,
        tracesSampleRate: 0.1,
        environment: process.env.NODE_ENV,
      });
    });
  }, []);

  return null;
}
