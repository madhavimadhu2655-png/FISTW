// Load test for the core API paths: register, login, feed read, post
// create. Run with k6 (https://k6.io):
//
//   k6 run load-tests/basic.js
//
// Override target/duration via env vars:
//   k6 run -e BASE_URL=http://localhost:4000 -e VUS=50 -e DURATION=2m load-tests/basic.js
//
// This is a starting point covering the hottest paths, not a full
// production load-test suite — it doesn't exercise chat/calls (WebSocket
// load testing needs a different tool, e.g. k6's experimental WebSockets
// API or Artillery) or the AI/payment endpoints (rate-limited and/or cost
// money per call, so load-testing them against real providers is
// deliberately excluded here).
//
// Note: /api/auth/register and /api/auth/login are rate-limited to 10
// requests per 15 minutes per IP (see backend/src/middleware/rateLimits.ts)
// — that's intentional brute-force protection, not a bug, but it means
// this script will start getting 429s from a single-IP load generator
// well before it stresses anything else. To load-test the read/write
// paths at real scale, either raise authLimiter's limit temporarily in a
// non-production environment, or pre-seed test accounts and skip the
// register step below.

import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:4000";

export const options = {
  vus: Number(__ENV.VUS || 20),
  duration: __ENV.DURATION || "1m",
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const suffix = `${__VU}_${__ITER}_${Date.now()}`;
  const username = `loadtest_${suffix}`;
  const email = `${username}@example.com`;
  const password = "LoadTest123!";

  const registerRes = http.post(
    `${BASE_URL}/api/auth/register`,
    JSON.stringify({ username, email, password, displayName: "Load Test" }),
    { headers: { "Content-Type": "application/json" } }
  );
  check(registerRes, { "register succeeded": (r) => r.status === 201 });
  if (registerRes.status !== 201) return;

  const { accessToken } = JSON.parse(registerRes.body);
  const authHeaders = { headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" } };

  sleep(0.5);

  const feedRes = http.get(`${BASE_URL}/api/posts?limit=20`, authHeaders);
  check(feedRes, { "feed loaded": (r) => r.status === 200 });

  sleep(0.5);

  const postRes = http.post(
    `${BASE_URL}/api/posts`,
    JSON.stringify({ content: `Load test post ${suffix}`, mediaUrls: [] }),
    authHeaders
  );
  check(postRes, { "post created": (r) => r.status === 201 });

  sleep(1);
}
