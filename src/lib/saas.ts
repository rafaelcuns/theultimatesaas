import crypto from "node:crypto";

export type PlanId = "starter" | "pro" | "enterprise";
export type BillingInterval = "monthly" | "annual";
export type SubscriptionStatus =
  | "free"
  | "active"
  | "on_trial"
  | "paused"
  | "past_due"
  | "unpaid"
  | "cancelled"
  | "expired";

export interface UserProfile {
  id: string;
  email: string | null;
  plan: PlanId;
  subscription_status: SubscriptionStatus;
  lemon_squeezy_customer_id: string | null;
  lemon_squeezy_subscription_id: string | null;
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

export function isPaid(
  profile: Pick<UserProfile, "plan" | "subscription_status"> | null | undefined
): boolean {
  if (!profile) return false;
  return (
    profile.plan !== "starter" &&
    (profile.subscription_status === "active" ||
      profile.subscription_status === "on_trial")
  );
}

export function getVariantId(
  planId: Exclude<PlanId, "starter">,
  interval: BillingInterval
): string | null {
  const map: Record<string, string | undefined> = {
    "pro:monthly": process.env.LEMONSQUEEZY_VARIANT_PRO_MONTHLY,
    "pro:annual": process.env.LEMONSQUEEZY_VARIANT_PRO_ANNUAL,
    "enterprise:monthly": process.env.LEMONSQUEEZY_VARIANT_ENTERPRISE_MONTHLY,
    "enterprise:annual": process.env.LEMONSQUEEZY_VARIANT_ENTERPRISE_ANNUAL,
  };
  return map[`${planId}:${interval}`]?.trim() || null;
}

export function getPlanByVariantId(
  variantId: string | number | null | undefined
): PlanId {
  if (!variantId) return "starter";
  const id = String(variantId).trim();

  if (
    id === process.env.LEMONSQUEEZY_VARIANT_PRO_MONTHLY?.trim() ||
    id === process.env.LEMONSQUEEZY_VARIANT_PRO_ANNUAL?.trim()
  ) {
    return "pro";
  }

  if (
    id === process.env.LEMONSQUEEZY_VARIANT_ENTERPRISE_MONTHLY?.trim() ||
    id === process.env.LEMONSQUEEZY_VARIANT_ENTERPRISE_ANNUAL?.trim()
  ) {
    return "enterprise";
  }

  return "starter";
}

export async function createLemonCheckout(params: {
  variantId: string;
  userId: string;
  userEmail: string;
  redirectUrl: string;
}): Promise<string> {
  const apiKey = process.env.LEMONSQUEEZY_API_KEY;
  const storeId = process.env.LEMONSQUEEZY_STORE_ID;

  if (!apiKey || !storeId) {
    throw new Error("Missing Lemon Squeezy API credentials.");
  }

  const response = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
    method: "POST",
    headers: {
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      data: {
        type: "checkouts",
        attributes: {
          checkout_data: {
            email: params.userEmail,
            custom: {
              user_id: params.userId,
            },
          },
          product_options: {
            redirect_url: params.redirectUrl,
          },
        },
        relationships: {
          store: {
            data: { type: "stores", id: storeId },
          },
          variant: {
            data: { type: "variants", id: params.variantId },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Lemon Squeezy checkout error (${response.status}): ${body}`);
  }

  const json = (await response.json()) as {
    data?: { attributes?: { url?: string } };
  };
  const url = json.data?.attributes?.url;

  if (!url) {
    throw new Error("Lemon Squeezy did not return a checkout URL.");
  }

  return url;
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null
): boolean {
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const signatureBuf = Buffer.from(signature.trim(), "utf8");

  if (expectedBuf.length !== signatureBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, signatureBuf);
}
