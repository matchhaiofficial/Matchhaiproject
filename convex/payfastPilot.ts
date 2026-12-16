import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

export const PAYFAST_PILOT_KEY = "founder_controlled_2026_v1" as const;
export const PAYFAST_PILOT_MAX_ATTEMPTS = 5;
export const PAYFAST_PILOT_MAX_TRANSACTION_MINOR = 10_000;
export const PAYFAST_PILOT_MAX_GROSS_MINOR = 50_000;

const PRODUCTION_CLOUD_URL = "https://graceful-ant-859.convex.cloud";
const PRODUCTION_SITE_URL = "https://graceful-ant-859.convex.site";

export type PayFastPilotEnvironment = Record<string, string | undefined>;

export function isPayFastPilotProductionDeployment(env: PayFastPilotEnvironment): boolean {
  return env.MATCHHAI_ENV === "production"
    && env.PAYFAST_ENV === "production"
    && env.CONVEX_CLOUD_URL === PRODUCTION_CLOUD_URL
    && env.CONVEX_SITE_URL === PRODUCTION_SITE_URL;
}

export function isPayFastPilotInitiationEnabled(env: PayFastPilotEnvironment): boolean {
  return isPayFastPilotProductionDeployment(env)
    && env.PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED === "1"
    && env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED === "1"
    && env.PAYFAST_PRODUCTION_ENABLED === "1"
    && env.PAYFAST_PRODUCTION_PILOT_ENABLED === "1"
    && env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED === "1"
    && env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED === "1"
    && env.PAYFAST_PRODUCTION_IPN_ENABLED === "1"
    && env.PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED === "0";
}

function parseAllowlist(value: string | undefined): Set<string> {
  return new Set((value || "").split(",").map((entry) => entry.trim()).filter(Boolean));
}

function validatePilotQuote(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0
    || amountMinor > PAYFAST_PILOT_MAX_TRANSACTION_MINOR) {
    throw new Error("PayFast pilot transaction exceeds its approved limit.");
  }
}

function allowInitiation(env: PayFastPilotEnvironment): void {
  if (!isPayFastPilotInitiationEnabled(env)) {
    throw new Error("PayFast production initiation is disabled or outside the approved pilot deployment.");
  }
}

/** Reserve a budget slot in the same mutation that creates its production payment attempt. */
export async function reserveProductionPilotPayment(ctx: MutationCtx, args: {
  requestKey: string; providerAttemptId: string; payerUserId: Doc<"users">["_id"]; venueId: Doc<"zones">["_id"];
  amountMinor: number; intentId: Doc<"paymentIntents">["_id"]; paymentAttemptId: Doc<"paymentTransactions">["_id"];
}) {
  allowInitiation(process.env);
  validatePilotQuote(args.amountMinor);
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(args.requestKey) || !/^[A-Za-z0-9_-]{1,128}$/.test(args.providerAttemptId)) {
    throw new Error("PayFast pilot attempt identity is invalid.");
  }
  const payerAllowlist = parseAllowlist(process.env.PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST);
  const venueAllowlist = parseAllowlist(process.env.PAYFAST_PRODUCTION_VENUE_ALLOWLIST);
  if (!payerAllowlist.has(String(args.payerUserId)) || !venueAllowlist.has(String(args.venueId))) {
    throw new Error("PayFast pilot payer or venue is not explicitly approved.");
  }
  const [payer, venue, walletHistory, attempts, intents] = await Promise.all([
    ctx.db.get(args.payerUserId), ctx.db.get(args.venueId),
    ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", args.payerUserId)).take(1),
    ctx.db.query("paymentTransactions").withIndex("by_userId", (q) => q.eq("userId", args.payerUserId)).take(3),
    ctx.db.query("paymentIntents").withIndex("by_userId", (q) => q.eq("userId", args.payerUserId)).take(3),
  ]);
  if (!payer || payer.accountType !== "player" || payer.isDemo === true || Number(payer.walletBalance || 0) !== 0
    || Number(payer.walletHeldBalance || 0) !== 0 || !venue || walletHistory.length
    || attempts.some((row) => row._id !== args.paymentAttemptId) || intents.some((row) => row._id !== args.intentId)
    || attempts.filter((row) => row._id === args.paymentAttemptId).length !== 1
    || intents.filter((row) => row._id === args.intentId).length !== 1) {
    throw new Error("PayFast pilot requires a clean, zero-balance dedicated payer, approved venue and single linked payment.");
  }
  const existingRows = await ctx.db.query("payfastPilotAttempts")
    .withIndex("by_pilotKey_and_requestKey", (q) => q.eq("pilotKey", PAYFAST_PILOT_KEY).eq("requestKey", args.requestKey)).take(2);
  if (existingRows.length > 1) throw new Error("PayFast pilot request identity is ambiguous.");
  if (existingRows.length) {
    const row = existingRows[0];
    if (row.providerAttemptId !== args.providerAttemptId || row.payerUserId !== args.payerUserId || row.venueId !== args.venueId
      || row.amountMinor !== args.amountMinor || row.intentId !== args.intentId || row.paymentAttemptId !== args.paymentAttemptId) {
      throw new Error("PayFast pilot request key was reused with different payment details.");
    }
    const budget = await getBudget(ctx);
    return { attemptId: row._id, reused: true, attemptsReserved: budget.attemptsReserved, grossReservedMinor: budget.grossReservedMinor };
  }
  const duplicateProvider = await ctx.db.query("payfastPilotAttempts").withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", args.providerAttemptId)).take(1);
  if (duplicateProvider.length) throw new Error("PayFast pilot provider attempt identity is already reserved.");
  const budget = await getBudget(ctx);
  if (!budget.initiationEnabled || budget.attemptsReserved >= PAYFAST_PILOT_MAX_ATTEMPTS
    || budget.grossReservedMinor + args.amountMinor > PAYFAST_PILOT_MAX_GROSS_MINOR) {
    throw new Error("PayFast pilot attempt or cumulative budget limit has been reached.");
  }
  const now = Date.now();
  const attemptId = await ctx.db.insert("payfastPilotAttempts", { pilotKey: PAYFAST_PILOT_KEY, requestKey: args.requestKey,
    providerAttemptId: args.providerAttemptId, intentId: args.intentId, paymentAttemptId: args.paymentAttemptId,
    payerUserId: args.payerUserId, venueId: args.venueId, amountMinor: args.amountMinor, state: "reserved", createdAt: now, updatedAt: now });
  await ctx.db.patch(budget._id, { attemptsReserved: budget.attemptsReserved + 1,
    grossReservedMinor: budget.grossReservedMinor + args.amountMinor, updatedAt: now });
  return { attemptId, reused: false, attemptsReserved: budget.attemptsReserved + 1,
    grossReservedMinor: budget.grossReservedMinor + args.amountMinor };
}

export const reserveProductionPilotAttempt = internalMutation({
  args: {
    requestKey: v.string(),
    providerAttemptId: v.string(),
    payerUserId: v.id("users"),
    venueId: v.id("zones"),
    amountMinor: v.number(),
  },
  returns: v.object({ attemptId: v.id("payfastPilotAttempts"), reused: v.boolean(),
    attemptsReserved: v.number(), grossReservedMinor: v.number() }),
  handler: async (ctx, args) => {
    allowInitiation(process.env);
    validatePilotQuote(args.amountMinor);
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(args.requestKey)
      || !/^[A-Za-z0-9_-]{1,128}$/.test(args.providerAttemptId)) {
      throw new Error("PayFast pilot attempt identity is invalid.");
    }

    const payerAllowlist = parseAllowlist(process.env.PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST);
    const venueAllowlist = parseAllowlist(process.env.PAYFAST_PRODUCTION_VENUE_ALLOWLIST);
    if (!payerAllowlist.has(String(args.payerUserId)) || !venueAllowlist.has(String(args.venueId))) {
      throw new Error("PayFast pilot payer or venue is not explicitly approved.");
    }
    const payer = await ctx.db.get(args.payerUserId);
    const venue = await ctx.db.get(args.venueId);
    if (!payer || payer.accountType !== "player" || payer.isDemo === true
      || Number(payer.walletBalance || 0) !== 0 || Number(payer.walletHeldBalance || 0) !== 0
      || !venue) {
      throw new Error("PayFast pilot requires a dedicated zero-balance payer and an approved venue.");
    }
    const priorWalletHistory = await ctx.db.query("walletTransactions")
      .withIndex("by_userId", (q) => q.eq("userId", payer._id)).take(1);
    if (priorWalletHistory.length) {
      throw new Error("PayFast pilot payer has existing wallet history and requires a clean dedicated account.");
    }
    const [priorPaymentAttempts, priorPaymentIntents] = await Promise.all([
      ctx.db.query("paymentTransactions").withIndex("by_userId", (q) => q.eq("userId", payer._id)).take(1),
      ctx.db.query("paymentIntents").withIndex("by_userId", (q) => q.eq("userId", payer._id)).take(1),
    ]);
    if (priorPaymentAttempts.length || priorPaymentIntents.length) {
      throw new Error("PayFast pilot payer has prior payment history and requires a clean dedicated account.");
    }

    const prior = await ctx.db.query("payfastPilotAttempts")
      .withIndex("by_pilotKey_and_requestKey", (q) => q.eq("pilotKey", PAYFAST_PILOT_KEY).eq("requestKey", args.requestKey))
      .take(2);
    if (prior.length > 1) throw new Error("PayFast pilot request identity is ambiguous.");
    if (prior.length === 1) {
      const row = prior[0];
      if (row.providerAttemptId !== args.providerAttemptId || row.payerUserId !== args.payerUserId
        || row.venueId !== args.venueId || row.amountMinor !== args.amountMinor) {
        throw new Error("PayFast pilot request key was reused with different payment details.");
      }
      const budget = await getBudget(ctx);
      return { attemptId: row._id, reused: true, attemptsReserved: budget.attemptsReserved,
        grossReservedMinor: budget.grossReservedMinor };
    }

    const providerIdentityMatches = await ctx.db.query("payfastPilotAttempts")
      .withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", args.providerAttemptId)).take(2);
    if (providerIdentityMatches.length) {
      throw new Error("PayFast pilot provider attempt identity is already reserved.");
    }

    const budget = await getBudget(ctx);
    if (!budget.initiationEnabled) throw new Error("PayFast pilot initiation kill switch is off.");
    if (budget.attemptsReserved >= PAYFAST_PILOT_MAX_ATTEMPTS
      || budget.grossReservedMinor + args.amountMinor > PAYFAST_PILOT_MAX_GROSS_MINOR) {
      throw new Error("PayFast pilot attempt or cumulative budget limit has been reached.");
    }
    const now = Date.now();
    const attemptId = await ctx.db.insert("payfastPilotAttempts", {
      pilotKey: PAYFAST_PILOT_KEY, requestKey: args.requestKey, providerAttemptId: args.providerAttemptId,
      payerUserId: payer._id, venueId: venue._id, amountMinor: args.amountMinor, state: "reserved",
      createdAt: now, updatedAt: now,
    });
    await ctx.db.patch(budget._id, { attemptsReserved: budget.attemptsReserved + 1,
      grossReservedMinor: budget.grossReservedMinor + args.amountMinor, updatedAt: now });
    return { attemptId, reused: false, attemptsReserved: budget.attemptsReserved + 1,
      grossReservedMinor: budget.grossReservedMinor + args.amountMinor };
  },
});

async function getBudget(ctx: { db: any }): Promise<Doc<"payfastPilotBudgets">> {
  const rows = await ctx.db.query("payfastPilotBudgets")
    .withIndex("by_pilotKey", (q: any) => q.eq("pilotKey", PAYFAST_PILOT_KEY)).take(2);
  if (rows.length > 1) throw new Error("PayFast pilot budget state is ambiguous.");
  if (rows.length === 1) return rows[0];
  const now = Date.now();
  const id = await ctx.db.insert("payfastPilotBudgets", { pilotKey: PAYFAST_PILOT_KEY,
    attemptsReserved: 0, grossReservedMinor: 0, initiationEnabled: false, createdAt: now, updatedAt: now });
  const budget = await ctx.db.get(id);
  if (!budget) throw new Error("PayFast pilot budget could not be initialized.");
  return budget;
}

const pilotState = v.union(v.literal("reserved"), v.literal("submitted"), v.literal("pending"),
  v.literal("paid"), v.literal("failed"), v.literal("cancelled"), v.literal("unknown"), v.literal("needs_review"));

function allowedCallbackTransition(from: Doc<"payfastPilotAttempts">["state"], to: Doc<"payfastPilotAttempts">["state"]): boolean {
  if (from === to) return true;
  if (from === "needs_review") return false;
  if (to === "needs_review") return true;
  if (from === "paid" || from === "failed" || from === "cancelled") return false;
  if (from === "reserved") return to !== "reserved";
  if (from === "submitted") return to === "pending" || to === "paid" || to === "failed"
    || to === "cancelled" || to === "unknown";
  if (from === "pending") return to === "paid" || to === "failed" || to === "cancelled" || to === "unknown";
  if (from === "unknown") return to === "pending" || to === "paid" || to === "failed"
    || to === "cancelled";
  return false;
}

/** Callback recovery intentionally ignores the initiation kill switch. */
export const recordProductionPilotOutcome = internalMutation({
  args: { providerAttemptId: v.string(), state: pilotState },
  returns: v.object({ recorded: v.boolean(), state: pilotState }),
  handler: async (ctx, args) => {
    if (!isPayFastPilotProductionDeployment(process.env)) {
      throw new Error("PayFast pilot callback state is unavailable outside the production deployment.");
    }
    const matches = await ctx.db.query("payfastPilotAttempts")
      .withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", args.providerAttemptId)).take(2);
    if (matches.length !== 1) throw new Error("PayFast pilot attempt is missing or ambiguous.");
    const row = matches[0];
    if (!allowedCallbackTransition(row.state, args.state)) {
      await ctx.db.patch(row._id, { state: "needs_review", updatedAt: Date.now() });
      return { recorded: false, state: "needs_review" as const };
    }
    if (row.state !== args.state) await ctx.db.patch(row._id, { state: args.state, updatedAt: Date.now() });
    return { recorded: true, state: args.state };
  },
});

/** Explicit administrative kill switch; callbacks remain independently writable. */
export const setProductionPilotInitiationEnabled = internalMutation({
  args: { enabled: v.boolean() }, returns: v.null(),
  handler: async (ctx, args) => {
    if (!isPayFastPilotProductionDeployment(process.env)) {
      throw new Error("PayFast pilot controls are unavailable outside the production deployment.");
    }
    const budget = await getBudget(ctx);
    await ctx.db.patch(budget._id, { initiationEnabled: args.enabled, updatedAt: Date.now() });
    return null;
  },
});
