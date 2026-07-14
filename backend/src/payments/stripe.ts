import Stripe from "stripe";

let stripeClient: Stripe | null = null;

export function isPaymentsConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

// Returns null (not a throwing error) when unconfigured, so routes can
// return a clean 503 instead of a stack trace when someone hasn't set up
// Stripe yet. Unlike AI, payments have no safe "heuristic fallback" —
// pretending a charge succeeded would be actively dangerous, so we simply
// tell the caller it's not configured.
export function getStripe(): Stripe | null {
  if (!isPaymentsConfigured()) return null;
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY!, { apiVersion: "2024-06-20" });
  }
  return stripeClient;
}
