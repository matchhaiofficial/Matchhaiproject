import { v, type Infer } from "convex/values";
import { getFunctionName, paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireCurrentUser } from "./authz";
import { assertKycFullyVerified } from "./kycGate";
import { checkedMinorUnits } from "./walletMoney";
import { assertSyntheticPaymentEnvironment, isSyntheticPaymentEnvironment, configuredMockScenario,
  assertPayFastSandboxPreparationEnabled, paymentIntentViewValidator, payFastSandboxIntentViewValidator,
  paymentStatusViewValidator, paymentPurposeValidator, mockScenarioValidator, mockPaymentStateValidator } from "./paymentModel";

// Deterministic simulator timings/budget only; these define no provider SLA.
const MOCK_PROMPT_DELAY_MS = 500;
const MOCK_LIFETIME_MS = 10000;
const MOCK_MAX_RECOVERIES = 2;
type MockState = Infer<typeof mockPaymentStateValidator>;
type MockStartResult = { attemptId: Id<"paymentTransactions">; status: MockState };

function scheduledFunctionNamesMatch(actual: string, expected: string): boolean {
  const normalize = (name: string) => name.replace(/\.js:/g, ":");
  return normalize(actual) === normalize(expected);
}

function mockState(status: Doc<"paymentTransactions">["status"]): MockState {
  switch (status) {
    case "created": case "pending": case "paid": case "failed": case "expired": case "cancelled": return status;
    default: throw new Error("Synthetic payment state requires review.");
  }
}

function checkedMockLifecycle(attempt: Doc<"paymentTransactions">) {
  const generation = attempt.mockGeneration;
  const deadline = attempt.mockDeadline;
  const recoveries = attempt.mockRecoveryCount;
  if (!attempt.mockScenario || typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 1 || generation >= Number.MAX_SAFE_INTEGER
    || typeof deadline !== "number" || !Number.isSafeInteger(deadline) || deadline <= attempt.createdAt
    || typeof recoveries !== "number" || !Number.isSafeInteger(recoveries) || recoveries < 0 || recoveries > MOCK_MAX_RECOVERIES) {
    throw new Error("Synthetic lifecycle history requires review.");
  }
  return { generation, deadline, recoveries };
}

async function scheduleMockApplication(ctx: MutationCtx, attemptId: Id<"paymentTransactions">, receiptId: Id<"paymentReceipts">) {
  const jobId = await ctx.scheduler.runAfter(0, internal.payments.applyMockReceipt, { receiptId });
  await ctx.db.patch(attemptId, { mockJobId: jobId, mockPhase: "apply", updatedAt: Date.now() });
}

async function checkedMockJob(ctx: Pick<QueryCtx, "db">, attempt: Doc<"paymentTransactions">) {
  if (!attempt.mockJobId) return null;
  const job = await ctx.db.system.get(attempt.mockJobId);
  if (!job) return null;
  const phase = attempt.mockPhase;
  const expected = phase === "apply"
    ? { receiptId: attempt.receiptId }
    : { attemptId: attempt._id, generation: attempt.mockGeneration, phase };
  const args = job.args[0];
  const name = getFunctionName(phase === "apply" ? internal.payments.applyMockReceipt : internal.payments.runMockSimulation);
  if (!phase || (phase === "apply" && !attempt.receiptId) || !scheduledFunctionNamesMatch(job.name, name) || job.args.length !== 1
    || !args || typeof args !== "object" || Array.isArray(args)
    || Object.keys(args).length !== Object.keys(expected).length
    || Object.entries(expected).some(([key, value]) => value === undefined || args[key] !== value)) {
    throw new Error("Synthetic schedule identity requires review.");
  }
  return job;
}

export const startMockSimulation = internalMutation({
  args: { intentId: v.id("paymentIntents"), requestKey: v.string(), scenario: mockScenarioValidator },
  returns: v.object({ attemptId: v.id("paymentTransactions"), status: mockPaymentStateValidator }),
  handler: async (ctx, args): Promise<MockStartResult> => {
    const actor = await requireCurrentUser(ctx);
    assertSyntheticPaymentEnvironment();
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.userId !== actor.user._id) throw new Error("Payment intent not found.");
    validatedSyntheticQuote(intent);
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment attempt key.");
    const rows = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    if (rows.length > 1) throw new Error("Payment attempt identity requires review.");
    let attempt = rows[0];
    if (!attempt) {
      const created: { attemptId: Id<"paymentTransactions">; environment: "synthetic"; status: "created" } =
        await ctx.runMutation(internal.payments.beginMockAttempt, { intentId: intent._id, requestKey: args.requestKey });
      const stored = await ctx.db.get(created.attemptId);
      if (!stored) throw new Error("Synthetic payment attempt not found.");
      attempt = stored;
    }
    const evidence = await syntheticAttemptEvidence(ctx, attempt);
    if (attempt.attemptRequestKey !== args.requestKey || (attempt.mockScenario !== undefined && attempt.mockScenario !== args.scenario)) {
      throw new Error("Synthetic attempt request conflicts with its stored identity.");
    }
    if (evidence.receipt?.applicationState === "applied" || ["failed", "expired", "cancelled"].includes(attempt.status)) {
      return { attemptId: attempt._id, status: mockState(attempt.status) };
    }
    if (!evidence.receipt) {
      const user = await ctx.db.get(intent.userId);
      if (!user) throw new Error("Payment owner requires review.");
      assertKycFullyVerified(user);
    }
    let generation = 1;
    let recoveries = 0;
    let deadline = Date.now() + MOCK_LIFETIME_MS;
    if (attempt.mockScenario !== undefined) {
      const lifecycle = checkedMockLifecycle(attempt);
      const job = await checkedMockJob(ctx, attempt);
      if (job && (job.state.kind === "pending" || job.state.kind === "inProgress")) return { attemptId: attempt._id, status: mockState(attempt.status) };
      if (!evidence.receipt && Date.now() >= lifecycle.deadline) {
        await finishMockSimulation(ctx, attempt, "expired");
        return { attemptId: attempt._id, status: "expired" };
      }
      if (lifecycle.recoveries >= MOCK_MAX_RECOVERIES) throw new Error("Synthetic recovery budget requires review.");
      generation = lifecycle.generation + 1;
      recoveries = lifecycle.recoveries + 1;
      deadline = lifecycle.deadline;
    } else if (attempt.status !== "created" && !evidence.receipt) {
      throw new Error("Synthetic lifecycle history requires review.");
    } else if ([attempt.mockJobId, attempt.mockPhase, attempt.mockGeneration, attempt.mockDeadline, attempt.mockRecoveryCount].some((value) => value !== undefined)) {
      throw new Error("Synthetic lifecycle history requires review.");
    }
    await ctx.db.patch(attempt._id, { mockScenario: args.scenario, mockGeneration: generation, mockDeadline: deadline, mockRecoveryCount: recoveries,
      status: evidence.receipt ? "paid" : "pending", updatedAt: Date.now() });
    if (evidence.receipt) {
      await scheduleMockApplication(ctx, attempt._id, evidence.receipt._id);
    } else {
      const phase = attempt.mockPhase === "expire" ? "expire" as const : "complete" as const;
      const dueAt = phase === "expire" ? deadline : Math.min(Date.now() + MOCK_PROMPT_DELAY_MS, deadline);
      const jobId = await ctx.scheduler.runAt(dueAt, internal.payments.runMockSimulation, { attemptId: attempt._id, generation, phase });
      await ctx.db.patch(attempt._id, { mockJobId: jobId, mockPhase: phase });
    }
    if (attempt.mockScenario === undefined) await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id,
      actorId: intent.userId, actorKind: "user", kind: "simulation_started", environment: "synthetic", createdAt: Date.now() });
    return { attemptId: attempt._id, status: evidence.receipt ? "paid" : "pending" };
  },
});

async function finishMockSimulation(ctx: MutationCtx, attempt: Doc<"paymentTransactions">, status: "failed" | "expired" | "cancelled", actorId?: Id<"users">) {
  if (!attempt.paymentIntentId) throw new Error("Synthetic payment intent requires review.");
  await ctx.db.patch(attempt._id, { status, mockJobId: undefined, mockPhase: undefined, updatedAt: Date.now() });
  await ctx.db.insert("paymentEvents", { intentId: attempt.paymentIntentId, attemptId: attempt._id, actorId,
    actorKind: actorId ? "user" : "synthetic_adapter", kind: "simulation_finished", simulationOutcome: status, environment: "synthetic", createdAt: Date.now() });
}

export const runMockSimulation = internalMutation({
  args: { attemptId: v.id("paymentTransactions"), generation: v.number(), phase: v.union(v.literal("complete"), v.literal("expire")) },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    if (!isSyntheticPaymentEnvironment(process.env)) return "disabled";
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.provider !== "mock" || attempt.environment !== "synthetic" || attempt.status !== "pending"
      || attempt.mockGeneration !== args.generation || attempt.mockPhase !== args.phase) return "ignored";
    const lifecycle = checkedMockLifecycle(attempt);
    const { intent } = await syntheticAttemptEvidence(ctx, attempt);
    await checkedMockJob(ctx, attempt);
    if (args.phase === "expire" && Date.now() < lifecycle.deadline) return "ignored";
    if (Date.now() >= lifecycle.deadline || attempt.mockScenario === "expired") {
      await finishMockSimulation(ctx, attempt, "expired");
      return "expired";
    }
    if (attempt.mockScenario === "failure") {
      await finishMockSimulation(ctx, attempt, "failed");
      return "failed";
    }
    if (attempt.mockScenario === "pending") {
      const jobId = await ctx.scheduler.runAt(lifecycle.deadline, internal.payments.runMockSimulation, { attemptId: attempt._id, generation: args.generation, phase: "expire" });
      await ctx.db.patch(attempt._id, { mockJobId: jobId, mockPhase: "expire", updatedAt: Date.now() });
      await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, actorKind: "synthetic_adapter",
        kind: "simulation_pending", environment: "synthetic", createdAt: Date.now() });
      return "pending";
    }
    const receipt: { receiptId: Id<"paymentReceipts">; verification: "synthetic"; applicationState: "pending" | "applied" } =
      await ctx.runMutation(internal.payments.recordMockReceipt, { attemptId: attempt._id });
    await scheduleMockApplication(ctx, attempt._id, receipt.receiptId);
    return "received";
  },
});

export const cancelMockSimulation = internalMutation({
  args: { intentId: v.id("paymentIntents") },
  returns: v.union(v.null(), v.object({ attemptId: v.id("paymentTransactions"), status: mockPaymentStateValidator })),
  handler: async (ctx, args): Promise<MockStartResult | null> => {
    const actor = await requireCurrentUser(ctx);
    assertSyntheticPaymentEnvironment();
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.userId !== actor.user._id) throw new Error("Payment intent not found.");
    const rows = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    if (rows.length > 1) throw new Error("Payment attempt identity requires review.");
    if (!rows.length) return null;
    const attempt = rows[0];
    const { receipt } = await syntheticAttemptEvidence(ctx, attempt);
    if (receipt || ["failed", "expired", "cancelled"].includes(attempt.status)) return { attemptId: attempt._id, status: mockState(attempt.status) };
    const job = await checkedMockJob(ctx, attempt);
    if (job && (job.state.kind === "pending" || job.state.kind === "inProgress")) await ctx.scheduler.cancel(job._id);
    await finishMockSimulation(ctx, attempt, "cancelled", intent.userId);
    return { attemptId: attempt._id, status: "cancelled" };
  },
});

function intentView(row: Doc<"paymentIntents">) {
  if (row.environment !== "synthetic") throw new Error("Payment intent is not available through the synthetic interface.");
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
  } else if (references.length || attempt.receiptId !== undefined || !["created", "pending", "failed", "expired", "cancelled"].includes(attempt.status) || attempt.processedAt !== undefined) {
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
    await ctx.db.patch(attempt._id, { processedAt: now, mockJobId: undefined, mockPhase: undefined, updatedAt: now });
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
    if (attempt.status !== "created" && attempt.status !== "pending") throw new Error("Payment receipt or attempt state requires review.");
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
  returns: v.object({ syntheticIntentCreation: v.boolean(), initiationAvailable: v.boolean(),
    unavailableReason: v.union(v.null(), v.literal("payment_simulation_unavailable")) }),
  handler: async () => {
    const enabled = isSyntheticPaymentEnvironment(process.env);
    const available = enabled && configuredMockScenario(process.env) !== null;
    return { syntheticIntentCreation: enabled, initiationAvailable: available,
      unavailableReason: available ? null : "payment_simulation_unavailable" as const };
  },
});

// The customer cannot select a provider, scenario, amount or paid outcome here.
// Existing attempts recover their immutable server-selected scenario even after
// configuration changes; a new attempt requires explicit simulator configuration.
export const initiate = mutation({
  args: { intentId: v.id("paymentIntents") },
  returns: v.object({ attemptId: v.id("paymentTransactions"), status: mockPaymentStateValidator }),
  handler: async (ctx, args): Promise<MockStartResult> => {
    const actor = await requireCurrentUser(ctx);
    assertSyntheticPaymentEnvironment();
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.userId !== actor.user._id) throw new Error("Payment intent not found.");
    const attempts = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    if (attempts.length > 1) throw new Error("Payment attempt identity requires review.");
    const scenario = attempts[0]?.mockScenario ?? configuredMockScenario(process.env);
    if (!scenario) throw new Error("Payment simulation is unavailable.");
    return await ctx.runMutation(internal.payments.startMockSimulation, { intentId: intent._id, requestKey: `native:${intent._id}`, scenario });
  },
});

export const requestCancellation = mutation({
  args: { intentId: v.id("paymentIntents") },
  returns: v.union(v.null(), v.object({ attemptId: v.id("paymentTransactions"), status: mockPaymentStateValidator })),
  handler: async (ctx, args): Promise<MockStartResult | null> => await ctx.runMutation(internal.payments.cancelMockSimulation, args),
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

// Internal-only preparation. No client can select the provider/environment or
// invoke this mutation directly; no network request or financial write occurs.
export const createPayFastSandboxIntent = internalMutation({
  args: { purpose: paymentPurposeValidator, amount: v.number(), currency: v.literal("PKR"), requestKey: v.string() },
  returns: payFastSandboxIntentViewValidator,
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    if (!user) throw new Error("User profile not found.");
    assertKycFullyVerified(user);
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment request key.");
    const amountMinor = checkedMinorUnits(args.amount);
    const requestIdentity = JSON.stringify([1, "payfast", "sandbox", args.purpose.kind, amountMinor, args.currency]);
    const existing = await ctx.db.query("paymentIntents")
      .withIndex("by_userId_and_environment_and_requestKey", (q) => q.eq("userId", user._id)
        .eq("environment", "sandbox").eq("requestKey", args.requestKey)).take(2);
    if (existing.length > 1) throw new Error("PayFast intent identity requires review.");
    if (existing.length) {
      const row = existing[0];
      if (row.environment !== "sandbox" || row.requestIdentity !== requestIdentity
        || row.quote.amountMinor !== amountMinor || row.quote.currency !== args.currency || row.purpose.kind !== args.purpose.kind) {
        throw new Error("Payment request key is already bound to different financial inputs.");
      }
      return { intentId: row._id, environment: "sandbox" as const, purpose: row.purpose,
        quote: row.quote, state: row.state, createdAt: row.createdAt };
    }
    const now = Date.now();
    const intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "sandbox", purpose: args.purpose,
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor }, state: "created",
      requestKey: args.requestKey, requestIdentity, createdAt: now, updatedAt: now });
    await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "sandbox", createdAt: now });
    return { intentId, environment: "sandbox" as const, purpose: args.purpose,
      quote: { version: 1 as const, source: "customer_topup" as const, currency: "PKR" as const, amountMinor },
      state: "created" as const, createdAt: now };
  },
});

function validatedPayFastSandboxQuote(intent: Doc<"paymentIntents">) {
  const quote = intent.quote;
  const amount = quote.amountMinor / 100;
  if (intent.environment !== "sandbox" || intent.state !== "created" || intent.purpose.kind !== "wallet_topup"
    || quote.version !== 1 || quote.source !== "customer_topup" || quote.currency !== "PKR"
    || !Number.isSafeInteger(quote.amountMinor) || quote.amountMinor <= 0
    || checkedMinorUnits(amount) !== quote.amountMinor
    || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", "wallet_topup", quote.amountMinor, "PKR"])) {
    throw new Error("PayFast sandbox intent requires review.");
  }
  return { amount, amountMinor: quote.amountMinor, currency: quote.currency };
}

// Create/reuse one deterministic provider attempt before a later token action.
// This transition does not contact PayFast or permit paid/receipt/application state.
export const beginPayFastSandboxAttempt = internalMutation({
  args: { intentId: v.id("paymentIntents"), requestKey: v.string() },
  returns: v.object({ attemptId: v.id("paymentTransactions"), environment: v.literal("sandbox"), status: v.literal("created") }),
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    if (!user) throw new Error("User profile not found.");
    assertKycFullyVerified(user);
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment attempt key.");
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.userId !== user._id) throw new Error("Payment intent not found.");
    const quote = validatedPayFastSandboxQuote(intent);
    // Keep the provider-facing reference conservatively alphanumeric; do not
    // assume PayFast accepts punctuation in Basket ID.
    const orderRefNum = `PF${intent._id}`;
    const attempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
    const references = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum)).take(2);
    if (attempts.length > 1) throw new Error("Payment attempt identity requires review.");
    if (attempts.length) {
      const row = attempts[0];
      if (references.length !== 1 || references[0]._id !== row._id || row.provider !== "payfast"
        || row.environment !== "sandbox" || row.paymentIntentId !== intent._id || row.userId !== user._id
        || row.kind !== "wallet_topup" || row.currency !== quote.currency || row.amountMinor !== quote.amountMinor
        || row.amount !== quote.amount || row.attemptRequestKey !== args.requestKey || row.status !== "created"
        || row.processedAt !== undefined || row.checkoutToken !== undefined || row.authToken !== undefined
        || row.receiptId !== undefined || row.providerReference !== undefined) {
        throw new Error("PayFast attempt conflicts with its stored identity or state.");
      }
      return { attemptId: row._id, environment: "sandbox" as const, status: "created" as const };
    }
    if (references.length) throw new Error("PayFast order reference requires review.");
    const now = Date.now();
    const attemptId = await ctx.db.insert("paymentTransactions", {
      provider: "payfast", paymentIntentId: intent._id, attemptRequestKey: args.requestKey,
      environment: "sandbox", kind: "wallet_topup", status: "created", userId: user._id,
      amount: quote.amount, amountMinor: quote.amountMinor, currency: quote.currency, orderRefNum, createdAt: now, updatedAt: now,
    });
    await ctx.db.insert("paymentEvents", { intentId: intent._id, actorId: user._id, kind: "attempt_created",
      attemptId, environment: "sandbox", createdAt: now });
    return { attemptId, environment: "sandbox" as const, status: "created" as const };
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
      paymentState: mockState(attempt.status),
      verificationState: receipt ? "synthetic" as const : "not_verified" as const,
      applicationState: receipt?.applicationState ?? "not_started" as const, fulfillmentState: "not_applicable" as const,
      successful: receipt?.applicationState === "applied", receiptId: receipt?._id ?? null, walletTransactionId: receipt?.walletTransactionId ?? null } };
  },
});

export const listMyHistory = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({
    page: v.array(v.object({
      intentId: v.id("paymentIntents"),
      amountMinor: v.number(),
      currency: v.literal("PKR"),
      createdAt: v.number(),
      status: v.union(v.literal("created"), v.literal("pending"), v.literal("paid"), v.literal("failed"), v.literal("expired"), v.literal("cancelled")),
      verification: v.union(v.literal("not_verified"), v.literal("synthetic")),
      application: v.union(v.literal("not_started"), v.literal("pending"), v.literal("applied")),
      reference: v.union(v.null(), v.string()),
    })),
    isDone: v.boolean(), continueCursor: v.string(),
  }),
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    if (!Number.isSafeInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 50) {
      throw new Error("Payment history page size must be an integer from 1 to 50.");
    }
    const result = await ctx.db.query("paymentIntents")
      .withIndex("by_userId_and_environment_and_createdAt", (q) => q.eq("userId", actor.user._id).eq("environment", "synthetic"))
      .order("desc").paginate(args.paginationOpts);
    const page = await Promise.all(result.page.map(async (intent) => {
      const quote = validatedSyntheticQuote(intent);
      const attempts = await ctx.db.query("paymentTransactions")
        .withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
      if (attempts.length > 1) throw new Error("Payment attempt identity requires review.");
      const attempt = attempts[0];
      if (!attempt) return {
        intentId: intent._id, amountMinor: quote.amountMinor, currency: "PKR" as const,
        createdAt: intent.createdAt, status: "created" as const, verification: "not_verified" as const,
        application: "not_started" as const, reference: null,
      };
      const { receipt } = await syntheticAttemptEvidence(ctx, attempt);
      return {
        intentId: intent._id, amountMinor: quote.amountMinor, currency: "PKR" as const,
        createdAt: intent.createdAt, status: mockState(attempt.status),
        verification: receipt?.verification === "synthetic" ? "synthetic" as const : "not_verified" as const,
        application: receipt?.applicationState ?? "not_started" as const,
        reference: attempt.orderRefNum ?? null,
      };
    }));
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});
