import { NextResponse } from "next/server";
import type Stripe from "stripe";
import {
  constructStripeEvent,
  getPlanByPriceId,
  getStripe,
} from "@/lib/saas";
import { createSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");

  let event: Stripe.Event;
  try {
    event = constructStripeEvent(rawBody, signature);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const admin = createSupabaseAdmin();

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id;
      const subscriptionId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id ?? null;
      const customerId =
        typeof session.customer === "string"
          ? session.customer
          : session.customer?.id ?? null;

      if (!userId || !subscriptionId) {
        return NextResponse.json({ received: true, ignored: true });
      }

      const subscription =
        await getStripe().subscriptions.retrieve(subscriptionId);
      const priceId = subscription.items.data[0]?.price?.id;

      const { error } = await admin
        .from("profiles")
        .update({
          plan: getPlanByPriceId(priceId),
          subscription_status: subscription.status,
          stripe_customer_id: customerId,
          stripe_subscription_id: subscriptionId,
        })
        .eq("id", userId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      const priceId = subscription.items.data[0]?.price?.id;
      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer?.id ?? null;

      const shouldDowngrade =
        subscription.status === "canceled" ||
        subscription.status === "unpaid" ||
        subscription.status === "incomplete_expired";

      const updates = shouldDowngrade
        ? {
            plan: "starter",
            subscription_status: subscription.status,
            dark_mode_enabled: false,
          }
        : {
            plan: getPlanByPriceId(priceId),
            subscription_status: subscription.status,
            stripe_customer_id: customerId,
            stripe_subscription_id: subscription.id,
          };

      const query = admin.from("profiles").update(updates);
      const { error } = userId
        ? await query.eq("id", userId)
        : await query.eq("stripe_subscription_id", subscription.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;

      const query = admin.from("profiles").update({
        plan: "starter",
        subscription_status: "canceled",
        dark_mode_enabled: false,
      });
      const { error } = userId
        ? await query.eq("id", userId)
        : await query.eq("stripe_subscription_id", subscription.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook handler error";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
