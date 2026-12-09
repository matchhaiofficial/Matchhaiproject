import { v, type Infer } from "convex/values";
import { isIsolatedStatefulQaDeployment } from "./runtimeEnv";

// Extend purpose structures only as each server-authoritative journey is integrated.
export const paymentPurposeValidator = v.object({ kind: v.literal("wallet_topup") });
export const paymentQuoteValidator = v.object({
  version: v.literal(1), source: v.literal("customer_topup"), currency: v.literal("PKR"), amountMinor: v.number(),
});
export const mockScenarioValidator = v.union(v.literal("success"), v.literal("failure"), v.literal("pending"), v.literal("expired"));
export const mockPaymentStateValidator = v.union(v.literal("created"), v.literal("pending"), v.literal("paid"),
  v.literal("failed"), v.literal("expired"), v.literal("cancelled"));
export const paymentIntentViewValidator = v.object({
  intentId: v.id("paymentIntents"), environment: v.literal("synthetic"), purpose: paymentPurposeValidator,
  quote: paymentQuoteValidator, state: v.literal("created"), createdAt: v.number(),
});
export const payFastSandboxIntentViewValidator = v.object({
  intentId: v.id("paymentIntents"), environment: v.literal("sandbox"), purpose: paymentPurposeValidator,
  quote: paymentQuoteValidator, state: v.literal("created"), createdAt: v.number(),
});
export const paymentStatusViewValidator = v.object({
  ...paymentIntentViewValidator.fields,
  payment: v.optional(v.object({
    attemptId: v.id("paymentTransactions"), provider: v.literal("mock"), environment: v.literal("synthetic"), simulation: v.literal(true),
    paymentState: mockPaymentStateValidator,
    verificationState: v.union(v.literal("not_verified"), v.literal("synthetic")),
    applicationState: v.union(v.literal("not_started"), v.literal("pending"), v.literal("applied")),
    fulfillmentState: v.literal("not_applicable"), successful: v.boolean(),
    receiptId: v.union(v.id("paymentReceipts"), v.null()), walletTransactionId: v.union(v.id("walletTransactions"), v.null()),
  })),
});

export function isSyntheticPaymentEnvironment(env: Record<string, string | undefined>): boolean {
  const environment = String(env.MATCHHAI_ENV || "").trim().toLowerCase();
  const deployment = String(env.CONVEX_DEPLOYMENT || "").trim();
  const isolatedDeployment = /^dev:[A-Za-z0-9_-]+$/.test(deployment)
    || isIsolatedStatefulQaDeployment(env);
  return env.MATCHHAI_PAYMENT_MOCK_ENABLED === "1"
    && env.MATCHHAI_SYNTHETIC_PAYMENT_DATA === "1"
    && env.MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED !== "1"
    && ["test", "local", "dev", "development"].includes(environment)
    && isolatedDeployment;
}

export function assertSyntheticPaymentEnvironment(): void {
  if (!isSyntheticPaymentEnvironment(process.env)) throw new Error("Synthetic payment intents are unavailable in this environment.");
}

export function isPayFastSandboxPreparationEnabled(env: Record<string, string | undefined>): boolean {
  const environment = String(env.MATCHHAI_ENV || "").trim().toLowerCase();
  const deployment = String(env.CONVEX_DEPLOYMENT || "").trim();
  const isolatedDeployment = /^dev:[A-Za-z0-9_-]+$/.test(deployment)
    || isIsolatedStatefulQaDeployment(env);
  return env.PAYFAST_HOSTED_CHECKOUT_ENABLED === "1"
    && env.PAYFAST_ENV === "sandbox"
    && ["test", "local", "dev", "development"].includes(environment)
    && isolatedDeployment
    && env.MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED !== "1";
}

export function assertPayFastSandboxPreparationEnabled(env: Record<string, string | undefined> = process.env): void {
  if (!isPayFastSandboxPreparationEnabled(env)) {
    throw new Error("PayFast sandbox checkout preparation is unavailable in this isolated environment.");
  }
}

export function configuredMockScenario(env: Record<string, string | undefined>): Infer<typeof mockScenarioValidator> | null {
  switch (env.MATCHHAI_PAYMENT_MOCK_SCENARIO) {
    case "success": case "failure": case "pending": case "expired": return env.MATCHHAI_PAYMENT_MOCK_SCENARIO;
    default: return null;
  }
}
