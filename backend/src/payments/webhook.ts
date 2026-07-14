import { Request, Response } from "express";
import Stripe from "stripe";
import { prisma } from "../lib/prisma";
import { createNotification } from "../lib/notifications";
import { getStripe } from "./stripe";

// Mounted with express.raw() in index.ts — Stripe's signature check needs
// the exact original request bytes, not a re-serialized JSON object.
export async function stripeWebhookHandler(req: Request, res: Response) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !webhookSecret) {
    return res.status(503).json({ error: "Payments not configured" });
  }

  const signature = req.headers["stripe-signature"];
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature as string, webhookSecret);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err);
    return res.status(400).send("Invalid signature");
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
        break;
      case "invoice.paid":
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;
      default:
        break; // Unhandled event types are fine to ignore
    }
  } catch (err) {
    console.error(`Error handling Stripe event ${event.type}:`, err);
    // Still 200 — Stripe retries on non-2xx, which would just repeat a bug.
    // Real deployments should alert on this via Sentry (see roadmap).
  }

  return res.json({ received: true });
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const kind = session.metadata?.kind;

  if (kind === "tip") {
    const tipId = session.metadata!.tipId;
    await prisma.tip.update({ where: { id: tipId }, data: { status: "SUCCEEDED" } });
    const tip = await prisma.tip.findUnique({ where: { id: tipId } });
    if (tip) {
      const sender = await prisma.user.findUnique({ where: { id: tip.senderId }, select: { displayName: true } });
      await createNotification({
        recipientId: tip.recipientId,
        actorId: tip.senderId,
        type: "TIP",
        message: `${sender?.displayName ?? "Someone"} tipped you $${(tip.amountCents / 100).toFixed(2)}`,
      });
    }
  }

  if (kind === "membership") {
    const planId = session.metadata!.planId;
    const subscriberId = session.metadata!.subscriberId;
    const plan = await prisma.membershipPlan.findUnique({ where: { id: planId } });
    if (!plan) return;

    await prisma.membership.upsert({
      where: { subscriberId_creatorId: { subscriberId, creatorId: plan.creatorId } },
      create: {
        subscriberId,
        creatorId: plan.creatorId,
        planId,
        stripeSubscriptionId: session.subscription as string,
        status: "ACTIVE",
      },
      update: {
        planId,
        stripeSubscriptionId: session.subscription as string,
        status: "ACTIVE",
      },
    });

    await createNotification({
      recipientId: plan.creatorId,
      actorId: subscriberId,
      type: "NEW_MEMBER",
      message: "You have a new member!",
    });
  }
}

async function handleInvoicePaid(invoice: Stripe.Invoice) {
  const subscriptionId = invoice.subscription as string | null;
  if (!subscriptionId) return;
  await prisma.membership.updateMany({
    where: { stripeSubscriptionId: subscriptionId },
    data: { status: "ACTIVE", currentPeriodEnd: new Date(invoice.period_end * 1000) },
  });
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  await prisma.membership.updateMany({
    where: { stripeSubscriptionId: subscription.id },
    data: { status: "CANCELED" },
  });
}

async function handleSubscriptionUpdated(subscription: Stripe.Subscription) {
  if (subscription.status === "past_due") {
    await prisma.membership.updateMany({
      where: { stripeSubscriptionId: subscription.id },
      data: { status: "PAST_DUE" },
    });
  }
}
