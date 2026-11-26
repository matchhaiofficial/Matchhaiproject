import { v, type Infer } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { requireCurrentUser } from "./authz";
import { assertKycFullyVerified } from "./kycGate";
import { checkedMinorUnits } from "./walletMoney";
import { assertSyntheticPaymentEnvironment, isSyntheticPaymentEnvironment,
  paymentIntentViewValidator, paymentStatusViewValidator, paymentPurposeValidator } from "./paymentModel";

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

function receiptCreditMetadata(receipt: Doc<"paymentReceipts">, attempt: Doc<"paymentTransactions">) {
  return { source: "synthetic_payment", flow: "payment_receipt", provider: "mock", environment: "synthetic", verification: "synthetic",
    currency: "PKR", transactionId: String(attempt._id), orderRefNum: attempt.orderRefNum, paymentReceiptId: String(receipt._id),
    paymentIntentId: String(receipt.intentId), merchantConfigVersion: "synthetic_v1", paymentPurpose: "wallet_topup" };
}

async function appliedReceiptLedger(ctx: Pick<QueryCtx, "db">, receipt: Doc<"paymentReceipts">, attempt: Doc<"paymentTransactions">) {
  const rows = await ctx.db.query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", `payment-receipt:${receipt._id}`)).take(2);
  const row = rows[0];
  const expected = receiptCreditMetadata(receipt, attempt);
  const metadata = row?.metadata;
  if (rows.length !== 1 || row._id !== receipt.walletTransactionId || row.userId !== receipt.userId
    || row.type !== "deposit" || row.status !== "completed" || checkedMinorUnits(row.amount) !== receipt.amountMinor
    || !metadata || typeof metadata !== "object" || Array.isArray(metadata)
    || Object.entries(expected).some(([key, value]) => metadata[key] !== value)
    || !Number.isSafeInteger(receipt.appliedAt) || Number(receipt.appliedAt) <= 0 || attempt.processedAt !== receipt.appliedAt) {
    throw new Error("Applied payment receipt ledger requires review.");
  }
  return row;
}

async function syntheticAttemptEvidence(ctx: Pick<QueryCtx, "db">, attempt: Doc<"paymentTransactions"> | null) {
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
  const receipt = receipts[0] ?? null;
  if (receipt) {
    if (references.length !== 1 || references[0]._id !== receipt._id || receipt.intentId !== intent._id
      || receipt.userId !== intent.userId || receipt.amountMinor !== quote.amountMinor || receipt.currency !== quote.currency
      || receipt.verification !== "synthetic" || attempt.status !== "paid" || attempt.receiptId !== receipt._id
      || (receipt.applicationState === "pending" && (attempt.processedAt !== undefined || receipt.walletTransactionId !== undefined || receipt.appliedAt !== undefined))) {
      throw new Error("Payment receipt conflicts with its stored identity or state.");
    }
    if (receipt.applicationState === "applied") await appliedReceiptLedger(ctx, receipt, attempt);
  } else if (references.length || attempt.receiptId !== undefined || attempt.status !== "created" || attempt.processedAt !== undefined) {
    throw new Error("Payment receipt or attempt state requires review.");
  }
  return { attempt, intent, quote, reference, receipt };
}

export const applyMockReceipt = internalMutation({
  args: { receiptId: v.id("paymentReceipts") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.literal("applied"), walletTransactionId: v.id("walletTransactions") }),
  handler: async (ctx, args) => {
    assertSyntheticPaymentEnvironment();
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt) throw new Error("Synthetic payment receipt not found.");
    // Reuse the complete receipt/attempt/quote identity check inside this same
    // transaction. This entrypoint never accepts caller money or provider proof.
    const checked: { receiptId: typeof receipt._id; verification: "synthetic"; applicationState: "pending" | "applied" } =
      await ctx.runMutation(internal.payments.recordMockReceipt, { attemptId: receipt.attemptId });
    if (checked.receiptId !== receipt._id) throw new Error("Payment receipt identity requires review.");
    const attempt = await ctx.db.get(receipt.attemptId);
    if (!attempt) throw new Error("Payment attempt requires review.");
    if (receipt.applicationState === "applied") {
      const ledger = await appliedReceiptLedger(ctx, receipt, attempt);
      return { receiptId: receipt._id, applicationState: "applied" as const, walletTransactionId: ledger._id };
    }
    const reference = `payment-receipt:${receipt._id}`;
    const occupied = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).take(1);
    if (occupied.length) throw new Error("Unapplied payment receipt already has a ledger reference; review required.");
    const creditResult: { newBalance: number } = await ctx.runMutation(internal.wallet.addFunds, {
      userId: receipt.userId, amount: receipt.amountMinor / 100, reference, metadata: receiptCreditMetadata(receipt, attempt),
    });
    checkedMinorUnits(creditResult.newBalance, true);
    const ledger = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).unique();
    if (!ledger) throw new Error("Payment credit ledger could not be read.");
    const now = Date.now();
    await ctx.db.patch(receipt._id, { applicationState: "applied", walletTransactionId: ledger._id, appliedAt: now });
    await ctx.db.patch(attempt._id, { processedAt: now, updatedAt: now });
    await ctx.db.insert("paymentEvents", { intentId: receipt.intentId, attemptId: attempt._id, receiptId: receipt._id,
      walletTransactionId: ledger._id, actorKind: "synthetic_adapter", kind: "receipt_applied", environment: "synthetic", createdAt: now });
    return { receiptId: receipt._id, applicationState: "applied" as const, walletTransactionId: ledger._id };
  },
});

// Trusted synthetic adapter entrypoint only. This deliberately records simulated
// evidence, never provider verification. No public route calls it and no money moves.
export const recordMockReceipt = internalMutation({
  args: { attemptId: v.id("paymentTransactions") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), verification: v.literal("synthetic"), applicationState: v.union(v.literal("pending"), v.literal("applied")) }),
  handler: async (ctx, args) => {
    assertSyntheticPaymentEnvironment();
    const { attempt, intent, quote, reference, receipt } = await syntheticAttemptEvidence(ctx, await ctx.db.get(args.attemptId));
    if (receipt) {
      return { receiptId: receipt._id, verification: "synthetic" as const, applicationState: receipt.applicationState };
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
  returns: paymentStatusViewValidator,
  handler: async (ctx, args): Promise<Infer<typeof paymentStatusViewValidator>> => {
    const actor = await requireCurrentUser(ctx);
    const row = await ctx.db.get(args.intentId);
    if (!row || row.userId !== actor.user._id) throw new Error("Payment intent not found.");
    validatedSyntheticQuote(row);
    const attempts = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", row._id)).take(2);
    if (attempts.length > 1) throw new Error("Payment attempt identity requires review.");
    if (!attempts.length) return intentView(row);
    const { attempt, receipt } = await syntheticAttemptEvidence(ctx, attempts[0]);
    return { ...intentView(row), payment: { attemptId: attempt._id, provider: "mock" as const, environment: "synthetic" as const, simulation: true as const,
      paymentState: receipt ? "paid" as const : "created" as const,
      verificationState: receipt ? "synthetic" as const : "not_verified" as const,
      applicationState: receipt?.applicationState ?? "not_started" as const, fulfillmentState: "not_applicable" as const,
      successful: receipt?.applicationState === "applied", receiptId: receipt?._id ?? null, walletTransactionId: receipt?.walletTransactionId ?? null } };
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
