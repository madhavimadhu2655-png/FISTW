import { prisma } from "../lib/prisma";
import { getStripe } from "./stripe";

export async function getOrCreateStripeCustomer(userId: string): Promise<string> {
  const stripe = getStripe();
  if (!stripe) throw new Error("Payments not configured");

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("User not found");
  if (user.stripeCustomerId) return user.stripeCustomerId;

  const customer = await stripe.customers.create({
    email: user.email,
    name: user.displayName,
    metadata: { userId: user.id },
  });

  await prisma.user.update({ where: { id: userId }, data: { stripeCustomerId: customer.id } });
  return customer.id;
}
