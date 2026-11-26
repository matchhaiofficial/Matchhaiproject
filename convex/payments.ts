import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireCurrentUser } from "./authz";
import { assertKycFullyVerified } from "./kycGate";
import { checkedMinorUnits } from "./walletMoney";
import { assertSyntheticPaymentEnvironment, isSyntheticPaymentEnvironment,
  paymentIntentViewValidator, paymentPurposeValidator } from "./paymentModel";

function intentView(row: Doc<"paymentIntents">) {
  return { intentId: row._id, environment: row.environment, purpose: row.purpose,
    quote: row.quote, state: row.state, createdAt: row.createdAt };
}

function validatedSyntheticQuote(intent: Doc<"paymentIntents">) {
  const quote = intent.quote;
  const amount = quote.amountMinor / 100;
  if (intent.environment !== "synthetic" || intent.state !== "created" || intent.purpose.kind !== "wallet_topup"
    || quote.version !== 1 || quote.source !== "customer_topup" || quote.currency !== "PKR"
    || !Number.isSafeInteger(quote.amountMinor) || quote.amountMinor <= 0
    || checkedMinorUnits(amount) !== quote.amountMinor
    || intent.requestIdentity !== JSON.stringify([1, "synthetic", "wallet_topup", quote.amountMinor, "PKR"])) {
    throw new Error("Payment quote requires review.");
  }
  return { amount, amountMinor: quote.amountMinor, currency: quote.currency };
}

// Trusted synthetic adapter entrypoint only. This deliberately records simulated
// evidence, never provider verification. No public route calls it and no money moves.
export const recordMockReceipt = internalMutation({
  args: { attemptId: v.id("paymentTransactions") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), verification: v.literal("synthetic"), applicationState: v.literal("pending") }),
  handler: async (ctx, args) => {
    assertSyntheticPaymentEnvironment();
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.provider !== "mock" || attempt.environment !== "synthetic" || !attempt.paymentIntentId) {
      throw new Error("Synthetic payment attempt not found.");
    }
    const intent = await ctx.db.get(attempt.paymentIntentId);
    if (!intent || intent.userId !== attempt.userId || !(await ctx.db.get(attempt.userId))) throw new Error("Payment owner requires review.");
    const quote = validatedSyntheticQuote(intent);
    if (attempt.kind !== "wallet_topup" || attempt.amount !== quote.amount || attempt.amountMinor !== quote.amountMinor
      || attempt.currency !== quote.currency || attempt.orderRefNum !== `mock:${intent._id}`
      || typeof attempt.attemptRequestKey !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(attempt.attemptRequestKey)
      || attempt.checkoutToken !== undefined || attempt.appReturnUrl !== undefined) throw new Error("Payment attempt requires review.");
    const intentAttempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    const orderAttempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", attempt.orderRefNum)).take(2);
    if (intentAttempts.length !== 1 || intentAttempts[0]._id !== attempt._id
      || orderAttempts.length !== 1 || orderAttempts[0]._id !== attempt._id) throw new Error("Payment attempt identity requires review.");
    const reference = `synthetic:${attempt._id}`;
    const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2);
    const references = await ctx.db.query("paymentReceipts").withIndex("by_provider_and_environment_and_scope_and_reference",
      (q) => q.eq("provider", "mock").eq("environment", "synthetic").eq("scope", "synthetic_v1").eq("reference", reference)).take(2);
    if (receipts.length > 1) throw new Error("Payment receipt identity requires review.");
    if (receipts.length) {
      const receipt = receipts[0];
      if (references.length !== 1 || references[0]._id !== receipt._id || receipt.intentId !== intent._id
        || receipt.userId !== intent.userId || receipt.amountMinor !== quote.amountMinor || receipt.currency !== quote.currency
        || receipt.verification !== "synthetic" || receipt.applicationState !== "pending"
        || attempt.status !== "paid" || attempt.receiptId !== receipt._id || attempt.processedAt !== undefined) {
        throw new Error("Payment receipt conflicts with its stored identity or state.");
      }
      return { receiptId: receipt._id, verification: "synthetic" as const, applicationState: "pending" as const };
    }
    if (references.length || attempt.receiptId !== undefined || attempt.status !== "created" || attempt.processedAt !== undefined) {
      throw new Error("Payment receipt or attempt state requires review.");
    }
    const now = Date.now();
    const receiptId = await ctx.db.insert("paymentReceipts", { intentId: intent._id, attemptId: attempt._id, userId: intent.userId,
      provider: "mock", environment: "synthetic", scope: "synthetic_v1", reference, verification: "synthetic", outcome: "paid",
      currency: quote.currency, amountMinor: quote.amountMinor, applicationState: "pending", createdAt: now });
    await ctx.db.patch(attempt._id, { status: "paid", receiptId, updatedAt: now });
    await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
      actorKind: "synthetic_adapter", kind: "receipt_recorded", environment: "synthetic", createdAt: now });
    return { receiptId, verification: "synthetic" as const, applicationState: "pending" as const };
  },
});

// Constructor only: no simulated transport, paid receipt, scheduling or wallet effect.
// Keep internal until the complete synthetic lifecycle and native presentation exist.
export const beginMockAttempt = internalMutation({
  args: { intentId: v.id("paymentIntents"), requestKey: v.string() },
  returns: v.object({ attemptId: v.id("paymentTransactions"), environment: v.literal("synthetic"), status: v.literal("created") }),
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    assertSyntheticPaymentEnvironment();
    const user = await ctx.db.get("users", actor.user._id);
    if (!user) throw new Error("User profile not found.");
    assertKycFullyVerified(user);
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment attempt key.");
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.userId !== user._id) throw new Error("Payment intent not found.");
    const quote = validatedSyntheticQuote(intent);
    const amount = quote.amount;
    // The namespace is readable, but uniqueness is enforced by the indexed read
    // in the same transaction as insertion, across every provider.
    const orderRefNum = `mock:${intent._id}`;
    const attempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    const references = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum)).take(2);
    if (attempts.length > 1) throw new Error("Payment attempt identity requires review.");
    if (attempts.length) {
      const row = attempts[0];
      if (references.length !== 1 || references[0]._id !== row._id || row.provider !== "mock"
        || row.environment !== "synthetic" || row.userId !== user._id || row.kind !== "wallet_topup"
        || row.currency !== quote.currency || row.amountMinor !== quote.amountMinor || row.amount !== amount
        || row.attemptRequestKey !== args.requestKey || row.status !== "created" || row.processedAt !== undefined
        || row.checkoutToken !== undefined || row.appReturnUrl !== undefined) {
        throw new Error("Payment attempt conflicts with its stored identity or state.");
      }
      return { attemptId: row._id, environment: "synthetic" as const, status: "created" as const };
    }
    if (references.length) throw new Error("Payment order reference requires review.");
    const now = Date.now();
    const attemptId = await ctx.db.insert("paymentTransactions", {
      provider: "mock", paymentIntentId: intent._id, attemptRequestKey: args.requestKey,
      environment: "synthetic", kind: "wallet_topup", status: "created", userId: user._id,
      amount, amountMinor: quote.amountMinor, currency: quote.currency, orderRefNum, createdAt: now, updatedAt: now,
    });
    await ctx.db.insert("paymentEvents", { intentId: intent._id, actorId: user._id, kind: "attempt_created",
      attemptId, environment: "synthetic", createdAt: now });
    return { attemptId, environment: "synthetic" as const, status: "created" as const };
  },
});

export const getCapabilities = query({
  args: {},
  returns: v.object({ syntheticIntentCreation: v.boolean(), initiationAvailable: v.literal(false),
    unavailableReason: v.literal("payment_transport_not_implemented") }),
  handler: async () => ({ syntheticIntentCreation: isSyntheticPaymentEnvironment(process.env),
    initiationAvailable: false as const, unavailableReason: "payment_transport_not_implemented" as const }),
});

export const createIntent = mutation({
  args: { purpose: paymentPurposeValidator, amount: v.number(), currency: v.literal("PKR"), requestKey: v.string() },
  returns: paymentIntentViewValidator,
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    assertSyntheticPaymentEnvironment();
    const user = await ctx.db.get("users", actor.user._id);
    if (!user) throw new Error("User profile not found.");
    assertKycFullyVerified(user);
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment request key.");
    const amountMinor = checkedMinorUnits(args.amount);
    const requestIdentity = JSON.stringify([1, "synthetic", args.purpose.kind, amountMinor, args.currency]);
    const existing = await ctx.db.query("paymentIntents")
      .withIndex("by_userId_and_environment_and_requestKey", (q) => q.eq("userId", user._id)
        .eq("environment", "synthetic").eq("requestKey", args.requestKey)).take(2);
    if (existing.length > 1) throw new Error("Payment request identity requires review.");
    if (existing.length) {
      const row = existing[0];
      if (row.requestIdentity !== requestIdentity || row.quote.amountMinor !== amountMinor
        || row.quote.currency !== args.currency || row.quote.version !== 1 || row.purpose.kind !== args.purpose.kind) {
        throw new Error("Payment request key is already bound to different financial inputs.");
      }
      return intentView(row);
    }
    const now = Date.now();
    const intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "synthetic", purpose: args.purpose,
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor }, state: "created",
      requestKey: args.requestKey, requestIdentity, createdAt: now, updatedAt: now });
    await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "synthetic", createdAt: now });
    const row = await ctx.db.get(intentId);
    if (!row) throw new Error("Payment intent could not be read.");
    return intentView(row);
  },
});

export const getStatus = query({
  args: { intentId: v.id("paymentIntents") },
  returns: paymentIntentViewValidator,
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const row = await ctx.db.get(args.intentId);
    if (!row || row.userId !== actor.user._id) throw new Error("Payment intent not found.");
    return intentView(row);
  },
});

export const listMyHistory = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({ page: v.array(paymentIntentViewValidator), isDone: v.boolean(), continueCursor: v.string() }),
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    if (!Number.isSafeInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 50) {
      throw new Error("Payment history page size must be an integer from 1 to 50.");
    }
    const result = await ctx.db.query("paymentIntents")
      .withIndex("by_userId", (q) => q.eq("userId", actor.user._id))
      .order("desc").paginate(args.paginationOpts);
    return { page: result.page.map(intentView), isDone: result.isDone, continueCursor: result.continueCursor };
  },
});
