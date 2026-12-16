import { v, type Infer } from "convex/values";
import { configuredPayFastSandboxMerchantId } from "./payfastSandboxMerchant";
import { isIsolatedStatefulQaDeployment } from "./runtimeEnv";

// Purpose references are immutable server-owned identities. Amounts remain in
// the quote and are derived from the linked business record on the server.
export const paymentPurposeValidator = v.union(
  v.object({ kind: v.literal("wallet_topup") }),
  v.object({ kind: v.literal("booking_intent"), bookingIntentId: v.id("bookingIntents") }),
  v.object({ kind: v.literal("team_challenge_hold"), challengeId: v.id("teamChallenges"), side: v.union(v.literal("teamA"), v.literal("teamB")) }),
);
export const paymentQuoteValidator = v.union(
  v.object({ version: v.literal(1), source: v.literal("customer_topup"), currency: v.literal("PKR"), amountMinor: v.number() }),
  v.object({ version: v.literal(1), source: v.literal("booking_intent"), bookingIntentId: v.id("bookingIntents"),
    matchroomId: v.id("matchrooms"), currency: v.literal("PKR"), amountMinor: v.number() }),
  v.object({ version: v.literal(1), source: v.literal("team_challenge"), challengeId: v.id("teamChallenges"),
    side: v.union(v.literal("teamA"), v.literal("teamB")), currency: v.literal("PKR"), amountMinor: v.number() }),
);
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
  // Convex does not expose CONVEX_DEPLOYMENT inside hosted runtime functions.
  // Bind the UAT path to the exact built-in cloud/site origins instead of
  // treating a configurable MATCHHAI_ENV label as deployment identity.
  const isolatedHostedDevelopment = env.CONVEX_CLOUD_URL === "https://ardent-lynx-28.convex.cloud"
    && env.CONVEX_SITE_URL === "https://ardent-lynx-28.convex.site";
  const isolatedDeployment = isolatedHostedDevelopment || isIsolatedStatefulQaDeployment(env);
  return env.PAYFAST_HOSTED_CHECKOUT_ENABLED === "1"
    && env.PAYFAST_ENV === "sandbox"
    && ["test", "local", "dev", "development"].includes(environment)
    && isolatedDeployment
    && env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED !== "1"
    && env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED !== "1"
    && env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1"
    && env.MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED !== "1";
}

export function assertPayFastSandboxPreparationEnabled(env: Record<string, string | undefined> = process.env): void {
  if (!isPayFastSandboxPreparationEnabled(env)) {
    throw new Error("PayFast sandbox checkout preparation is unavailable in this isolated environment.");
  }
}

export function isPayFastSandboxIpnEnabled(env: Record<string, string | undefined>): boolean {
  const merchantId = configuredPayFastSandboxMerchantId(env);
  return isPayFastSandboxPreparationEnabled(env)
    && env.PAYFAST_IPN_SANDBOX_ENABLED === "1"
    && merchantId !== null
    && Boolean(env.PAYFAST_SANDBOX_SECURED_KEY);
}

export function assertPayFastSandboxIpnEnabled(env: Record<string, string | undefined> = process.env): void {
  if (!isPayFastSandboxIpnEnabled(env)) {
    throw new Error("PayFast sandbox IPN intake is unavailable in this isolated environment.");
  }
}

export function configuredMockScenario(env: Record<string, string | undefined>): Infer<typeof mockScenarioValidator> | null {
  switch (env.MATCHHAI_PAYMENT_MOCK_SCENARIO) {
    case "success": case "failure": case "pending": case "expired": return env.MATCHHAI_PAYMENT_MOCK_SCENARIO;
    default: return null;
  }
}
