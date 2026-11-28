"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createStripeCheckout,
  getPriceId,
  isPaid,
  type BillingInterval,
  type PlanId,
} from "@/lib/saas";
import {
  createSupabaseAdmin,
  createSupabaseServer,
  getUserProfile,
} from "@/lib/supabase";

const PASSWORD_CHARSET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*-_";

export async function signIn(formData: FormData): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const nextPath = String(formData.get("next") ?? "/dashboard");
  const safeNext = nextPath.startsWith("/") ? nextPath : "/dashboard";

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/", "layout");
  redirect(safeNext);
}

export async function signUp(formData: FormData): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const nextPath = String(formData.get("next") ?? "/dashboard");
  const safeNext = nextPath.startsWith("/") ? nextPath : "/dashboard";

  if (!email || password.length < 6) {
    return { error: "Valid email and password (6+ chars) are required." };
  }

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return { error: error.message };
  }

  if (!data.session) {
    return {
      error:
        "Account created! Check your email to confirm (or disable 'Confirm email' in Supabase Auth).",
    };
  }

  revalidatePath("/", "layout");
  redirect(safeNext);
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function runQuantumCalculator(
  a: number,
  b: number
): Promise<{
  locked: boolean;
  result: number | null;
  displayValue: string;
  computeTimeMs: number;
  message: string;
  error?: string;
}> {
  const { user, profile } = await getUserProfile();
  if (!user) {
    return {
      locked: true,
      result: null,
      displayValue: "----",
      computeTimeMs: 0,
      message: "Authentication required.",
      error: "Unauthorized",
    };
  }

  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return {
      locked: true,
      result: null,
      displayValue: "NaN",
      computeTimeMs: 0,
      message: "Inputs must be finite numbers.",
      error: "Invalid input",
    };
  }

  const computeTimeMs = 1200;
  await new Promise((resolve) => setTimeout(resolve, computeTimeMs));

  if (!isPaid(profile)) {
    return {
      locked: true,
      result: null,
      displayValue: "8888",
      computeTimeMs,
      message: "Quantum collapse requires a Pro or Enterprise subscription.",
    };
  }

  const sum = a + b;
  return {
    locked: false,
    result: sum,
    displayValue: String(sum),
    computeTimeMs,
    message: "Verified by 128 virtual qubits.",
  };
}

export async function checkFriday(): Promise<{
  locked: boolean;
  answer: string;
  isFriday: boolean | null;
  checkedAt: string;
  error?: string;
}> {
  const { user, profile } = await getUserProfile();
  const checkedAt = new Date().toISOString();

  if (!user) {
    return {
      locked: true,
      answer: "Unauthorized",
      isFriday: null,
      checkedAt,
      error: "Unauthorized",
    };
  }

  if (!isPaid(profile)) {
    return {
      locked: true,
      answer: "Maybe",
      isFriday: null,
      checkedAt,
    };
  }

  const isFri = new Date().getDay() === 5;
  return {
    locked: false,
    answer: isFri ? "Yes, it is Friday." : "No, it is not Friday.",
    isFriday: isFri,
    checkedAt,
  };
}

export async function generatePassword(length = 16): Promise<{
  locked: boolean;
  password: string;
  entropyBits: number;
  message: string;
  error?: string;
}> {
  const { user, profile } = await getUserProfile();
  if (!user) {
    return {
      locked: true,
      password: "",
      entropyBits: 0,
      message: "Authentication required.",
      error: "Unauthorized",
    };
  }

  const safeLength = Math.min(64, Math.max(8, Math.floor(length || 16)));

  if (!isPaid(profile)) {
    return {
      locked: true,
      password: "123456",
      entropyBits: 0,
      message: "Upgrade to Pro to unlock characters other than 1-6.",
    };
  }

  let password = "";
  for (let i = 0; i < safeLength; i++) {
    password += PASSWORD_CHARSET[crypto.randomInt(0, PASSWORD_CHARSET.length)];
  }

  return {
    locked: false,
    password,
    entropyBits: Math.round(safeLength * Math.log2(PASSWORD_CHARSET.length)),
    message: "Cryptographically over-engineered.",
  };
}

export async function toggleDarkMode(enabled: boolean): Promise<{
  ok: boolean;
  locked: boolean;
  darkModeEnabled: boolean;
  error?: string;
}> {
  const { user, profile } = await getUserProfile();
  if (!user) {
    return {
      ok: false,
      locked: true,
      darkModeEnabled: false,
      error: "Unauthorized",
    };
  }

  if (!isPaid(profile)) {
    return {
      ok: false,
      locked: true,
      darkModeEnabled: false,
      error: "Dark Mode as a Service (DMaaS) requires Pro or Enterprise.",
    };
  }

  const admin = createSupabaseAdmin();
  const { error } = await admin
    .from("profiles")
    .update({ dark_mode_enabled: Boolean(enabled) })
    .eq("id", user.id);

  if (error) {
    return {
      ok: false,
      locked: false,
      darkModeEnabled: Boolean(profile?.dark_mode_enabled),
      error: error.message,
    };
  }

  revalidatePath("/", "layout");
  return {
    ok: true,
    locked: false,
    darkModeEnabled: Boolean(enabled),
  };
}

export async function startCheckout(
  planId: Exclude<PlanId, "starter">,
  interval: BillingInterval
): Promise<{ checkoutUrl: string | null; error: string | null }> {
  const { user } = await getUserProfile();
  if (!user) {
    return { checkoutUrl: null, error: "UNAUTHENTICATED" };
  }

  const priceId = getPriceId(planId, interval);
  if (!priceId) {
    return {
      checkoutUrl: null,
      error: `Missing Stripe Price ID for ${planId} (${interval}).`,
    };
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const checkoutUrl = await createStripeCheckout({
    priceId,
    userId: user.id,
    userEmail: user.email ?? "",
    successUrl: `${appUrl}/dashboard?checkout=success`,
    cancelUrl: `${appUrl}/pricing`,
  });

  return { checkoutUrl, error: null };
}
