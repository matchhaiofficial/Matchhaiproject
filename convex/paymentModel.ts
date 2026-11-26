import { v } from "convex/values";

// Extend purpose structures only as each server-authoritative journey is integrated.
export const paymentPurposeValidator = v.object({ kind: v.literal("wallet_topup") });
export const paymentQuoteValidator = v.object({
  version: v.literal(1), source: v.literal("customer_topup"), currency: v.literal("PKR"), amountMinor: v.number(),
});
export const paymentIntentViewValidator = v.object({
  intentId: v.id("paymentIntents"), environment: v.literal("synthetic"), purpose: paymentPurposeValidator,
  quote: paymentQuoteValidator, state: v.literal("created"), createdAt: v.number(),
});

export function isSyntheticPaymentEnvironment(env: Record<string, string | undefined>): boolean {
  return env.MATCHHAI_PAYMENT_MOCK_ENABLED === "1"
    && env.MATCHHAI_SYNTHETIC_PAYMENT_DATA === "1"
    && env.MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED !== "1"
    && ["test", "local", "dev", "development"].includes(String(env.MATCHHAI_ENV || "").trim().toLowerCase())
    && /^dev:[A-Za-z0-9_-]+$/.test(String(env.CONVEX_DEPLOYMENT || "").trim());
}

export function assertSyntheticPaymentEnvironment(): void {
  if (!isSyntheticPaymentEnvironment(process.env)) throw new Error("Synthetic payment intents are unavailable in this environment.");
}
