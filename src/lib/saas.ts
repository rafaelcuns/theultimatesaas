import Stripe from "stripe";

export type PlanId = "starter" | "pro" | "enterprise";
export type BillingInterval = "monthly" | "annual";
export type SubscriptionStatus =
  | "free"
  | "active"
  | "trialing"
  | "paused"
  | "past_due"
  | "unpaid"
  | "canceled"
  | "incomplete"
  | "incomplete_expired";

export interface UserProfile {
  id: string;
  email: string | null;
  plan: PlanId;
  subscription_status: SubscriptionStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  dark_mode_enabled: boolean;
  updated_at: string;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  badge?: string;
  monthlyPrice: number;
  annualPrice: number;
  perks: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  starter: {
    id: "starter",
    name: "Starter",
    tagline: "For hobbyists who enjoy guessing",
    monthlyPrice: 0,
    annualPrice: 0,
    perks: [
      "Quantum Calculator (Blurred Result)",
      "Friday Checker (Returns 'Maybe')",
      "Password Generator ('123456' only)",
      "Light Mode Only (Retina Burn Included)",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "For teams that demand definitive answers",
    badge: "Most Aggressive",
    monthlyPrice: 29,
    annualPrice: 348, // 0% OFF
    perks: [
      "Unblurred Quantum Addition",
      "Definitive Yes/No Friday Truth",
      "Cryptographically Random Passwords",
      "Dark Mode as a Service (DMaaS)",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "For Fortune 500s with too much budget",
    monthlyPrice: 999,
    annualPrice: 11988, // 0% OFF
    perks: [
      "Everything in Pro, at 34x the price",
      "Dedicated Virtual Qubit Allocation",
      "99.99999% Friday Checker SLA",
      "Executive Bragging Rights",
    ],
  },
};

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY environment variable.");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(secretKey);
  }
  return stripeClient;
}

export function isPaid(
  profile: Pick<UserProfile, "plan" | "subscription_status"> | null | undefined
): boolean {
  if (!profile) return false;
  return (
    profile.plan !== "starter" &&
    (profile.subscription_status === "active" ||
      profile.subscription_status === "trialing")
  );
}

export function getPriceId(
  planId: Exclude<PlanId, "starter">,
  interval: BillingInterval
): string | null {
  const map: Record<string, string | undefined> = {
    "pro:monthly": process.env.STRIPE_PRICE_PRO_MONTHLY,
    "pro:annual": process.env.STRIPE_PRICE_PRO_ANNUAL,
    "enterprise:monthly": process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY,
    "enterprise:annual": process.env.STRIPE_PRICE_ENTERPRISE_ANNUAL,
  };
  return map[`${planId}:${interval}`]?.trim() || null;
}

export function getPlanByPriceId(
  priceId: string | null | undefined
): PlanId {
  if (!priceId) return "starter";
  const id = priceId.trim();

  if (
    id === process.env.STRIPE_PRICE_PRO_MONTHLY?.trim() ||
    id === process.env.STRIPE_PRICE_PRO_ANNUAL?.trim()
  ) {
    return "pro";
  }

  if (
    id === process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY?.trim() ||
    id === process.env.STRIPE_PRICE_ENTERPRISE_ANNUAL?.trim()
  ) {
    return "enterprise";
  }

  return "starter";
}

export async function createStripeCheckout(params: {
  priceId: string;
  userId: string;
  userEmail: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<string> {
  const stripe = getStripe();

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: params.userEmail || undefined,
    line_items: [{ price: params.priceId, quantity: 1 }],
    metadata: { user_id: params.userId },
    subscription_data: {
      metadata: { user_id: params.userId },
    },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL.");
  }

  return session.url;
}

export function constructStripeEvent(
  rawBody: string,
  signature: string | null
): Stripe.Event {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret || !signature) {
    throw new Error("Missing Stripe webhook secret or signature.");
  }
  const stripe = getStripe();
  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}
