import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { getStripe, isPaymentsConfigured } from "../payments/stripe";
import { getOrCreateStripeCustomer } from "../payments/customer";
import { AuthedRequest, requireAuth } from "../middleware/auth";

export const paymentsRouter = Router();

const FRONTEND_URL = process.env.CORS_ORIGIN || "http://localhost:3000";

paymentsRouter.get("/status", (_req, res) => {
  res.json({ configured: isPaymentsConfigured() });
});

function requirePayments(req: AuthedRequest, res: import("express").Response, next: () => void) {
  if (!isPaymentsConfigured()) {
    return res.status(503).json({
      error: "Payments aren't configured on this server. Set STRIPE_SECRET_KEY to enable tips and memberships.",
    });
  }
  next();
}

// --- Tips ---

const tipSchema = z.object({
  recipientUsername: z.string(),
  amountCents: z.number().int().min(100).max(100000), // $1 - $1000
  postId: z.string().optional(),
});

paymentsRouter.post("/tips/checkout", requireAuth, requirePayments, async (req: AuthedRequest, res) => {
  const parsed = tipSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { recipientUsername, amountCents, postId } = parsed.data;

  const recipient = await prisma.user.findUnique({ where: { username: recipientUsername } });
  if (!recipient) return res.status(404).json({ error: "Recipient not found" });
  if (recipient.id === req.userId) return res.status(400).json({ error: "Cannot tip yourself" });

  const tip = await prisma.tip.create({
    data: { senderId: req.userId!, recipientId: recipient.id, amountCents, postId, status: "PENDING" },
  });

  const stripe = getStripe()!;
  const customerId = await getOrCreateStripeCustomer(req.userId!);

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: customerId,
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: amountCents,
          product_data: { name: `Tip for @${recipient.username}` },
        },
        quantity: 1,
      },
    ],
    metadata: { kind: "tip", tipId: tip.id },
    success_url: `${FRONTEND_URL}/payments/success?type=tip`,
    cancel_url: `${FRONTEND_URL}/payments/cancel`,
  });

  await prisma.tip.update({ where: { id: tip.id }, data: { stripePaymentIntentId: session.id } });

  return res.json({ url: session.url });
});

// --- Membership plans (creator-defined) ---

const createPlanSchema = z.object({
  name: z.string().min(1).max(60),
  priceCents: z.number().int().min(100).max(100000),
});

paymentsRouter.post("/memberships/plans", requireAuth, requirePayments, async (req: AuthedRequest, res) => {
  const parsed = createPlanSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const stripe = getStripe()!;
  const product = await stripe.products.create({ name: parsed.data.name });
  const price = await stripe.prices.create({
    product: product.id,
    unit_amount: parsed.data.priceCents,
    currency: "usd",
    recurring: { interval: "month" },
  });

  const plan = await prisma.membershipPlan.create({
    data: {
      creatorId: req.userId!,
      name: parsed.data.name,
      priceCents: parsed.data.priceCents,
      stripePriceId: price.id,
    },
  });

  return res.status(201).json({ plan });
});

paymentsRouter.get("/memberships/plans/:username", requireAuth, async (req, res) => {
  const creator = await prisma.user.findUnique({ where: { username: req.params.username } });
  if (!creator) return res.status(404).json({ error: "User not found" });

  const plans = await prisma.membershipPlan.findMany({
    where: { creatorId: creator.id, active: true },
    orderBy: { priceCents: "asc" },
  });
  return res.json({ plans });
});

const subscribeSchema = z.object({ planId: z.string() });

paymentsRouter.post("/memberships/checkout", requireAuth, requirePayments, async (req: AuthedRequest, res) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const plan = await prisma.membershipPlan.findUnique({ where: { id: parsed.data.planId } });
  if (!plan || !plan.stripePriceId) return res.status(404).json({ error: "Plan not found" });
  if (plan.creatorId === req.userId) return res.status(400).json({ error: "Cannot subscribe to your own plan" });

  const stripe = getStripe()!;
  const customerId = await getOrCreateStripeCustomer(req.userId!);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: plan.stripePriceId, quantity: 1 }],
    metadata: { kind: "membership", planId: plan.id, subscriberId: req.userId! },
    success_url: `${FRONTEND_URL}/payments/success?type=membership`,
    cancel_url: `${FRONTEND_URL}/payments/cancel`,
  });

  return res.json({ url: session.url });
});

// --- History ---

paymentsRouter.get("/history", requireAuth, async (req: AuthedRequest, res) => {
  const [tipsSent, tipsReceived, memberships, members] = await Promise.all([
    prisma.tip.findMany({
      where: { senderId: req.userId, status: "SUCCEEDED" },
      include: { recipient: { select: { username: true, displayName: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tip.findMany({
      where: { recipientId: req.userId, status: "SUCCEEDED" },
      include: { sender: { select: { username: true, displayName: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.membership.findMany({
      where: { subscriberId: req.userId },
      include: { creator: { select: { username: true, displayName: true } }, plan: true },
    }),
    prisma.membership.findMany({
      where: { creatorId: req.userId, status: "ACTIVE" },
      include: { subscriber: { select: { username: true, displayName: true } }, plan: true },
    }),
  ]);

  return res.json({ tipsSent, tipsReceived, memberships, members });
});
