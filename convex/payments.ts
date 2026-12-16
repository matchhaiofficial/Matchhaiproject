import { v, type Infer } from "convex/values";
import { getFunctionName, paginationOptsValidator } from "convex/server";
import { internalMutation, mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireCurrentUser } from "./authz";
import { assertKycFullyVerified, isKycVerificationBypassEnabled, isPhoneOtpBypassEnabled } from "./kycGate";
import { checkedMinorUnits } from "./walletMoney";
import { assertSyntheticPaymentEnvironment, isSyntheticPaymentEnvironment, configuredMockScenario,
  assertPayFastSandboxPreparationEnabled, paymentIntentViewValidator, payFastSandboxIntentViewValidator,
  paymentStatusViewValidator, paymentPurposeValidator, mockScenarioValidator, mockPaymentStateValidator } from "./paymentModel";
import { configuredPayFastSandboxMerchantId, payFastSandboxAttemptMerchantId } from "./payfastSandboxMerchant";
import { addFundsInTransaction } from "./wallet";
import { isPayFastPilotProductionDeployment, isPayFastPilotInitiationEnabled, reserveProductionPilotPayment } from "./payfastPilot";

// Deterministic simulator timings/budget only; these define no provider SLA.
const MOCK_PROMPT_DELAY_MS = 500;
const MOCK_LIFETIME_MS = 10000;
const MOCK_MAX_RECOVERIES = 2;
type MockState = Infer<typeof mockPaymentStateValidator>;
type MockStartResult = { attemptId: Id<"paymentTransactions">; status: MockState };
type PayFastSandboxPurpose = Infer<typeof paymentPurposeValidator>;
type PayFastSandboxQuote = Infer<typeof import("./paymentModel").paymentQuoteValidator>;
type PayFastSandboxIntentArgs = { purpose: PayFastSandboxPurpose; quote: PayFastSandboxQuote; requestKey: string };
type PayFastSandboxAttemptArgs = { intentId: Id<"paymentIntents">; requestKey: string };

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

async function createPayFastSandboxIntentForUser(ctx: MutationCtx, user: Doc<"users"> | null, args: PayFastSandboxIntentArgs) {
  if (!user) throw new Error("User profile not found.");
  assertKycFullyVerified(user);
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment request key.");
  const amountMinor = args.quote.amountMinor;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || args.quote.currency !== "PKR"
    || (args.purpose.kind === "wallet_topup" && args.quote.source !== "customer_topup")
    || (args.purpose.kind === "booking_intent" && (args.quote.source !== "booking_intent"
      || args.quote.bookingIntentId !== args.purpose.bookingIntentId))
    || (args.purpose.kind === "team_challenge_hold" && (args.quote.source !== "team_challenge"
      || args.quote.challengeId !== args.purpose.challengeId || args.quote.side !== args.purpose.side))) {
    throw new Error("Payment purpose and immutable quote do not match.");
  }
  const purposeIdentity = args.purpose.kind === "wallet_topup" ? "wallet_topup"
    : args.purpose.kind === "booking_intent" ? JSON.stringify(["booking_intent", String(args.purpose.bookingIntentId)])
      : JSON.stringify(["team_challenge_hold", String(args.purpose.challengeId), args.purpose.side]);
  const requestIdentity = JSON.stringify([1, "payfast", "sandbox", purposeIdentity, amountMinor, "PKR"]);
  const existing = await ctx.db.query("paymentIntents")
    .withIndex("by_userId_and_environment_and_requestKey", (q) => q.eq("userId", user._id)
      .eq("environment", "sandbox").eq("requestKey", args.requestKey)).take(2);
  if (existing.length > 1) throw new Error("PayFast intent identity requires review.");
  if (existing.length) {
    const row = existing[0];
    const purposeMatches = args.purpose.kind === "wallet_topup"
      ? row.purpose.kind === "wallet_topup"
      : args.purpose.kind === "booking_intent"
        ? row.purpose.kind === "booking_intent" && row.purpose.bookingIntentId === args.purpose.bookingIntentId
        : row.purpose.kind === "team_challenge_hold" && row.purpose.challengeId === args.purpose.challengeId
          && row.purpose.side === args.purpose.side;
    const quoteReferencesMatch = args.purpose.kind === "wallet_topup"
      ? row.quote.source === "customer_topup"
      : args.purpose.kind === "booking_intent"
        ? row.quote.source === "booking_intent" && row.quote.bookingIntentId === args.purpose.bookingIntentId
          && args.quote.source === "booking_intent" && row.quote.matchroomId === args.quote.matchroomId
        : row.quote.source === "team_challenge" && row.quote.challengeId === args.purpose.challengeId
          && row.quote.side === args.purpose.side;
    if (row.environment !== "sandbox" || row.requestIdentity !== requestIdentity
      || row.quote.amountMinor !== amountMinor || row.quote.currency !== "PKR"
      || !purposeMatches || !quoteReferencesMatch) {
      throw new Error("Payment request key is already bound to different financial inputs.");
    }
    return { intentId: row._id, environment: "sandbox" as const, purpose: row.purpose,
      quote: row.quote, state: row.state, createdAt: row.createdAt };
  }
  const now = Date.now();
  const intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "sandbox", purpose: args.purpose,
    quote: args.quote, state: "created",
    requestKey: args.requestKey, requestIdentity, createdAt: now, updatedAt: now });
  await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "sandbox", createdAt: now });
  return { intentId, environment: "sandbox" as const, purpose: args.purpose,
    quote: args.quote,
    state: "created" as const, createdAt: now };
}

async function beginPayFastSandboxAttemptForUser(ctx: MutationCtx, user: Doc<"users"> | null, args: PayFastSandboxAttemptArgs) {
  if (!user) throw new Error("User profile not found.");
  assertKycFullyVerified(user);
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(args.requestKey)) throw new Error("Invalid payment attempt key.");
  const intent = await ctx.db.get(args.intentId);
  if (!intent || intent.userId !== user._id) throw new Error("Payment intent not found.");
  const quote = validatedPayFastSandboxQuote(intent);
  const merchantId = configuredPayFastSandboxMerchantId(process.env);
  if (!merchantId || !process.env.PAYFAST_SANDBOX_SECURED_KEY) {
    throw new Error("PayFast sandbox merchant configuration is unavailable.");
  }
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
    || row.kind !== (intent.purpose.kind === "booking_intent" ? "booking_intent" : "wallet_topup")
      || row.currency !== quote.currency || row.amountMinor !== quote.amountMinor
      || row.amount !== quote.amount || row.attemptRequestKey !== args.requestKey || row.status !== "created"
      || payFastSandboxAttemptMerchantId(row.payfastMerchantId) !== merchantId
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
    payfastMerchantId: merchantId,
    environment: "sandbox", kind: intent.purpose.kind === "booking_intent" ? "booking_intent" : "wallet_topup", status: "created", userId: user._id,
    amount: quote.amount, amountMinor: quote.amountMinor, currency: quote.currency, orderRefNum, createdAt: now, updatedAt: now,
  });
  await ctx.db.insert("paymentEvents", { intentId: intent._id, actorId: user._id, kind: "attempt_created",
    attemptId, environment: "sandbox", createdAt: now });
  return { attemptId, environment: "sandbox" as const, status: "created" as const };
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
  if (receipt.provider === "mock") {
    return { source: "synthetic_payment", flow: "payment_receipt", provider: "mock", environment: "synthetic", verification: "synthetic",
      currency: "PKR", transactionId: String(attempt._id), orderRefNum: attempt.orderRefNum, paymentReceiptId: String(receipt._id),
      paymentIntentId: String(receipt.intentId), merchantConfigVersion: "synthetic_v1", paymentPurpose: "wallet_topup" };
  }
  return { source: "payfast_payment", flow: "payment_receipt", provider: "payfast", environment: receipt.environment, verification: "payfast_ipn",
    currency: "PKR", transactionId: receipt.providerTransactionId, orderRefNum: attempt.orderRefNum,
    providerReference: receipt.providerTransactionId,
    paymentReceiptId: String(receipt._id), paymentIntentId: String(receipt.intentId),
    merchantConfigVersion: receipt.environment === "production" ? "payfast_production_mid_795495_v1" : "payfast_sandbox_mid_102_v1", paymentPurpose: "wallet_topup" };
}

async function appliedReceiptLedger(ctx: Pick<QueryCtx, "db">, receipt: Doc<"paymentReceipts">, attempt: Doc<"paymentTransactions">) {
  const [rows, linkedRows] = await Promise.all([
    ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", `payment-receipt:${receipt._id}`)).take(2),
    ctx.db.query("walletTransactions").withIndex("by_metadata_paymentReceiptId", (q) => q.eq("metadata.paymentReceiptId", String(receipt._id))).take(2),
  ]);
  const row = rows[0];
  const expected = receiptCreditMetadata(receipt, attempt);
  const metadata = row?.metadata;
  if (rows.length !== 1 || linkedRows.length !== 1 || linkedRows[0]._id !== row?._id
    || row._id !== receipt.walletTransactionId || row.userId !== receipt.userId
    || row.type !== "deposit" || row.status !== "completed" || checkedMinorUnits(row.amount) !== receipt.amountMinor
    || !metadata || typeof metadata !== "object" || Array.isArray(metadata)
    || Object.entries(expected).some(([key, value]) => metadata[key] !== value)
    || !Number.isSafeInteger(receipt.appliedAt) || Number(receipt.appliedAt) <= 0 || attempt.processedAt !== receipt.appliedAt) {
    throw new Error("Applied payment receipt ledger requires review.");
  }
  return row;
}

async function applyDomainReceiptWalletCredit(ctx: MutationCtx, receipt: Extract<Doc<"paymentReceipts">, { provider: "payfast" }>,
  attempt: Doc<"paymentTransactions">, purpose: "booking_intent" | "team_challenge_hold") {
  const reference = `payment-receipt:${receipt._id}`;
  const metadata = { source: "payfast_payment", flow: "payment_receipt", provider: "payfast", environment: receipt.environment,
    verification: "payfast_ipn", currency: "PKR", transactionId: receipt.providerTransactionId,
    orderRefNum: attempt.orderRefNum, providerReference: receipt.providerTransactionId,
    paymentReceiptId: String(receipt._id), paymentIntentId: String(receipt.intentId),
    merchantConfigVersion: receipt.environment === "production" ? "payfast_production_mid_795495_v1" : "payfast_sandbox_domain_v1", paymentPurpose: purpose };
  const [references, linkedRows] = await Promise.all([
    ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).take(2),
    ctx.db.query("walletTransactions").withIndex("by_metadata_paymentReceiptId", (q) =>
      q.eq("metadata.paymentReceiptId", String(receipt._id))).take(2),
  ]);
  if (references.length > 1 || linkedRows.length > 1
    || (references.length === 1 && linkedRows.length === 1 && references[0]._id !== linkedRows[0]._id)) return null;

  let ledger: Doc<"walletTransactions"> | null = references[0] ?? linkedRows[0] ?? null;
  if (ledger) {
    if (ledger.userId !== receipt.userId || ledger.type !== "deposit" || ledger.status !== "completed"
      || checkedMinorUnits(ledger.amount) !== receipt.amountMinor
      || Object.entries(metadata).some(([key, value]) => ledger!.metadata?.[key] !== value)) return null;
  } else {
    const result = await addFundsInTransaction(ctx, { userId: receipt.userId,
      amount: receipt.amountMinor / 100, reference, metadata });
    checkedMinorUnits(result.newBalance, true);
    ledger = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).unique();
    if (!ledger || ledger.userId !== receipt.userId || ledger.type !== "deposit" || ledger.status !== "completed"
      || checkedMinorUnits(ledger.amount) !== receipt.amountMinor
      || Object.entries(metadata).some(([key, value]) => ledger!.metadata?.[key] !== value)) {
      throw new Error("Booking receipt wallet recovery could not be verified.");
    }
  }
  if (!ledger) throw new Error("Booking receipt wallet recovery could not be verified.");
  return ledger._id;
}

const AUTHORIZED_PAYFAST_DEMO_TRANSACTION_ID = "14e8a564-44ed-641d-d1be-ed61b0a9718b";
const AUTHORIZED_PAYFAST_DEMO_MERCHANT_ID = "102";

async function authorizedPayFastSandboxReceipt(ctx: Pick<QueryCtx, "db">, receipt: Doc<"paymentReceipts">) {
  if (receipt.provider !== "payfast" || receipt.environment !== "sandbox" || receipt.scope !== "payfast_ipn_sandbox_v1"
    || receipt.verification !== "payfast_ipn" || receipt.outcome !== "paid"
    || receipt.merchantId !== AUTHORIZED_PAYFAST_DEMO_MERCHANT_ID
    || receipt.providerTransactionId !== AUTHORIZED_PAYFAST_DEMO_TRANSACTION_ID
    || receipt.transactionIdProvenance !== "ipn_field_not_common_hash_authenticated"
    || !["provider_written_token_amount_binding_assurance", "static_qr_validation_data"].includes(receipt.amountVerificationBasis)
    || receipt.amountMinor !== 10_000 || receipt.currency !== "PKR" || receipt.reference !== receipt.basketId) {
    throw new Error("PayFast sandbox receipt is outside the specifically authorized demonstration transaction.");
  }
  const [intent, attempt, owner, inbox, tokenEvent, createdEvents, attempts, receipts, inboxRows, identityRows] = await Promise.all([
    ctx.db.get(receipt.intentId), ctx.db.get(receipt.attemptId), ctx.db.get(receipt.userId),
    ctx.db.get(receipt.verificationEvidenceId), ctx.db.get(receipt.tokenIssueEventId),
    ctx.db.query("paymentEvents").withIndex("by_attemptId_and_kind", (q) => q.eq("attemptId", receipt.attemptId).eq("kind", "attempt_created")).take(2),
    ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", receipt.intentId)).take(2),
    ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", receipt.attemptId)).take(2),
    ctx.db.query("payfastIpnInbox").withIndex("by_attemptId", (q) => q.eq("attemptId", receipt.attemptId)).take(3),
    ctx.db.query("identityVerifications").withIndex("by_userId_and_status", (q) => q.eq("userId", receipt.userId)).take(1),
  ]);
  const quote = intent?.quote;
  const expectedBasket = intent ? `PF${intent._id}` : "";
  if (!intent || !attempt || !owner || !inbox || !tokenEvent || !quote
    || intent.userId !== receipt.userId || intent.environment !== "sandbox" || intent.state !== "created"
    || intent.purpose.kind !== "wallet_topup" || quote.version !== 1 || quote.source !== "customer_topup"
    || quote.amountMinor !== 10_000 || quote.currency !== "PKR"
    || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", "wallet_topup", 10_000, "PKR"])
    || attempt.provider !== "payfast" || attempt.environment !== "sandbox" || attempt.payfastMerchantId !== "102"
    || attempt.paymentIntentId !== intent._id || attempt.userId !== receipt.userId || attempt.kind !== "wallet_topup"
    || attempt.status !== "paid" || attempt.amountMinor !== quote.amountMinor || attempt.amount !== 100
    || attempt.currency !== "PKR" || attempt.orderRefNum !== expectedBasket || attempt.receiptId !== receipt._id
    || attempt.providerReference !== receipt.providerTransactionId || attempt.payfastTokenRequestState !== "issued"
    || receipt.basketId !== expectedBasket || receipt.reference !== attempt.orderRefNum
    || receipt.intentId !== intent._id || receipt.userId !== attempt.userId
    || attempts.length !== 1 || attempts[0]._id !== attempt._id
    || receipts.length !== 1 || receipts[0]._id !== receipt._id
    || inbox.state !== "verified" || inbox.environment !== "sandbox" || inbox.attemptId !== attempt._id
    || inbox.intentId !== intent._id || inbox.userId !== owner._id || inbox.basketId !== receipt.basketId
    || inbox.transactionId !== receipt.providerTransactionId || inbox.errorCode !== "000" || inbox.currency !== "PKR"
    || inbox.amountMatchesQuote !== true || inbox.conflictCount !== 0 || inbox.conflictingTransactionId !== undefined
    || inbox.conflictingFingerprint !== undefined || inbox.issueCodes.some((code) => code !== "COMMON_HASH_OMITS_AMOUNT_AND_TRANSACTION_ID"
      && code !== "STATIC_QR_AMOUNT_AND_TRANSACTION_BOUND")
    || tokenEvent.intentId !== intent._id || tokenEvent.attemptId !== attempt._id || tokenEvent.kind !== "payfast_token_issued"
    || tokenEvent.environment !== "sandbox" || createdEvents.length !== 1 || createdEvents[0].intentId !== intent._id
    || createdEvents[0].environment !== "sandbox" || createdEvents[0].createdAt > tokenEvent.createdAt
    || inboxRows.length !== 1 || inboxRows[0]._id !== inbox._id
    || identityRows.length !== 0
    || owner.accountType !== "player" || owner.isDemo !== true || owner.seedSource !== "karachi_realistic_demo_2026"
    || owner.kycFixtureSource !== "synthetic_local_qa") {
    throw new Error("PayFast sandbox receipt linkage, verification evidence, or synthetic wallet owner requires review.");
  }
  if (receipt.applicationState === "pending") {
    if (receipt.walletTransactionId !== undefined || receipt.appliedAt !== undefined || attempt.processedAt !== undefined) {
      throw new Error("Pending PayFast receipt contains conflicting application evidence.");
    }
  } else if (receipt.applicationState === "applied") {
    return { receipt, attempt, intent, owner, inbox, tokenEvent };
  } else {
    throw new Error("PayFast receipt is not eligible for financial application.");
  }
  return { receipt, attempt, intent, owner, inbox, tokenEvent };
}

async function applyVerifiedWalletReceipt(ctx: MutationCtx, receipt: Doc<"paymentReceipts">,
  attempt: Doc<"paymentTransactions">, actorKind: "synthetic_adapter" | "payfast_adapter") {
  if (receipt.applicationState === "applied") {
    const ledger = await appliedReceiptLedger(ctx, receipt, attempt);
    return { receiptId: receipt._id, applicationState: "applied" as const, walletTransactionId: ledger._id };
  }
  if (receipt.applicationState !== "pending" || receipt.walletTransactionId !== undefined || receipt.appliedAt !== undefined
    || attempt.processedAt !== undefined) throw new Error("Unapplied payment receipt contains conflicting application evidence.");
  const reference = `payment-receipt:${receipt._id}`;
  const [occupied, linkedRows] = await Promise.all([
    ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).take(2),
    ctx.db.query("walletTransactions").withIndex("by_metadata_paymentReceiptId", (q) =>
      q.eq("metadata.paymentReceiptId", String(receipt._id))).take(2),
  ]);
  if (occupied.length || linkedRows.length) throw new Error("Unapplied payment receipt already has conflicting ledger evidence; review required.");
  const creditResult = await addFundsInTransaction(ctx, {
    userId: receipt.userId, amount: receipt.amountMinor / 100, reference, metadata: receiptCreditMetadata(receipt, attempt),
  });
  checkedMinorUnits(creditResult.newBalance, true);
  const ledger = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).unique();
  if (!ledger || ledger.userId !== receipt.userId || ledger.type !== "deposit" || ledger.status !== "completed"
    || checkedMinorUnits(ledger.amount) !== receipt.amountMinor
    || Object.entries(receiptCreditMetadata(receipt, attempt)).some(([key, value]) => ledger.metadata?.[key] !== value)) {
    throw new Error("Payment credit ledger could not be validated.");
  }
  const now = Date.now();
  await ctx.db.patch(receipt._id, { applicationState: "applied", walletTransactionId: ledger._id, appliedAt: now });
  await ctx.db.patch(attempt._id, { processedAt: now, updatedAt: now });
  await ctx.db.insert("paymentEvents", { intentId: receipt.intentId, attemptId: attempt._id, receiptId: receipt._id,
    walletTransactionId: ledger._id, actorKind, kind: "receipt_applied", environment: receipt.environment, createdAt: now });
  return { receiptId: receipt._id, applicationState: "applied" as const, walletTransactionId: ledger._id };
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
    const result = await applyVerifiedWalletReceipt(ctx, receipt, attempt, "synthetic_adapter");
    await ctx.db.patch(attempt._id, { mockJobId: undefined, mockPhase: undefined });
    return result;
  },
});

export const applyPayFastSandboxReceipt = internalMutation({
  args: { receiptId: v.id("paymentReceipts") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.literal("applied"),
    walletTransactionId: v.id("walletTransactions") }),
  handler: async (ctx, { receiptId }) => {
    const isolatedStaging = process.env.CONVEX_CLOUD_URL === "https://ardent-lynx-28.convex.cloud"
      && process.env.CONVEX_SITE_URL === "https://ardent-lynx-28.convex.site"
      && ["test", "local", "dev", "development"].includes(String(process.env.MATCHHAI_ENV || "").toLowerCase())
      && process.env.PAYFAST_ENV === "sandbox" && process.env.PAYFAST_SANDBOX_MERCHANT_ID === "102"
      && process.env.PAYFAST_HOSTED_CHECKOUT_ENABLED === "1" && process.env.PAYFAST_IPN_SANDBOX_ENABLED === "1"
      && Boolean(process.env.PAYFAST_SANDBOX_SECURED_KEY)
      && process.env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED !== "1"
      && process.env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED !== "1"
      && process.env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1"
      && process.env.MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED !== "1";
    if (!isolatedStaging) throw new Error("PayFast receipt application is unavailable outside isolated MID 102 sandbox staging.");
    const receipt = await ctx.db.get(receiptId);
    if (!receipt) throw new Error("PayFast payment receipt not found.");
    const checked = await authorizedPayFastSandboxReceipt(ctx, receipt);
    return await applyVerifiedWalletReceipt(ctx, checked.receipt, checked.attempt, "payfast_adapter");
  },
});

/** Applies only a receipt created by the restricted production evidence review. */
export const applyPayFastProductionReceipt = internalMutation({
  args: { receiptId: v.id("paymentReceipts") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.union(v.literal("pending"), v.literal("applied"), v.literal("review")) }),
  handler: async (ctx, { receiptId }) => {
    const isolatedMockTest = process.env.NODE_ENV === "test" && process.env.MATCHHAI_PAYFAST_PRODUCTION_FINANCIAL_TEST_MODE === "1";
    if ((!isPayFastPilotProductionDeployment(process.env) && !isolatedMockTest) || process.env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1") {
      throw new Error("Production receipt recovery is unavailable outside the protected production deployment.");
    }
    const receipt = await ctx.db.get(receiptId);
    if (!receipt || receipt.provider !== "payfast" || receipt.environment !== "production"
      || receipt.scope !== "payfast_merchant_portal_review_v1" || receipt.merchantId !== "795495") {
      throw new Error("Merchant Portal verified production receipt not found.");
    }
    const [review, inbox, attempt, intent] = await Promise.all([
      ctx.db.get(receipt.reconciliationEvidenceId), ctx.db.get(receipt.verificationEvidenceId),
      ctx.db.get(receipt.attemptId), ctx.db.get(receipt.intentId),
    ]);
    if (!review || !inbox || !attempt || !intent || receipt.applicationState === "review"
      || review.attemptId !== attempt._id || review.intentId !== intent._id || review.inboxId !== inbox._id
      || review.transactionId !== receipt.providerTransactionId || review.amountMinor !== receipt.amountMinor
      || review.currency !== receipt.currency || inbox.state !== "verified" || inbox.environment !== "production"
      || inbox.attemptId !== attempt._id || inbox.transactionId !== receipt.providerTransactionId
      || attempt.receiptId !== receipt._id || attempt.status !== "paid" || attempt.environment !== "production"
      || intent.environment !== "production" || intent.userId !== receipt.userId || attempt.userId !== receipt.userId
      || intent.quote.amountMinor !== receipt.amountMinor || intent.quote.currency !== "PKR") {
      throw new Error("Production receipt evidence linkage requires review.");
    }
    if (intent.purpose.kind === "wallet_topup") {
      const result = await applyVerifiedWalletReceipt(ctx, receipt, attempt, "payfast_adapter");
      return { receiptId, applicationState: result.applicationState };
    }
    if (receipt.applicationState !== "pending" || receipt.fulfillmentState === "review") {
      return { receiptId, applicationState: "review" as const };
    }
    await ctx.scheduler.runAfter(0, internal.payments.applyPayFastDomainReceipt, { receiptId });
    return { receiptId, applicationState: "pending" as const };
  },
});

function domainPaymentLocalExecutionAllowed(): boolean {
  if (process.env.NODE_ENV === "test") return true;
  return (process.env.MATCHHAI_ENV === "development" && /^dev:[A-Za-z0-9_-]+$/.test(String(process.env.CONVEX_DEPLOYMENT || "")))
    || isPayFastPilotProductionDeployment(process.env);
}

// This local/test-only driver exercises the same ledger and domain finalizers
// without widening the single QA01 staging receipt authorization.
export const applyPayFastDomainReceipt = internalMutation({
  args: { receiptId: v.id("paymentReceipts") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.union(v.literal("pending"), v.literal("applied"), v.literal("review")) }),
  handler: async (ctx, { receiptId }) => {
    if (!domainPaymentLocalExecutionAllowed()) throw new Error("PayFast domain application is disabled outside isolated local tests.");
    const receipt = await ctx.db.get(receiptId);
    if (!receipt || receipt.provider !== "payfast" || !["sandbox", "production"].includes(receipt.environment)
      || receipt.verification !== "payfast_ipn" || receipt.outcome !== "paid") throw new Error("Verified PayFast receipt not found.");
    const [intent, attempt, inbox] = await Promise.all([
      ctx.db.get(receipt.intentId), ctx.db.get(receipt.attemptId), ctx.db.get(receipt.verificationEvidenceId),
    ]);
    const tokenEvent = receipt.environment === "sandbox" ? await ctx.db.get(receipt.tokenIssueEventId) : null;
    const financialReview = receipt.environment === "production" ? await ctx.db.get(receipt.reconciliationEvidenceId) : null;
    const purpose = intent?.purpose;
    if (!intent || !attempt || !inbox || (receipt.environment === "sandbox" && !tokenEvent)
      || (receipt.environment === "production" && !financialReview)
      || intent.userId !== receipt.userId || intent.environment !== receipt.environment
      || attempt.provider !== "payfast" || attempt.environment !== receipt.environment
      || attempt.paymentIntentId !== intent._id || attempt.userId !== receipt.userId || attempt.status !== "paid"
      || attempt.receiptId !== receipt._id || attempt.payfastTokenRequestState !== "issued"
      || attempt.amountMinor !== receipt.amountMinor || attempt.currency !== receipt.currency
      || receipt.amountMinor !== intent.quote.amountMinor || receipt.currency !== "PKR"
      || receipt.basketId !== attempt.orderRefNum || receipt.merchantId !== attempt.payfastMerchantId
      || inbox.state !== "verified" || inbox.attemptId !== attempt._id || inbox.transactionId !== receipt.providerTransactionId
      || inbox.amountMatchesQuote !== true || inbox.currency !== "PKR"
      || (tokenEvent !== null && (tokenEvent.kind !== "payfast_token_issued" || tokenEvent.attemptId !== attempt._id))
      || (financialReview !== null && (financialReview.transactionId !== receipt.providerTransactionId
        || financialReview.amountMinor !== receipt.amountMinor || financialReview.inboxId !== inbox._id))
      || !purpose || purpose.kind === "wallet_topup" || receipt.applicationState === "review"
      || (purpose.kind === "booking_intent" && (attempt.kind !== "booking_intent" || intent.quote.source !== "booking_intent"
        || purpose.bookingIntentId !== intent.quote.bookingIntentId))
      || (purpose.kind === "team_challenge_hold" && (attempt.kind !== "wallet_topup" || intent.quote.source !== "team_challenge"
        || purpose.challengeId !== intent.quote.challengeId || purpose.side !== intent.quote.side))) {
      throw new Error("PayFast domain receipt linkage requires review.");
    }
    if (receipt.applicationState === "applied") return { receiptId, applicationState: "applied" as const };
    if (receipt.fulfillmentState === "fulfilled" || receipt.fulfillmentState === "wallet_credit_only") {
      return { receiptId, applicationState: receipt.applicationState };
    }
    let ledgerId = receipt.walletTransactionId;
    // Team Challenge deliberately preserves the established wallet-credit then
    // escrow-hold behavior. Booking payments are funded directly from the
    // verified receipt and must never appear as ordinary wallet deposits.
    if (purpose.kind === "team_challenge_hold" && !ledgerId) {
      const reference = `payment-receipt:${receipt._id}`;
      const [existing, linked] = await Promise.all([
        ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).take(2),
        ctx.db.query("walletTransactions").withIndex("by_metadata_paymentReceiptId", (q) => q.eq("metadata.paymentReceiptId", String(receipt._id))).take(2),
      ]);
      if (existing.length > 1 || linked.length > 1 || (existing.length === 1 && linked.length === 1 && existing[0]._id !== linked[0]._id)) {
        await ctx.db.patch(receipt._id, { applicationState: "review", fulfillmentState: "review", fulfillmentErrorCode: "LEDGER_IDENTITY_CONFLICT" });
        return { receiptId, applicationState: "review" as const };
      }
      const ledger = existing[0] ?? linked[0];
      if (ledger) {
        const metadata = ledger.metadata;
        if (ledger.userId !== receipt.userId || ledger.type !== "deposit" || ledger.status !== "completed"
          || checkedMinorUnits(ledger.amount) !== receipt.amountMinor || !metadata || typeof metadata !== "object"
          || metadata.paymentReceiptId !== String(receipt._id) || metadata.paymentIntentId !== String(intent._id)
          || metadata.provider !== "payfast" || metadata.verification !== "payfast_ipn"
          || metadata.transactionId !== receipt.providerTransactionId || metadata.paymentPurpose !== purpose.kind) {
          throw new Error("Existing domain receipt credit requires review.");
        }
        ledgerId = ledger._id;
      } else {
        const result = await addFundsInTransaction(ctx, { userId: receipt.userId, amount: receipt.amountMinor / 100,
          reference, metadata: { source: "payfast_payment", flow: "payment_receipt", provider: "payfast",
            environment: receipt.environment, verification: "payfast_ipn", currency: "PKR", transactionId: receipt.providerTransactionId,
            orderRefNum: attempt.orderRefNum, providerReference: receipt.providerTransactionId,
            paymentReceiptId: String(receipt._id), paymentIntentId: String(intent._id),
            merchantConfigVersion: receipt.environment === "production" ? "payfast_production_mid_795495_v1" : "payfast_sandbox_domain_v1", paymentPurpose: purpose.kind } });
        checkedMinorUnits(result.newBalance, true);
        const created = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", reference)).unique();
        if (!created) throw new Error("Domain receipt credit could not be verified.");
        ledgerId = created._id;
      }
      await ctx.db.patch(receipt._id, { walletTransactionId: ledgerId, fulfillmentState: "pending" });
    }
    if (receipt.fulfillmentState !== "pending") await ctx.db.patch(receipt._id, { fulfillmentState: "pending" });
    await ctx.scheduler.runAfter(0, internal.payments.fulfillPayFastDomainReceipt, { receiptId });
    return { receiptId, applicationState: "pending" as const };
  },
});

export const fulfillPayFastDomainReceipt = internalMutation({
  args: { receiptId: v.id("paymentReceipts") },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.union(v.literal("pending"), v.literal("applied"), v.literal("review")) }),
  handler: async (ctx, { receiptId }) => {
    if (!domainPaymentLocalExecutionAllowed()) throw new Error("PayFast domain fulfillment is disabled outside isolated local tests.");
    const receipt = await ctx.db.get(receiptId);
    if (!receipt || receipt.provider !== "payfast") {
      throw new Error("PayFast domain receipt is not ready for fulfillment.");
    }
    if (receipt.applicationState === "applied") return { receiptId, applicationState: "applied" as const };
    if (receipt.applicationState !== "pending") throw new Error("PayFast domain receipt is not ready for fulfillment.");
    const intent = await ctx.db.get(receipt.intentId);
    const attempt = await ctx.db.get(receipt.attemptId);
    if (!intent || !attempt || attempt.receiptId !== receipt._id) throw new Error("PayFast domain identity requires review.");
    try {
      if (intent.purpose.kind === "booking_intent") {
        await ctx.runMutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromPayFast, {
          receiptId, intentId: intent.purpose.bookingIntentId,
        });
      } else if (intent.purpose.kind === "team_challenge_hold") {
        if (!receipt.walletTransactionId) throw new Error("Team Challenge receipt credit is missing.");
        const result: { held: boolean; reason?: string } = await ctx.runMutation(internal.teamChallenges.holdSideFromProvider, {
          challengeId: intent.purpose.challengeId, side: intent.purpose.side, userId: receipt.userId,
          amount: receipt.amountMinor / 100, receiptId,
        });
        if (!result.held) {
          await ctx.db.patch(receipt._id, { applicationState: "applied", fulfillmentState: "wallet_credit_only",
            fulfillmentErrorCode: result.reason || "CHALLENGE_HOLD_UNAVAILABLE", appliedAt: Date.now() });
          await ctx.db.patch(attempt._id, { processedAt: Date.now(), updatedAt: Date.now() });
          await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
            actorKind: "payfast_adapter", kind: "domain_fulfillment_fallback", environment: receipt.environment, createdAt: Date.now() });
          return { receiptId, applicationState: "applied" as const };
        }
      } else throw new Error("Unsupported PayFast domain purpose.");
      const now = Date.now();
      await ctx.db.patch(receipt._id, { applicationState: "applied", fulfillmentState: "fulfilled", fulfilledAt: now, appliedAt: now });
      await ctx.db.patch(attempt._id, { processedAt: now, updatedAt: now });
      await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
        actorKind: "payfast_adapter", kind: "domain_fulfillment_succeeded", environment: receipt.environment, createdAt: now });
      return { receiptId, applicationState: "applied" as const };
    } catch (error) {
      const now = Date.now();
      const message = error instanceof Error ? error.message : "Domain fulfillment requires review.";
      const knownBusinessFallback = intent.purpose.kind === "booking_intent"
        && /expired|cancelled|not available|no longer|slot|time conflict|already in this matchroom|not ready|locked|conflict/i.test(message);
      if (knownBusinessFallback) {
        // The approved recovery contract retains a paid-but-unavailable booking
        // receipt as spendable wallet credit without reviving the booking.
        const walletTransactionId = await applyDomainReceiptWalletCredit(ctx, receipt, attempt, "booking_intent");
        if (!walletTransactionId) {
          await ctx.db.patch(receipt._id, { applicationState: "review", fulfillmentState: "review",
            fulfillmentErrorCode: "BOOKING_RECOVERY_LEDGER_CONFLICT" });
          return { receiptId, applicationState: "review" as const };
        }
        const now = Date.now();
        await ctx.db.patch(receipt._id, { applicationState: "applied", walletTransactionId,
          fulfillmentState: "wallet_credit_only", fulfillmentErrorCode: "BOOKING_UNAVAILABLE_WALLET_CREDITED", appliedAt: now });
        await ctx.db.patch(attempt._id, { processedAt: now, updatedAt: now });
        await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
          walletTransactionId, actorKind: "payfast_adapter", kind: "domain_fulfillment_fallback", environment: receipt.environment, createdAt: now });
        return { receiptId, applicationState: "applied" as const };
      }
      await ctx.db.patch(receipt._id, { applicationState: "review", fulfillmentState: "review",
        fulfillmentErrorCode: "DOMAIN_FULFILLMENT_REQUIRES_REVIEW" });
      return { receiptId, applicationState: "review" as const };
    }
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
  args: { purpose: v.object({ kind: v.literal("wallet_topup") }), amount: v.number(), currency: v.literal("PKR"), requestKey: v.string() },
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
  args: { purpose: v.object({ kind: v.literal("wallet_topup") }), amount: v.number(), currency: v.literal("PKR"), requestKey: v.string() },
  returns: payFastSandboxIntentViewValidator,
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    return await createPayFastSandboxIntentForUser(ctx, user, { purpose: args.purpose,
      quote: { version: 1, source: "customer_topup", currency: args.currency,
        amountMinor: checkedMinorUnits(args.amount) }, requestKey: args.requestKey });
  },
});

function validatedPayFastSandboxQuote(intent: Doc<"paymentIntents">) {
  const quote = intent.quote;
  const amount = quote.amountMinor / 100;
  const purposeMatches = intent.purpose.kind === "wallet_topup" ? quote.source === "customer_topup"
    : intent.purpose.kind === "booking_intent" ? quote.source === "booking_intent"
      && quote.bookingIntentId === intent.purpose.bookingIntentId
      : quote.source === "team_challenge" && quote.challengeId === intent.purpose.challengeId && quote.side === intent.purpose.side;
  const purposeIdentity = intent.purpose.kind === "wallet_topup" ? "wallet_topup"
    : intent.purpose.kind === "booking_intent" ? JSON.stringify(["booking_intent", String(intent.purpose.bookingIntentId)])
      : JSON.stringify(["team_challenge_hold", String(intent.purpose.challengeId), intent.purpose.side]);
  const expectedIdentity = JSON.stringify([1, "payfast", "sandbox", purposeIdentity, quote.amountMinor, "PKR"]);
  if (intent.environment !== "sandbox" || intent.state !== "created"
    || quote.version !== 1 || !purposeMatches || quote.currency !== "PKR"
    || !Number.isSafeInteger(quote.amountMinor) || quote.amountMinor <= 0
    || checkedMinorUnits(amount) !== quote.amountMinor
    || intent.requestIdentity !== expectedIdentity) {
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
    return await beginPayFastSandboxAttemptForUser(ctx, user, args);
  },
});

async function markOwnerAsSyntheticPayFastKycFixture(ctx: MutationCtx, user: Doc<"users"> | null) {
  const configuredOwnerId = process.env.PAYFAST_UAT_OWNER_USER_ID;
  if (!configuredOwnerId || !user || String(user._id) !== configuredOwnerId) return;
  if (isKycVerificationBypassEnabled() || isPhoneOtpBypassEnabled()) {
    throw new Error("PayFast UAT account preparation requires KYC and phone OTP bypasses to be disabled.");
  }
  if (user.kycFixtureSource === "synthetic_local_qa") return;
  if (user.accountType !== "player" || user.isDemo !== true || user.seedSource !== "karachi_realistic_demo_2026"
    || user.kycVerificationStatus !== "verified" || user.phoneValidated !== true
    || user.phoneOtpVerified !== true || !user.phoneOtpVerifiedAt || !user.authId || !user.phone) {
    throw new Error("The authorized PayFast UAT owner is not a fully verified synthetic QA player.");
  }
  const providerVerification = await ctx.db.query("identityVerifications")
    .withIndex("by_userId_and_status", (q) => q.eq("userId", user._id)).take(1);
  if (providerVerification.length > 0) {
    throw new Error("Provider KYC evidence exists; synthetic fixture marking requires manual review.");
  }
  await ctx.db.patch(user._id, { kycFixtureSource: "synthetic_local_qa", updatedAt: Date.now() });
}

// Authenticated isolated-sandbox entry point for app preparation. Intent and
// attempt writes commit together; this mutation performs no provider or wallet call.
export const prepareMyPayFastSandboxAttempt = mutation({
  args: { amount: v.number(), intentRequestKey: v.string(), attemptRequestKey: v.string() },
  returns: v.object({
    intent: payFastSandboxIntentViewValidator,
    attempt: v.object({ attemptId: v.id("paymentTransactions"), environment: v.literal("sandbox"),
      status: v.literal("created"), basketId: v.string() }),
  }),
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    await markOwnerAsSyntheticPayFastKycFixture(ctx, user);
    const amountMinor = checkedMinorUnits(args.amount);
    const intent = await createPayFastSandboxIntentForUser(ctx, user, { purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor }, requestKey: args.intentRequestKey });
    const attempt = await beginPayFastSandboxAttemptForUser(ctx, user, { intentId: intent.intentId,
      requestKey: args.attemptRequestKey });
    return { intent, attempt: { ...attempt, basketId: `PF${intent.intentId}` } };
  },
});

// Domain-purpose preparation uses backend-owned business records. Amount and
// references are never supplied by the mobile caller.
export const prepareMyPayFastBookingAttempt = mutation({
  args: { bookingIntentId: v.id("bookingIntents"), intentRequestKey: v.string(), attemptRequestKey: v.string() },
  returns: v.object({ intent: payFastSandboxIntentViewValidator,
    attempt: v.object({ attemptId: v.id("paymentTransactions"), environment: v.literal("sandbox"), status: v.literal("created"), basketId: v.string() }) }),
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    assertKycFullyVerified(user);
    if (!user) throw new Error("User profile not found.");
    const intent = await ctx.db.get(args.bookingIntentId);
    const now = Date.now();
    if (!intent || intent.createdByUid !== user._id || intent.paymentStatus !== "unpaid"
      || !["approved", "approved_pending_payment"].includes(String(intent.status))
      || (intent.expiresAt !== undefined && intent.expiresAt <= now)
      || String(intent.pricing?.currency || "PKR") !== "PKR") throw new Error("Booking is not eligible for payment.");
    const room = await ctx.db.get(intent.matchroomId);
    if (!room || room.status === "cancelled" || Number(room.scheduledStartAt || 0) <= now) {
      throw new Error("Booking matchroom is no longer available.");
    }
    const amountMinor = checkedMinorUnits(Number(intent.pricing?.totalCost || 0));
    const purpose = { kind: "booking_intent" as const, bookingIntentId: intent._id };
    const quote = { version: 1 as const, source: "booking_intent" as const,
      bookingIntentId: intent._id, matchroomId: intent.matchroomId, currency: "PKR" as const, amountMinor };
    const preparedIntent = await createPayFastSandboxIntentForUser(ctx, user, {
      purpose, quote, requestKey: args.intentRequestKey,
    });
    const attempt = await beginPayFastSandboxAttemptForUser(ctx, user, {
      intentId: preparedIntent.intentId, requestKey: args.attemptRequestKey,
    });
    return { intent: preparedIntent, attempt: { ...attempt, basketId: `PF${preparedIntent.intentId}` } };
  },
});

/** Production pilot preparation is booking-only, quote-bound and fully disabled until the complete pilot gates are enabled. */
export const prepareMyPayFastProductionBookingAttempt = mutation({
  args: { bookingIntentId: v.id("bookingIntents"), intentRequestKey: v.string(), attemptRequestKey: v.string(), pilotRequestKey: v.string() },
  returns: v.object({ intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), basketId: v.string(),
    pilotReservationId: v.id("payfastPilotAttempts"), attemptsReserved: v.number(), grossReservedMinor: v.number() }),
  handler: async (ctx, args) => {
    if (!isPayFastPilotInitiationEnabled(process.env) || process.env.PAYFAST_PRODUCTION_MERCHANT_ID !== "795495"
      || !process.env.PAYFAST_PRODUCTION_SECURED_KEY || process.env.PAYFAST_SANDBOX_SECURED_KEY === process.env.PAYFAST_PRODUCTION_SECURED_KEY
      || process.env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1" || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1") {
      throw new Error("PayFast production pilot initiation is disabled or merchant configuration is incomplete.");
    }
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id as Id<"users">);
    assertKycFullyVerified(user);
    if (!user || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.intentRequestKey)
      || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.attemptRequestKey)
      || !/^[A-Za-z0-9_-]{16,128}$/.test(args.pilotRequestKey)) throw new Error("Invalid production pilot payment request.");
    const booking = await ctx.db.get(args.bookingIntentId);
    const now = Date.now();
    if (!booking || booking.createdByUid !== user._id || booking.paymentStatus !== "unpaid"
      || !["approved", "approved_pending_payment"].includes(booking.status)
      || (booking.expiresAt !== undefined && booking.expiresAt <= now)
      || String(booking.pricing?.currency || "PKR") !== "PKR") throw new Error("Booking is not eligible for production pilot payment.");
    const room = await ctx.db.get(booking.matchroomId);
    const venueId = room?.zoneId ? room.zoneId as Id<"zones"> : null;
    if (!room || !venueId || room.status === "cancelled" || Number(room.scheduledStartAt || 0) <= now) {
      throw new Error("Booking venue or matchroom is no longer eligible for payment.");
    }
    const amountMinor = checkedMinorUnits(Number(booking.pricing?.totalCost || 0));
    if (amountMinor > 10_000) throw new Error("PayFast pilot transaction exceeds its approved limit.");
    const purpose = { kind: "booking_intent" as const, bookingIntentId: booking._id };
    const quote = { version: 1 as const, source: "booking_intent" as const, bookingIntentId: booking._id,
      matchroomId: booking.matchroomId, currency: "PKR" as const, amountMinor };
    const purposeIdentity = JSON.stringify(["booking_intent", String(booking._id)]);
    const requestIdentity = JSON.stringify([1, "payfast", "production", purposeIdentity, amountMinor, "PKR"]);
    const existingIntents = await ctx.db.query("paymentIntents").withIndex("by_userId_and_environment_and_requestKey", (q) => q
      .eq("userId", user._id).eq("environment", "production").eq("requestKey", args.intentRequestKey)).take(2);
    if (existingIntents.length > 1) throw new Error("Production payment intent identity requires review.");
    let intentId: Id<"paymentIntents">;
    if (existingIntents.length) {
      const row = existingIntents[0];
      if (row.requestIdentity !== requestIdentity || row.quote.amountMinor !== amountMinor || row.quote.currency !== "PKR"
        || row.purpose.kind !== "booking_intent" || row.purpose.bookingIntentId !== booking._id
        || row.quote.source !== "booking_intent" || row.quote.bookingIntentId !== booking._id || row.quote.matchroomId !== room._id) {
        throw new Error("Production payment request key conflicts with its current booking quote.");
      }
      intentId = row._id;
    } else {
      intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "production", purpose, quote,
        state: "created", requestKey: args.intentRequestKey, requestIdentity, createdAt: now, updatedAt: now });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "production", createdAt: now });
    }
    const basketId = `PF${String(intentId)}`;
    const existingAttempts = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intentId)).take(2);
    if (existingAttempts.length > 1) throw new Error("Production payment attempt identity requires review.");
    let attemptId: Id<"paymentTransactions">;
    if (existingAttempts.length) {
      const row = existingAttempts[0];
      if (row.provider !== "payfast" || row.environment !== "production" || row.userId !== user._id
        || row.payfastMerchantId !== "795495" || row.orderRefNum !== basketId || row.amountMinor !== amountMinor
        || row.currency !== "PKR" || row.attemptRequestKey !== args.attemptRequestKey || row.status !== "created"
        || row.receiptId !== undefined || row.providerReference !== undefined || row.processedAt !== undefined) {
        throw new Error("Production payment attempt conflicts with its immutable quote.");
      }
      attemptId = row._id;
    } else {
      attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId,
        attemptRequestKey: args.attemptRequestKey, payfastMerchantId: "795495", environment: "production",
        kind: "booking_intent", status: "created", userId: user._id, amount: amountMinor / 100, amountMinor,
        currency: "PKR", orderRefNum: basketId, createdAt: now, updatedAt: now });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "attempt_created", attemptId,
        environment: "production", createdAt: now });
    }
    const reservation = await reserveProductionPilotPayment(ctx, { requestKey: args.pilotRequestKey,
      providerAttemptId: basketId, payerUserId: user._id, venueId, amountMinor, intentId, paymentAttemptId: attemptId });
    return { intentId, attemptId, basketId, pilotReservationId: reservation.attemptId,
      attemptsReserved: reservation.attemptsReserved, grossReservedMinor: reservation.grossReservedMinor };
  },
});

/** Production wallet top-up uses the same quote, token, review and ledger pipeline as booking. */
export const prepareMyPayFastProductionTopUpAttempt = mutation({
  args: { amount: v.number(), venueId: v.id("zones"), intentRequestKey: v.string(),
    attemptRequestKey: v.string(), pilotRequestKey: v.string() },
  returns: v.object({ intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), basketId: v.string(),
    pilotReservationId: v.id("payfastPilotAttempts"), attemptsReserved: v.number(), grossReservedMinor: v.number() }),
  handler: async (ctx, args) => {
    if (!isPayFastPilotInitiationEnabled(process.env) || process.env.PAYFAST_PRODUCTION_MERCHANT_ID !== "795495"
      || !process.env.PAYFAST_PRODUCTION_SECURED_KEY || process.env.PAYFAST_SANDBOX_SECURED_KEY === process.env.PAYFAST_PRODUCTION_SECURED_KEY
      || process.env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1" || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1") {
      throw new Error("PayFast production pilot initiation is disabled or merchant configuration is incomplete.");
    }
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id as Id<"users">);
    assertKycFullyVerified(user);
    if (!user || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.intentRequestKey)
      || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.attemptRequestKey)
      || !/^[A-Za-z0-9_-]{16,128}$/.test(args.pilotRequestKey)) throw new Error("Invalid production pilot payment request.");
    const amountMinor = checkedMinorUnits(args.amount);
    if (amountMinor > 10_000) throw new Error("PayFast pilot transaction exceeds its approved limit.");
    const venue = await ctx.db.get(args.venueId);
    if (!venue || venue.status !== "active") throw new Error("Approved pilot venue is unavailable.");
    const purpose = { kind: "wallet_topup" as const };
    const quote = { version: 1 as const, source: "customer_topup" as const, currency: "PKR" as const, amountMinor };
    const requestIdentity = JSON.stringify([1, "payfast", "production", "wallet_topup", amountMinor, "PKR"]);
    const existingIntents = await ctx.db.query("paymentIntents").withIndex("by_userId_and_environment_and_requestKey", (q) => q
      .eq("userId", user._id).eq("environment", "production").eq("requestKey", args.intentRequestKey)).take(2);
    if (existingIntents.length > 1) throw new Error("Production payment intent identity requires review.");
    let intentId: Id<"paymentIntents">;
    if (existingIntents.length) {
      const row = existingIntents[0];
      if (row.requestIdentity !== requestIdentity || row.purpose.kind !== "wallet_topup"
        || row.quote.source !== "customer_topup" || row.quote.amountMinor !== amountMinor || row.quote.currency !== "PKR") {
        throw new Error("Production payment request key conflicts with its current wallet quote.");
      }
      intentId = row._id;
    } else {
      intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "production", purpose, quote,
        state: "created", requestKey: args.intentRequestKey, requestIdentity, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "production", createdAt: Date.now() });
    }
    const basketId = `PF${String(intentId)}`;
    const existingAttempts = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intentId)).take(2);
    if (existingAttempts.length > 1) throw new Error("Production payment attempt identity requires review.");
    let attemptId: Id<"paymentTransactions">;
    if (existingAttempts.length) {
      const row = existingAttempts[0];
      if (row.provider !== "payfast" || row.environment !== "production" || row.userId !== user._id
        || row.payfastMerchantId !== "795495" || row.kind !== "wallet_topup" || row.orderRefNum !== basketId
        || row.amountMinor !== amountMinor || row.currency !== "PKR" || row.attemptRequestKey !== args.attemptRequestKey
        || row.status !== "created" || row.receiptId !== undefined || row.providerReference !== undefined || row.processedAt !== undefined) {
        throw new Error("Production payment attempt conflicts with its immutable wallet quote.");
      }
      attemptId = row._id;
    } else {
      attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId,
        attemptRequestKey: args.attemptRequestKey, payfastMerchantId: "795495", environment: "production",
        kind: "wallet_topup", status: "created", userId: user._id, amount: amountMinor / 100, amountMinor,
        currency: "PKR", orderRefNum: basketId, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "attempt_created", attemptId,
        environment: "production", createdAt: Date.now() });
    }
    const reservation = await reserveProductionPilotPayment(ctx, { requestKey: args.pilotRequestKey,
      providerAttemptId: basketId, payerUserId: user._id, venueId: venue._id, amountMinor, intentId, paymentAttemptId: attemptId });
    return { intentId, attemptId, basketId, pilotReservationId: reservation.attemptId,
      attemptsReserved: reservation.attemptsReserved, grossReservedMinor: reservation.grossReservedMinor };
  },
});

/** Production Team Challenge funding remains purpose-bound to the agreed captain, venue and side quote. */
export const prepareMyPayFastProductionTeamChallengeAttempt = mutation({
  args: { challengeId: v.id("teamChallenges"), side: v.union(v.literal("teamA"), v.literal("teamB")), venueId: v.id("zones"),
    intentRequestKey: v.string(), attemptRequestKey: v.string(), pilotRequestKey: v.string() },
  returns: v.object({ intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), basketId: v.string(),
    pilotReservationId: v.id("payfastPilotAttempts"), attemptsReserved: v.number(), grossReservedMinor: v.number() }),
  handler: async (ctx, args) => {
    if (!isPayFastPilotInitiationEnabled(process.env) || process.env.PAYFAST_PRODUCTION_MERCHANT_ID !== "795495"
      || !process.env.PAYFAST_PRODUCTION_SECURED_KEY || process.env.PAYFAST_SANDBOX_SECURED_KEY === process.env.PAYFAST_PRODUCTION_SECURED_KEY
      || process.env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1" || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1") {
      throw new Error("PayFast production pilot initiation is disabled or merchant configuration is incomplete.");
    }
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id as Id<"users">);
    assertKycFullyVerified(user);
    if (!user || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.intentRequestKey)
      || !/^[A-Za-z0-9._:-]{1,128}$/.test(args.attemptRequestKey)
      || !/^[A-Za-z0-9_-]{16,128}$/.test(args.pilotRequestKey)) throw new Error("Invalid production pilot payment request.");
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge || String(args.side === "teamA" ? challenge.captainAUid : challenge.captainBUid) !== String(user._id)
      || !["accepted", "venue_proposed", "venue_confirmed", "admin_pending"].includes(String(challenge.status))) {
      throw new Error("Challenge payment is not available to this captain.");
    }
    const sideState = args.side === "teamA" ? challenge.teamAPaymentState : challenge.teamBPaymentState;
    if (["held", "captured"].includes(String(sideState || "unpaid"))) throw new Error("This team contribution is already funded.");
    if (args.side === "teamB" && !["held", "captured"].includes(String(challenge.teamAPaymentState || "unpaid"))) {
      throw new Error("Waiting for the challenging captain's payment before you can pay for your team.");
    }
    const agreedVenueId = ctx.db.normalizeId("zones", String(challenge.confirmedVenue?.zoneId || challenge.zoneId || ""));
    if (!agreedVenueId || agreedVenueId !== args.venueId) throw new Error("Team Challenge payment venue must match the mutually confirmed venue.");
    const venue = await ctx.db.get(args.venueId);
    if (!venue || venue.status !== "active") throw new Error("Approved pilot venue is unavailable.");
    const teamSize = Math.max(1, Math.floor(Number(challenge.maxPlayers || 0) / 2) || 1);
    const amountMinor = checkedMinorUnits(Math.ceil(Number(challenge.pricePerPlayer || 0) * teamSize));
    if (amountMinor <= 0 || amountMinor > 10_000) throw new Error("Team Challenge amount is outside the approved PayFast pilot limit.");
    const purpose = { kind: "team_challenge_hold" as const, challengeId: challenge._id, side: args.side };
    const quote = { version: 1 as const, source: "team_challenge" as const, challengeId: challenge._id,
      side: args.side, currency: "PKR" as const, amountMinor };
    const purposeIdentity = JSON.stringify(["team_challenge_hold", String(challenge._id), args.side]);
    const requestIdentity = JSON.stringify([1, "payfast", "production", purposeIdentity, amountMinor, "PKR"]);
    const existingIntents = await ctx.db.query("paymentIntents").withIndex("by_userId_and_environment_and_requestKey", (q) => q
      .eq("userId", user._id).eq("environment", "production").eq("requestKey", args.intentRequestKey)).take(2);
    if (existingIntents.length > 1) throw new Error("Production payment intent identity requires review.");
    let intentId: Id<"paymentIntents">;
    if (existingIntents.length) {
      const row = existingIntents[0];
      if (row.requestIdentity !== requestIdentity || row.purpose.kind !== "team_challenge_hold"
        || row.purpose.challengeId !== challenge._id || row.purpose.side !== args.side
        || row.quote.source !== "team_challenge" || row.quote.challengeId !== challenge._id
        || row.quote.side !== args.side || row.quote.amountMinor !== amountMinor || row.quote.currency !== "PKR") {
        throw new Error("Production payment request key conflicts with the current Team Challenge quote.");
      }
      intentId = row._id;
    } else {
      intentId = await ctx.db.insert("paymentIntents", { userId: user._id, environment: "production", purpose, quote,
        state: "created", requestKey: args.intentRequestKey, requestIdentity, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "intent_created", environment: "production", createdAt: Date.now() });
    }
    const basketId = `PF${String(intentId)}`;
    const existingAttempts = await ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intentId)).take(2);
    if (existingAttempts.length > 1) throw new Error("Production payment attempt identity requires review.");
    let attemptId: Id<"paymentTransactions">;
    if (existingAttempts.length) {
      const row = existingAttempts[0];
      if (row.provider !== "payfast" || row.environment !== "production" || row.userId !== user._id
        || row.payfastMerchantId !== "795495" || row.kind !== "wallet_topup" || row.orderRefNum !== basketId
        || row.amountMinor !== amountMinor || row.currency !== "PKR" || row.attemptRequestKey !== args.attemptRequestKey
        || row.status !== "created" || row.receiptId !== undefined || row.providerReference !== undefined || row.processedAt !== undefined) {
        throw new Error("Production payment attempt conflicts with the immutable Team Challenge quote.");
      }
      attemptId = row._id;
    } else {
      attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId,
        attemptRequestKey: args.attemptRequestKey, payfastMerchantId: "795495", environment: "production",
        kind: "wallet_topup", status: "created", userId: user._id, amount: amountMinor / 100, amountMinor,
        currency: "PKR", orderRefNum: basketId, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert("paymentEvents", { intentId, actorId: user._id, kind: "attempt_created", attemptId,
        environment: "production", createdAt: Date.now() });
    }
    const reservation = await reserveProductionPilotPayment(ctx, { requestKey: args.pilotRequestKey,
      providerAttemptId: basketId, payerUserId: user._id, venueId: venue._id, amountMinor, intentId, paymentAttemptId: attemptId });
    return { intentId, attemptId, basketId, pilotReservationId: reservation.attemptId,
      attemptsReserved: reservation.attemptsReserved, grossReservedMinor: reservation.grossReservedMinor };
  },
});

export const prepareMyPayFastTeamChallengeAttempt = mutation({
  args: { challengeId: v.id("teamChallenges"), side: v.union(v.literal("teamA"), v.literal("teamB")),
    intentRequestKey: v.string(), attemptRequestKey: v.string() },
  returns: v.object({ intent: payFastSandboxIntentViewValidator,
    attempt: v.object({ attemptId: v.id("paymentTransactions"), environment: v.literal("sandbox"), status: v.literal("created"), basketId: v.string() }) }),
  handler: async (ctx, args) => {
    assertPayFastSandboxPreparationEnabled(process.env);
    const actor = await requireCurrentUser(ctx);
    const user = await ctx.db.get("users", actor.user._id);
    assertKycFullyVerified(user);
    if (!user) throw new Error("User profile not found.");
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge || String(args.side === "teamA" ? challenge.captainAUid : challenge.captainBUid) !== String(user._id)
      || ["rejected", "expired", "completed"].includes(String(challenge.status))) {
      throw new Error("Challenge payment is not available to this captain.");
    }
    if (args.side === "teamB" && !["held", "captured"].includes(String(challenge.teamAPaymentState || "unpaid"))) {
      throw new Error("Waiting for the challenging captain's payment before you can pay for your team.");
    }
    const currentState = args.side === "teamA" ? challenge.teamAPaymentState : challenge.teamBPaymentState;
    if (["held", "captured"].includes(String(currentState || "unpaid"))) throw new Error("This team contribution is already funded.");
    const teamSize = Math.max(1, Math.floor(Number(challenge.maxPlayers || 0) / 2) || 1);
    const amountMinor = checkedMinorUnits(Math.ceil(Number(challenge.pricePerPlayer || 0) * teamSize));
    const purpose = { kind: "team_challenge_hold" as const, challengeId: challenge._id, side: args.side };
    const quote = { version: 1 as const, source: "team_challenge" as const,
      challengeId: challenge._id, side: args.side, currency: "PKR" as const, amountMinor };
    const preparedIntent = await createPayFastSandboxIntentForUser(ctx, user, {
      purpose, quote, requestKey: args.intentRequestKey,
    });
    const attempt = await beginPayFastSandboxAttemptForUser(ctx, user, {
      intentId: preparedIntent.intentId, requestKey: args.attemptRequestKey,
    });
    return { intent: preparedIntent, attempt: { ...attempt, basketId: `PF${preparedIntent.intentId}` } };
  },
});

/**
 * Owner-scoped status for the hosted sandbox preparation. Callback rows remain
 * review evidence and this query never reports a provider payment as successful.
 */
const payFastSandboxStatusValidator = v.object({
  intentId: v.id("paymentIntents"),
  attemptId: v.id("paymentTransactions"),
  basketId: v.string(),
  amountMinor: v.number(),
  currency: v.literal("PKR"),
  checkoutState: v.union(v.literal("not_requested"), v.literal("token_requesting"),
    v.literal("token_issued"), v.literal("token_outcome_unknown")),
  callbackEvidence: v.union(v.literal("none"), v.literal("needs_review"), v.literal("conflict"),
    v.literal("verified"), v.literal("failed"), v.literal("pending")),
  paymentStatus: v.union(v.literal("not_verified"), v.literal("paid"), v.literal("failed"), v.literal("pending")),
  receiptId: v.union(v.id("paymentReceipts"), v.null()),
  applicationState: v.union(v.literal("not_started"), v.literal("pending"), v.literal("review"), v.literal("applied")),
  createdAt: v.number(),
  updatedAt: v.number(),
});
type PayFastSandboxStatus = Infer<typeof payFastSandboxStatusValidator>;

async function payFastSandboxStatusForOwner(
  ctx: QueryCtx,
  attemptId: Id<"paymentTransactions">,
  ownerId: Id<"users">,
): Promise<PayFastSandboxStatus> {
  const attempt = await ctx.db.get(attemptId);
  if (!attempt || attempt.userId !== ownerId || attempt.provider !== "payfast"
    || attempt.environment !== "sandbox" || attempt.kind !== "wallet_topup" || !attempt.paymentIntentId) {
    throw new Error("PayFast payment not found.");
  }
  const intent = await ctx.db.get(attempt.paymentIntentId);
  const amountMinor = intent?.quote.amountMinor;
  if (!intent || intent.userId !== ownerId || intent.environment !== "sandbox"
    || intent.state !== "created" || intent.purpose.kind !== "wallet_topup"
    || intent.quote.version !== 1 || intent.quote.source !== "customer_topup" || intent.quote.currency !== "PKR"
    || !Number.isSafeInteger(amountMinor) || amountMinor === undefined || amountMinor <= 0
    || attempt.amountMinor !== amountMinor || attempt.amount !== amountMinor / 100 || attempt.currency !== "PKR"
    || attempt.orderRefNum !== `PF${intent._id}`
    || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", "wallet_topup", amountMinor, "PKR"])) {
    throw new Error("PayFast payment requires review.");
  }
  const [intentAttempts, orderAttempts, linkedInboxRows, basketInboxRows] = await Promise.all([
    ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2),
    ctx.db.query("paymentTransactions").withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", attempt.orderRefNum)).take(2),
    ctx.db.query("payfastIpnInbox").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2),
    ctx.db.query("payfastIpnInbox").withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", attempt.orderRefNum)).take(2),
  ]);
  if (intentAttempts.length !== 1 || intentAttempts[0]._id !== attempt._id
    || orderAttempts.length !== 1 || orderAttempts[0]._id !== attempt._id) {
    throw new Error("PayFast payment identity requires review.");
  }
  const inboxRows = Array.from(new Map([...linkedInboxRows, ...basketInboxRows]
    .map((row) => [row._id, row])).values()).slice(0, 2);
  const receipt = attempt.receiptId ? await ctx.db.get(attempt.receiptId) : null;

  const tokenState = attempt.payfastTokenRequestState;
  const checkoutState = tokenState === undefined ? "not_requested" as const
    : tokenState === "requesting" ? "token_requesting" as const
      : tokenState === "issued" ? "token_issued" as const : "token_outcome_unknown" as const;
  const callbackEvidence = inboxRows.length > 1 || inboxRows.some((row) => row.state === "conflict")
    ? "conflict" as const
    : attempt.status === "paid" && receipt?.provider === "payfast" ? "verified" as const
    : attempt.status === "failed" ? "failed" as const
      : attempt.status === "pending" && inboxRows.some((row) => row.state === "pending") ? "pending" as const
        : attempt.status !== "created" || attempt.receiptId !== undefined
    || attempt.processedAt !== undefined || inboxRows.length > 1 || inboxRows.some((row) => row.state === "conflict")
    ? "conflict" as const
    : inboxRows.length ? "needs_review" as const : "none" as const;

  return { intentId: intent._id, attemptId: attempt._id, basketId: attempt.orderRefNum,
    amountMinor, currency: "PKR", checkoutState, callbackEvidence,
    paymentStatus: receipt?.provider === "payfast" && attempt.status === "paid" ? "paid"
      : attempt.status === "failed" ? "failed" : attempt.status === "pending" ? "pending" : "not_verified",
    receiptId: receipt?.provider === "payfast" ? receipt._id : null,
    applicationState: receipt?.provider === "payfast" ? receipt.applicationState : "not_started",
    createdAt: attempt.createdAt, updatedAt: attempt.updatedAt };
}

export const getMyPayFastSandboxStatus = query({
  args: { attemptId: v.id("paymentTransactions") },
  returns: payFastSandboxStatusValidator,
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    return await payFastSandboxStatusForOwner(ctx, args.attemptId, actor.user._id);
  },
});

const payFastDomainStatusValidator = v.object({
  attemptId: v.id("paymentTransactions"), basketId: v.string(), amountMinor: v.number(),
  paymentStatus: v.union(v.literal("not_verified"), v.literal("paid"), v.literal("failed"), v.literal("pending")),
  applicationState: v.union(v.literal("not_started"), v.literal("pending"), v.literal("review"), v.literal("applied")),
  fulfillmentState: v.union(v.literal("not_started"), v.literal("pending"), v.literal("fulfilled"),
    v.literal("wallet_credit_only"), v.literal("review")),
});

export const getMyPayFastDomainStatus = query({
  args: { attemptId: v.id("paymentTransactions") },
  returns: payFastDomainStatusValidator,
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.userId !== actor.user._id || attempt.provider !== "payfast"
      || !(attempt.environment === "sandbox" || attempt.environment === "production") || !["booking_intent", "wallet_topup"].includes(String(attempt.kind))
      || !attempt.paymentIntentId) throw new Error("PayFast payment not found.");
    const intent = await ctx.db.get(attempt.paymentIntentId);
    if (!intent || intent.userId !== actor.user._id || intent.environment !== attempt.environment
      || intent.purpose.kind === "wallet_topup"
      || attempt.kind !== (intent.purpose.kind === "booking_intent" ? "booking_intent" : "wallet_topup")
      || attempt.orderRefNum !== `PF${intent._id}` || attempt.amountMinor !== intent.quote.amountMinor
      || attempt.currency !== "PKR" || attempt.amount !== intent.quote.amountMinor / 100
      || (intent.purpose.kind === "booking_intent" && (intent.quote.source !== "booking_intent"
        || intent.purpose.bookingIntentId !== intent.quote.bookingIntentId))
      || (intent.purpose.kind === "team_challenge_hold" && (intent.quote.source !== "team_challenge"
        || intent.purpose.challengeId !== intent.quote.challengeId || intent.purpose.side !== intent.quote.side))) {
      throw new Error("PayFast domain payment not found.");
    }
    const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2);
    if (receipts.length > 1) throw new Error("PayFast payment receipt requires review.");
    const receipt = receipts[0];
    if (receipt && (receipt.provider !== "payfast" || receipt.environment !== attempt.environment
      || receipt.intentId !== intent._id || receipt.attemptId !== attempt._id
      || receipt.userId !== actor.user._id || receipt.amountMinor !== intent.quote.amountMinor || receipt.currency !== "PKR")) {
      throw new Error("PayFast payment receipt requires review.");
    }
    if (receipt?.provider === "payfast" && receipt.environment === "production") {
      const [review, inbox] = await Promise.all([ctx.db.get(receipt.reconciliationEvidenceId), ctx.db.get(receipt.verificationEvidenceId)]);
      if (!review || !inbox || review.attemptId !== attempt._id || review.intentId !== intent._id
        || review.transactionId !== receipt.providerTransactionId || inbox.state !== "verified"
        || inbox.transactionId !== receipt.providerTransactionId) throw new Error("PayFast payment evidence requires review.");
    }
    return { attemptId: attempt._id, basketId: attempt.orderRefNum, amountMinor: intent.quote.amountMinor,
      paymentStatus: receipt?.provider === "payfast" && attempt.status === "paid" ? "paid" as const
        : attempt.status === "failed" ? "failed" as const : attempt.status === "pending" ? "pending" as const : "not_verified" as const,
      applicationState: receipt?.applicationState ?? "not_started" as const,
      fulfillmentState: receipt?.provider === "payfast" ? receipt.fulfillmentState ?? "not_started" as const : "not_started" as const };
  },
});

/** Owner-scoped status for any prepared production attempt, including wallet top-ups and challenge holds. */
export const getMyPayFastProductionStatus = query({
  args: { attemptId: v.id("paymentTransactions") },
  returns: v.object({ ...payFastDomainStatusValidator.fields,
    environment: v.literal("production"), purpose: paymentPurposeValidator, receiptId: v.union(v.id("paymentReceipts"), v.null()) }),
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.userId !== actor.user._id || attempt.provider !== "payfast"
      || attempt.environment !== "production" || !attempt.paymentIntentId || attempt.payfastMerchantId !== "795495") {
      throw new Error("PayFast production payment not found.");
    }
    const intent = await ctx.db.get(attempt.paymentIntentId);
    if (!intent || intent.userId !== actor.user._id || intent.environment !== "production" || intent.state !== "created"
      || attempt.orderRefNum !== `PF${intent._id}` || attempt.amountMinor !== intent.quote.amountMinor
      || attempt.amount !== intent.quote.amountMinor / 100 || attempt.currency !== "PKR" || intent.quote.currency !== "PKR"
      || (intent.purpose.kind === "wallet_topup" && (attempt.kind !== "wallet_topup" || intent.quote.source !== "customer_topup"))
      || (intent.purpose.kind === "booking_intent" && (attempt.kind !== "booking_intent" || intent.quote.source !== "booking_intent"
        || intent.purpose.bookingIntentId !== intent.quote.bookingIntentId))
      || (intent.purpose.kind === "team_challenge_hold" && (attempt.kind !== "wallet_topup" || intent.quote.source !== "team_challenge"
        || intent.purpose.challengeId !== intent.quote.challengeId || intent.purpose.side !== intent.quote.side))) {
      throw new Error("PayFast production payment linkage requires review.");
    }
    const [attempts, orderAttempts, receipts, pilots] = await Promise.all([
      ctx.db.query("paymentTransactions").withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2),
      ctx.db.query("paymentTransactions").withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", attempt.orderRefNum)).take(2),
      ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2),
      ctx.db.query("payfastPilotAttempts").withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", attempt.orderRefNum)).take(2),
    ]);
    if (attempts.length !== 1 || attempts[0]._id !== attempt._id || orderAttempts.length !== 1 || orderAttempts[0]._id !== attempt._id
      || pilots.length !== 1 || pilots[0].paymentAttemptId !== attempt._id || pilots[0].intentId !== intent._id
      || pilots[0].payerUserId !== actor.user._id || pilots[0].amountMinor !== intent.quote.amountMinor
      || receipts.length > 1) throw new Error("PayFast production payment identity requires review.");
    const receipt = receipts[0];
    if (receipt) {
      if (receipt.provider !== "payfast" || receipt.environment !== "production" || receipt.intentId !== intent._id
        || receipt.userId !== actor.user._id || receipt.amountMinor !== intent.quote.amountMinor || receipt.currency !== "PKR"
        || receipt.basketId !== attempt.orderRefNum || receipt.merchantId !== "795495") throw new Error("PayFast receipt linkage requires review.");
      const [review, inbox] = await Promise.all([ctx.db.get(receipt.reconciliationEvidenceId), ctx.db.get(receipt.verificationEvidenceId)]);
      if (!review || !inbox || review.attemptId !== attempt._id || review.intentId !== intent._id
        || review.transactionId !== receipt.providerTransactionId || review.amountMinor !== receipt.amountMinor
        || review.currency !== receipt.currency || inbox.state !== "verified" || inbox.attemptId !== attempt._id
        || inbox.transactionId !== receipt.providerTransactionId) throw new Error("PayFast production evidence requires review.");
    }
    return { attemptId: attempt._id, basketId: attempt.orderRefNum, amountMinor: intent.quote.amountMinor,
      paymentStatus: receipt && attempt.status === "paid" ? "paid" as const
        : attempt.status === "failed" ? "failed" as const : attempt.status === "pending" ? "pending" as const : "not_verified" as const,
      applicationState: receipt?.applicationState ?? "not_started" as const,
      fulfillmentState: receipt?.provider === "payfast" ? receipt.fulfillmentState ?? "not_started" as const : "not_started" as const,
      environment: "production" as const, purpose: intent.purpose, receiptId: receipt?._id ?? null };
  },
});

/** Bounded owner history for resuming or reviewing prepared sandbox attempts after app restart. */
export const listMyPayFastSandboxAttempts = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({ page: v.array(payFastSandboxStatusValidator), isDone: v.boolean(),
    continueCursor: v.string() }),
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const pageSize = args.paginationOpts.numItems;
    if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 20) {
      throw new Error("PayFast attempt page size must be an integer from 1 to 20.");
    }
    const result = await ctx.db.query("paymentTransactions")
      .withIndex("by_userId_and_provider_and_environment_and_kind_and_createdAt", (q) => q.eq("userId", actor.user._id)
        .eq("provider", "payfast").eq("environment", "sandbox").eq("kind", "wallet_topup"))
      .order("desc").paginate({ ...args.paginationOpts, numItems: pageSize });
    const page = await Promise.all(result.page.map((attempt) =>
      payFastSandboxStatusForOwner(ctx, attempt._id, actor.user._id)));
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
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
