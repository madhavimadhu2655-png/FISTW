# NextSocial — AI-Native Social Platform (Phase 1 Starter)

## What this is

The original request asked for an Instagram+WhatsApp+TikTok+X+Discord-scale
platform with video streaming, calls, AI everything, payments, admin panel,
Kubernetes, and a 100-milestone roadmap. That is a multi-year, multi-team
build — not something producible as working, deployed infrastructure in a
single chat session.

What's delivered here:

**Phase 1 — Foundation**
- JWT authentication (register / login / refresh)
- User profiles
- Post feed (create, list, like) with pagination
- Real-time chat (Socket.IO, one-to-one)

**Phase 2 — Media & Stories**
- File upload with type/size validation (images + short video, 25MB cap)
- Storage behind a swappable adapter: local disk by default (zero cloud
  setup needed to run this), or S3-compatible (AWS S3 / Cloudflare R2) by
  setting `STORAGE_DRIVER=s3` and the S3 env vars
- Posts can now carry up to 10 images/videos
- 24-hour Stories: create, view as a full-screen auto-advancing carousel,
  seen/unseen tracking per viewer, auto-expiry (no cleanup job needed —
  expired stories are simply excluded from queries)

**Phase 3 — Group chat, notifications, search**
- Group chat: same conversation model as 1:1, now supports up to 50
  participants and an optional group name; adding someone sends them a
  notification
- Real-time in-app notifications (likes, group invites, new messages) via
  Socket.IO, backed by a persisted `Notification` table so history survives
  reloads; bell icon with unread badge in the nav
- Search across users and posts (`/api/search`), with a dedicated results
  page — currently Postgres `ILIKE`, with a documented upgrade path to
  full-text search or OpenSearch as data volume grows

**Phase 4 — AI features**
- AI features sit behind a provider interface (`backend/src/ai/provider.ts`)
  with two implementations:
  - **Heuristic provider (default, zero setup)** — real, working rule-based
    logic: a moderation gate, engagement+recency feed ranking, and
    template-based caption/reply suggestions. No API key, no network
    calls, no cost.
  - **OpenAI provider** — activates automatically the moment you set
    `OPENAI_API_KEY` in `backend/.env`. Uses the Moderations API and
    `gpt-4o-mini` for suggestions, and falls back to the heuristic provider
    on any API error so an outage never blocks posting or chatting.
- Content moderation runs on every post before it's saved; flagged content
  is rejected with a reason.
- "For You ✨" feed tab: an AI-ranked view alongside the chronological feed.
- "✨ AI Coach" button in the composer suggests alternate captions.
- Chat shows AI-suggested quick replies above the input when the other
  person's latest message is unanswered.

**Phase 5 — Voice & video calls**
- Real, working 1:1 WebRTC calls (audio and video) — peer-to-peer, signaled
  over the existing Socket.IO server (no new infrastructure to run)
- Full call lifecycle: invite → ring → accept/reject → offer/answer/ICE
  exchange → live media → end, all handled by `hooks/useCall.ts`
- Call UI: incoming-call ringer, in-call screen with local/remote video,
  mute and camera toggles
- Call buttons appear on 1:1 conversations in Chat

**Phase 6 — Monetization**
- Real Stripe integration: Checkout Sessions (not raw Elements/card
  collection) for both one-off tips and recurring creator memberships —
  Stripe hosts the actual payment form, which is also the security-correct
  choice (card data never touches this server)
- Tips: preset quick-tip buttons on any profile, fulfilled via a webhook
  after Stripe confirms payment
- Memberships: creators define a monthly plan (name + price) on their own
  profile; others can subscribe. Subscription state is kept in sync via
  webhooks (`checkout.session.completed`, `invoice.paid`,
  `customer.subscription.updated/deleted`)
- New profile page (`/profile/[username]`) — shows a user's posts, tip
  buttons, and membership plans; this was the missing piece Phase 1-5
  didn't need yet
- Like AI in Phase 4, this is optional and gracefully degrades: without
  `STRIPE_SECRET_KEY`, tip/membership endpoints return a clear
  "not configured" response — never a fake success. There's no safe
  heuristic fallback for money, unlike AI features.

**Phase 7 — Admin panel, moderation, audit log**
- Any user can report a post (Report button on every post); reports land
  in an admin queue
- Admin dashboard (`/admin`, gated server-side by `isAdmin`, not just
  hidden in the UI): live stats, user search + ban/unban, a report queue
  with resolve/dismiss, and a full audit log
- Every admin action (ban, unban, remove post, resolve/dismiss report) is
  recorded in an `AuditLog` table with actor, target, and timestamp —
  nothing an admin does is invisible after the fact
- Banning force-signs-out the user (their refresh tokens are revoked) and
  blocks future logins with a clear message
- Bootstrap the first admin with `cd backend && npm run make-admin -- <username-or-email>`
  (there's no UI for this — deliberately, since granting admin from inside
  the app itself is how you get privilege-escalation bugs)

**Phase 8 — Hardening & observability**
- **Error monitoring**: Sentry on both backend and frontend, same opt-in
  pattern as AI/payments — set `SENTRY_DSN` (backend) and
  `NEXT_PUBLIC_SENTRY_DSN` (frontend) to enable; silently disabled without
  them
- **Structured logging**: replaced `console.log` with `pino` — readable
  colorized output in dev, structured JSON in production (`NODE_ENV=production`)
  for log aggregation (Loki, CloudWatch, etc.); auth tokens are redacted
  from logs automatically
- **Tuned rate limiting**: previously one flat limit for everything. Now:
  auth (login/register) capped at 10 requests/15min per IP — real
  brute-force protection; uploads capped at 20/min; AI endpoints capped at
  30/min (protects against a runaway bill once `OPENAI_API_KEY` is set);
  everything else at the original 120/min
- **Prometheus metrics** at `GET /metrics` — request counts, latency
  histograms per route, plus default Node.js process metrics. An optional
  `docker-compose.monitoring.yml` runs Prometheus + Grafana pre-wired to
  scrape it: `docker compose -f docker-compose.yml -f docker-compose.monitoring.yml up -d`
- **Real health check**: `GET /health` now verifies the database is
  reachable, not just that the process is alive — the difference matters
  for k8s/ECS readiness probes
- **Load test script** at `load-tests/basic.js` (k6) exercising
  register → feed read → post create. Runnable today:
  `k6 run load-tests/basic.js`

**Phase 9 — CI/CD & cloud deployment**
- Production Dockerfiles for both apps — multi-stage, non-root users,
  minimal final images (Next.js standalone output for the frontend,
  compiled JS only for the backend)
- `docker-compose.prod.yml` — the fully containerized stack (Postgres,
  Redis, backend, frontend) as a local dry-run before deploying anywhere
- GitHub Actions CI (`.github/workflows/ci.yml`): typecheck + build both
  apps on every push/PR, against a real Postgres service container (not
  mocked)
- GitHub Actions CD (`.github/workflows/deploy.yml`): builds and pushes
  Docker images to GHCR on merge to `main`. The actual ECS deploy step is
  deliberately left as a documented next step, not wired up — it needs
  real AWS credentials and a provisioned cluster as prerequisites, and
  faking that step would be worse than being explicit about it
- Terraform (`terraform/`) for AWS: VPC, RDS Postgres, ElastiCache Redis,
  ECR, S3 (media), ALB, and an ECS Fargate cluster running both services —
  see `terraform/README.md` for the deploy sequence, required variables,
  and an honest cost estimate (~$80-150/month for the smallest viable
  setup, before traffic-based costs)

**This completes the planned roadmap.** Phases 1-9 took this from nothing
to a real, running, multi-feature social platform with a real path to
production infrastructure. What's *not* done — group calls/live streaming
(needs an SFU), a mobile app, and deeper security auditing — are called
out explicitly below and in the roadmap table, not glossed over.

Postgres + Prisma throughout, Next.js 15 + TypeScript frontend. Clean
layered architecture (routes → services → Prisma) throughout, which is
exactly what made each of these nine phases possible to add without
rewriting what came before.

Everything in this slice actually runs end-to-end locally, and now has a
real path to running in the cloud too. Nothing is mocked — including the
AI (real rule-based logic by default), the calls (real WebRTC), payments
(real Stripe Checkout + webhooks), admin actions (real audit trail),
observability (real metrics and logs), and now deployment (real
Dockerfiles, real CI, real Terraform — not a diagram of what deployment
might look like).

### A note on call scale

This phase's calls are peer-to-peer (mesh), which is the right architecture
for 1:1 calls and fine for small group calls (3-4 people) but doesn't scale
to large group calls or live streaming — each participant would need a
direct connection to every other participant. Going further requires an
SFU (Selective Forwarding Unit) media server — LiveKit or self-hosted
mediasoup are the standard choices — which is real infrastructure to
provision and run, not something to fake. That's Phase 5b / part of the
live-streaming milestone.

Also note: calls use public STUN only. Most home/office networks connect
fine with this, but symmetric NATs and some corporate firewalls need a
TURN server (e.g. self-hosted coturn, or a managed provider) added to the
`ICE_SERVERS` list in `hooks/useCall.ts` before calls will connect
reliably for every user.

## Quick start

```bash
docker compose up -d          # Postgres + Redis
cd backend && npm install && npx prisma migrate dev && npm run dev
cd frontend && npm install && npm run dev
```

Backend: http://localhost:4000
Frontend: http://localhost:3000

To test payments locally, add Stripe test keys to `backend/.env` (see
`.env.example`) and forward webhooks with the
[Stripe CLI](https://stripe.com/docs/stripe-cli):
```bash
stripe listen --forward-to localhost:4000/api/payments/webhook
```
Without a Stripe key, the app still runs fine — tip/membership UI simply
shows "not configured" instead of the buttons.

To access the admin panel, promote your account:
```bash
cd backend && npm run make-admin -- your_username
```

## Deploying this

- **Local production dry-run**: `docker compose -f docker-compose.prod.yml up --build`
- **CI**: already active on every push/PR via `.github/workflows/ci.yml`
- **Cloud (AWS)**: see `terraform/README.md` for the full sequence — it
  provisions RDS, ElastiCache, ECS Fargate, an ALB, ECR, and an S3 bucket
  for media, and costs real money to run (~$80-150/mo at minimum size)

## Architecture

```
socialapp/
  backend/        Express + TypeScript API, Prisma ORM, Socket.IO gateway
  frontend/        Next.js App Router, TypeScript, Tailwind
  docker-compose.yml   Postgres + Redis for local dev
```

Layering (backend): `routes` (HTTP contract) → `services` (business logic)
→ `lib/prisma` (data access). Auth is JWT access+refresh with bcrypt
password hashing. Chat is Socket.IO rooms keyed by conversation id, backed
by a `Message` table so history persists.

## Roadmap (realistic sequencing, not 100 padded steps)

| Phase | Scope |
|---|---|
| 1 ✅ | Auth, profiles, post feed, 1:1 chat |
| 2 ✅ | Media uploads (S3-ready), image/video posts, 24h stories |
| 3 ✅ | Group chat, notifications, search |
| 4 ✅ | AI: moderation, recommendation feed, caption/reply assistant |
| 5 ✅ | 1:1 voice/video calls (WebRTC, peer-to-peer) |
| 5b | Group calls + live streaming (needs an SFU: LiveKit or mediasoup) |
| 6 ✅ | Monetization: Stripe tips + creator memberships |
| 7 ✅ | Admin panel, moderation, audit log |
| 8 ✅ | Hardening: Sentry, tuned rate limits, Prometheus, load testing |
| 9 ✅ | CI/CD (GitHub Actions), Docker, Terraform (AWS ECS Fargate) |
| — | Not planned here: group calls/live streaming (SFU), mobile app (React Native), deep security audit |

Each phase should be its own focused build — trying to do them all at once
is how projects like this stall. Happy to build out any specific phase next
as working code.

## Honest limitations of this starter

- The Terraform config provisions infrastructure but doesn't include
  HTTPS/ACM/domain setup, Secrets Manager integration, or multi-AZ RDS —
  each is a documented next step in `terraform/README.md`, not done for you
- CD builds and pushes images but doesn't deploy them to ECS automatically
  — that needs real AWS credentials as a prerequisite this repo can't
  supply; the workflow file documents exactly what to add
- `/metrics` has no auth — fine on localhost, must be firewalled off (or
  put behind an internal-only Ingress rule) before running anywhere with
  public network access
- No CSP fine-tuning beyond Helmet's defaults, and no CSRF middleware —
  low-risk here since the API is stateless-JWT-over-Authorization-header
  (not cookie-session-based, which is what CSRF protection specifically
  defends), but worth a dedicated review before production
- The load test script covers HTTP read/write paths only — chat and calls
  are WebSocket-based and need a different tool (k6's WebSocket API or
  Artillery) to load-test properly
- No log aggregation (Loki) wired up yet — pino's JSON output in
  production mode is ready for it, just not shipped anywhere
- Admin actions cover users, posts, and reports — messages, stories, and
  media aren't moderatable from the panel yet
- Calls are 1:1 peer-to-peer only — no group calls or live streaming yet
  (needs an SFU media server, see the note above)
- Calls use STUN only, no TURN — will fail to connect on some restrictive
  networks until a TURN server is added
- Without an `OPENAI_API_KEY`, AI features use working but simple rule-based
  logic — real caption/reply "suggestions" won't be as sharp as an LLM's
  until you add a key
- Without `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET`, tips and memberships
  are disabled (clearly, not faked)
- Payments send 100% of the amount to the platform's Stripe account — a
  real creator-payout flow needs Stripe Connect (separate onboarding per
  creator), which is a meaningful additional integration, not a toggle
- The recommendation feed re-ranks the 100 most recent posts, not the full
  corpus — fine for a starter, not built for millions of posts
- Search is Postgres `ILIKE` — fine at small scale, not tuned for relevance
  or large datasets yet
- New-message notifications fire for all participants regardless of
  whether they're actively viewing the conversation — a "currently
  viewing" suppression is a good future refinement
- Local media storage is fine for dev but isn't durable/scalable — set
  `STORAGE_DRIVER=s3` before deploying anywhere real
- Not load-tested or security-audited — don't put this in production as-is
