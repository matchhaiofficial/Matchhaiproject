import { convexTest } from "convex-test";
import { makeFunctionReference, type FunctionReturnType } from "convex/server";
import { v } from "convex/values";
import { internalMutation } from "../convex/_generated/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const noNetwork = vi.fn(async () => { throw new Error("Network is forbidden in synthetic intent tests"); });
afterEach(() => {
  try { expect(noNetwork).not.toHaveBeenCalled(); }
  finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

async function fixture(functionModules = modules) {
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", CONVEX_DEPLOYMENT: "dev:synthetic-payments",
    MATCHHAI_PAYMENT_MOCK_SCENARIO: "", MATCHHAI_PAYMENT_MOCK_ENABLED: "1", MATCHHAI_SYNTHETIC_PAYMENT_DATA: "1", MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
  noNetwork.mockClear();
  vi.stubGlobal("fetch", noNetwork);
  const t = convexTest(schema, functionModules);
  const { userId, otherId } = await t.run(async (ctx) => {
    const user = (name: string) => ({ authId: name, email: `${name}@example.test`, fullName: "Synthetic Player", username: name, usernameLower: name,
      accountType: "player" as const, isOnline: false, kycVerificationStatus: "verified" as const, walletBalance: 12.34, walletHeldBalance: 1, createdAt: 1, updatedAt: 1 });
    const userId = await ctx.db.insert("users", user("intent_owner"));
    const otherId = await ctx.db.insert("users", user("intent_other"));
    await ctx.db.insert("paymentTransactions", { provider: "easypaisa", kind: "wallet_topup", status: "paid", userId, amount: 10, currency: "PKR",
      orderRefNum: "synthetic-historical-intent-control", checkoutToken: "synthetic-historical-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1 });
    return { userId, otherId };
  });
  const args = { purpose: { kind: "wallet_topup" as const }, amount: 10.01, currency: "PKR" as const, requestKey: "synthetic-intent-1" };
  const actor = t.withIdentity({ subject: "intent_owner" });
  const state = () => t.run(async (ctx) => ({ intents: await ctx.db.query("paymentIntents").take(20), events: await ctx.db.query("paymentEvents").take(20),
    receipts: await ctx.db.query("paymentReceipts").take(20),
    users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(10), legacy: await ctx.db.query("paymentTransactions").take(10) }));
  return { t, actor, userId, otherId, args, state };
}

describe("owned synthetic payment status", () => {
  async function prepared(stage: "created" | "received" | "applied") {
    const f = await fixture();
    const intent = await f.actor.mutation(api.payments.createIntent, f.args);
    const attempt = await f.actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-status-attempt" });
    if (stage !== "created") {
      const receipt = await f.t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
      if (stage === "applied") await f.t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    }
    return { ...f, intent, attempt };
  }

  test.each(["created", "received", "applied"] as const)("%s status separates verification and committed application without writes", async (stage) => {
    const { actor, intent, state } = await prepared(stage);
    const before = await state();
    const view = await actor.query(api.payments.getStatus, { intentId: intent.intentId });
    expect(view).toMatchObject({ ...intent, payment: { provider: "mock", environment: "synthetic", simulation: true,
      paymentState: stage === "created" ? "created" : "paid", verificationState: stage === "created" ? "not_verified" : "synthetic",
      applicationState: stage === "created" ? "not_started" : stage === "received" ? "pending" : "applied",
      fulfillmentState: "not_applicable", successful: stage === "applied" } });
    expect(view.payment?.receiptId === null).toBe(stage === "created");
    expect(view.payment?.walletTransactionId === null).toBe(stage !== "applied");
    expect(await state()).toEqual(before);
  });

  test("completed owned evidence remains readable after write disable without exposing private context", async () => {
    const { t, actor, intent, attempt, state } = await prepared("applied");
    await t.run((ctx) => ctx.db.patch(attempt.attemptId, { authToken: "synthetic-private-status-context", providerPayload: { raw: "synthetic-private-status-context" } }));
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    const before = await state();
    const view = await actor.query(api.payments.getStatus, { intentId: intent.intentId });
    expect(view.payment).toMatchObject({ successful: true, simulation: true, applicationState: "applied" });
    expect(JSON.stringify(view)).not.toContain("synthetic-private-status-context");
    expect(JSON.stringify(view)).not.toContain("requestIdentity");
    expect(JSON.stringify(view)).not.toContain("attemptRequestKey");
    expect(await state()).toEqual(before);
  });

  test("anonymous and foreign users cannot read a completed receipt", async () => {
    const { t, intent, state } = await prepared("applied");
    const before = await state();
    await expect(t.query(api.payments.getStatus, { intentId: intent.intentId })).rejects.toThrow(/auth/i);
    await expect(t.withIdentity({ subject: "intent_other" }).query(api.payments.getStatus, { intentId: intent.intentId })).rejects.toThrow(/not found/i);
    expect(await state()).toEqual(before);
  });

  test("paid marker without a synthetic receipt never projects success", async () => {
    const { t, actor, intent, attempt, state } = await prepared("created");
    await t.run((ctx) => ctx.db.patch(attempt.attemptId, { status: "paid" }));
    const before = await state();
    await expect(actor.query(api.payments.getStatus, { intentId: intent.intentId })).rejects.toThrow(/review/i);
    expect(await state()).toEqual(before);
  });

  test("applied marker with missing ledger never projects success", async () => {
    const { t, actor, intent, state } = await prepared("applied");
    await t.run(async (ctx) => {
      const receipt = await ctx.db.query("paymentReceipts").first();
      if (!receipt?.walletTransactionId) throw new Error("Missing synthetic applied ledger");
      await ctx.db.delete(receipt.walletTransactionId);
    });
    const before = await state();
    await expect(actor.query(api.payments.getStatus, { intentId: intent.intentId })).rejects.toThrow(/ledger.*review/i);
    expect(await state()).toEqual(before);
  });

  test.each(["duplicate-attempt", "receipt-money", "foreign-owner"])("%s inconsistency cannot become customer success", async (mode) => {
    const { t, actor, intent, attempt, otherId, state } = await prepared("applied");
    await t.run(async (ctx) => {
      if (mode === "foreign-owner") await ctx.db.patch(attempt.attemptId, { userId: otherId });
      if (mode === "receipt-money") {
        const receipt = await ctx.db.query("paymentReceipts").first();
        if (!receipt) throw new Error("Missing synthetic receipt");
        await ctx.db.patch(receipt._id, { amountMinor: 1002 });
      }
      if (mode === "duplicate-attempt") {
        const row = await ctx.db.get(attempt.attemptId);
        if (!row) throw new Error("Missing synthetic attempt");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("paymentTransactions", { ...copy, orderRefNum: "synthetic-status-duplicate" });
      }
    });
    const before = await state();
    await expect(actor.query(api.payments.getStatus, { intentId: intent.intentId })).rejects.toThrow(/review|conflict/i);
    expect(await state()).toEqual(before);
  });
});

describe("atomic synthetic receipt application", () => {
  async function prepared(functionModules = modules) {
    const f = await fixture(functionModules);
    const intent = await f.actor.mutation(api.payments.createIntent, f.args);
    const attempt = await f.actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-application-attempt" });
    const receipt = await f.t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    return { ...f, intent, attempt, receipt };
  }

  test("one exact-cent credit, ledger link and audit event commit with applied receipt", async () => {
    const { t, actor, userId, intent, attempt, receipt, state } = await prepared();
    const before = await state();
    const result = await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    const after = await state();
    expect(result.applicationState).toBe("applied");
    expect(after.users.find((u) => u._id === userId)).toMatchObject({ walletBalance: 22.35, walletHeldBalance: 1 });
    expect(after.ledger).toHaveLength(1);
    expect(after.ledger[0]).toMatchObject({ _id: result.walletTransactionId, userId, amount: 10.01, type: "deposit", status: "completed",
      reference: `payment-receipt:${receipt.receiptId}`, metadata: { provider: "mock", environment: "synthetic", verification: "synthetic",
        paymentReceiptId: receipt.receiptId, paymentIntentId: intent.intentId, transactionId: attempt.attemptId, currency: "PKR" } });
    expect(after.receipts[0]).toMatchObject({ applicationState: "applied", walletTransactionId: result.walletTransactionId });
    expect(after.legacy.find((r) => r._id === attempt.attemptId)?.processedAt).toBe(after.receipts[0].appliedAt);
    expect(after.legacy.filter((r) => r.provider === "easypaisa")).toEqual(before.legacy.filter((r) => r.provider === "easypaisa"));
    expect(after.events.filter((e) => e.kind === "receipt_applied")).toHaveLength(1);
    expect(after.events.find((e) => e.kind === "receipt_applied")).toMatchObject({ receiptId: receipt.receiptId,
      walletTransactionId: result.walletTransactionId, actorKind: "synthetic_adapter" });
    expect(await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).toEqual(result);
    expect((await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).applicationState).toBe("applied");
    expect(await state()).toEqual(after);
    const history = await actor.query(api.wallet.listHistory, { userId });
    expect(history.find((r) => r.reference === `payment-receipt:${receipt.receiptId}`)).toMatchObject({ provider: "mock", title: "Simulated wallet top-up", subtitle: "Test funds" });
    expect((await t.query(api.payments.getCapabilities, {})).initiationAvailable).toBe(false);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10))).toEqual([]);
  });

  test("eight concurrent applications produce one credit and one application event", async () => {
    const { t, receipt, state, userId } = await prepared();
    const results = await Promise.all(Array.from({ length: 8 }, () => t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })));
    expect(new Set(results.map((r) => r.walletTransactionId)).size).toBe(1);
    const after = await state();
    expect(after.ledger).toHaveLength(1);
    expect(after.events.filter((r) => r.kind === "receipt_applied")).toHaveLength(1);
    expect(after.users.find((u) => u._id === userId)?.walletBalance).toBe(22.35);
  });

  test("concurrent independent receipts each credit their own exact amount", async () => {
    const { t, actor, args, receipt, userId, state } = await prepared();
    const second = await actor.mutation(api.payments.createIntent, { ...args, requestKey: "synthetic-second-credit", amount: 0.02 });
    const attempt = await actor.mutation(internal.payments.beginMockAttempt, { intentId: second.intentId, requestKey: "synthetic-second-credit" });
    const other = await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    await Promise.all([receipt.receiptId, other.receiptId].map((receiptId) => t.mutation(internal.payments.applyMockReceipt, { receiptId })));
    const after = await state();
    expect(after.ledger).toHaveLength(2);
    expect(after.users.find((u) => u._id === userId)?.walletBalance).toBe(22.37);
  });

  test("inherited foreign actor cannot redirect the stored receipt recipient", async () => {
    const { t, receipt, state, userId, otherId } = await prepared();
    const before = (await state()).users.find((u) => u._id === otherId);
    await t.withIdentity({ subject: "intent_other" }).mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    const after = await state();
    expect(after.users.find((u) => u._id === otherId)).toEqual(before);
    expect(after.ledger[0].userId).toBe(userId);
  });

  test("spending after application cannot cause a replay credit", async () => {
    const { t, receipt, state, userId } = await prepared();
    const result = await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    await t.run((ctx) => ctx.db.patch(userId, { walletBalance: 0 }));
    const before = await state();
    expect(await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).toEqual(result);
    expect(await state()).toEqual(before);
  });

  test.each(["disabled", "production", "reset"])("%s environment cannot apply funds", async (mode) => {
    const { t, receipt, state } = await prepared();
    if (mode === "disabled") vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    if (mode === "production") vi.stubEnv("CONVEX_DEPLOYMENT", "prod:synthetic-payments");
    if (mode === "reset") vi.stubEnv("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED", "1");
    const before = await state();
    await expect(t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).rejects.toThrow(/environment/i);
    expect(await state()).toEqual(before);
  });

  test.each([NaN, Infinity, -1, 0.001, Number.MAX_SAFE_INTEGER / 100])("unsafe current wallet balance %s cannot lose pending receipt or write partial credit", async (walletBalance) => {
    const { t, receipt, userId, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(userId, { walletBalance }));
    const before = await state();
    await expect(t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each(["foreign", "matching"])("an occupied %s ledger reference is never adopted as proof of unapplied receipt", async (kind) => {
    const { t, receipt, intent, attempt, userId, otherId, state } = await prepared();
    const payment = await t.run((ctx) => ctx.db.get(attempt.attemptId));
    if (!payment) throw new Error("Missing synthetic attempt");
    await t.run((ctx) => ctx.db.insert("walletTransactions", { userId: kind === "foreign" ? otherId : userId, type: "deposit", status: "completed", amount: 10.01,
      reference: `payment-receipt:${receipt.receiptId}`, createdAt: 1,
      ...(kind === "matching" ? { metadata: { source: "synthetic_payment", flow: "payment_receipt", provider: "mock", environment: "synthetic", verification: "synthetic",
        currency: "PKR", transactionId: attempt.attemptId, orderRefNum: payment.orderRefNum, paymentReceiptId: receipt.receiptId,
        paymentIntentId: intent.intentId, merchantConfigVersion: "synthetic_v1", paymentPurpose: "wallet_topup" } } : {}) }));
    const before = await state();
    await expect(t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).rejects.toThrow(/ledger.*review/i);
    expect(await state()).toEqual(before);
  });

  test("unsafe held balance leaves receipt pending without partial credit", async () => {
    const { t, receipt, userId, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(userId, { walletHeldBalance: -0.01 }));
    const before = await state();
    await expect(t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each(["missing", "amount", "owner", "metadata", "duplicate", "pointer", "timestamp", "pending-again"])("applied %s corruption refuses replay without another credit", async (mode) => {
    const { t, receipt, otherId, state } = await prepared();
    const applied = await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    await t.run(async (ctx) => {
      if (mode === "missing") await ctx.db.delete(applied.walletTransactionId);
      if (mode === "amount") await ctx.db.patch(applied.walletTransactionId, { amount: 10.02 });
      if (mode === "owner") await ctx.db.patch(applied.walletTransactionId, { userId: otherId });
      if (mode === "metadata") await ctx.db.patch(applied.walletTransactionId, { metadata: { provider: "easypaisa" } });
      if (mode === "pointer") await ctx.db.patch(receipt.receiptId, { walletTransactionId: undefined });
      if (mode === "timestamp") await ctx.db.patch(receipt.receiptId, { appliedAt: 0 });
      if (mode === "pending-again") await ctx.db.patch(receipt.receiptId, { applicationState: "pending" });
      if (mode === "duplicate") {
        const row = await ctx.db.get(applied.walletTransactionId);
        if (!row) throw new Error("Missing synthetic ledger");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("walletTransactions", copy);
      }
    });
    const before = await state();
    await expect(t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId })).rejects.toThrow(/review|conflict/i);
    expect(await state()).toEqual(before);
  });

  test("revoked KYC and suspension retain received synthetic funds without domain fulfillment", async () => {
    const { t, receipt, userId, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(userId, { kycVerificationStatus: "pending", accountStatus: "suspended", suspendedUntil: null }));
    await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    const after = await state();
    expect(after.users.find((u) => u._id === userId)).toMatchObject({ walletBalance: 22.35, walletHeldBalance: 1, accountStatus: "suspended", kycVerificationStatus: "pending" });
    expect(after.ledger.map((r) => r.type)).toEqual(["deposit"]);
  });

  test.each(["preflight_final", "auth_identity"])("incoming application stops a stale running deletion at %s", async (stage) => {
    const { t, receipt, userId, state } = await prepared();
    const jobId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("accountDeletionJobs", { userId, status: "running", stage, requestedByAdminName: "Synthetic Admin",
        requestedByAdminEmail: "synthetic-admin@example.test", verificationIdentifiers: [], shortId: "synthetic", anonEmail: "synthetic-deleted@example.test",
        processedRows: 0, attempts: 1, createdAt: 1, updatedAt: 1, priorAccountStatus: "active" });
      await ctx.db.patch(userId, { walletBalance: 0, walletHeldBalance: 0, accountStatus: "suspended", suspendedUntil: null,
        accountDeletionStatus: "running", accountDeletionJobId: id, accountDeletionStage: stage });
      return id;
    });
    const result = await t.mutation(internal.payments.applyMockReceipt, { receiptId: receipt.receiptId });
    const expectedStatus = stage === "preflight_final" ? "blocked" : "failed";
    expect(await t.run((ctx) => ctx.db.get(jobId))).toMatchObject({ status: expectedStatus, stage });
    const after = await state();
    expect(after.users.find((u) => u._id === userId)).toMatchObject({ walletBalance: 10.01, walletHeldBalance: 0,
      accountDeletionStatus: expectedStatus, accountStatus: stage === "preflight_final" ? "active" : "suspended" });
    expect(after.receipts[0]).toMatchObject({ applicationState: "applied", walletTransactionId: result.walletTransactionId });
    expect(after.ledger).toHaveLength(1);
    expect((await t.mutation(internal.accountDeletion.processAccountDeletionJob, { jobId })).status).toBe(expectedStatus);
  });

  test("outer transaction failure rolls back nested wallet credit, receipt and application event", async () => {
    const { t, receipt, state } = await prepared({ ...modules, "./testHarness.ts": async () => ({
      applyThenFail: internalMutation({ args: { receiptId: v.id("paymentReceipts") }, returns: v.null(), handler: async (ctx, args) => {
        await ctx.runMutation(internal.payments.applyMockReceipt, args);
        throw new Error("Synthetic outer application failure");
      } }),
    }) });
    const before = await state();
    const ref = makeFunctionReference<"mutation", { receiptId: typeof receipt.receiptId }>("testHarness:applyThenFail");
    await expect(t.mutation(ref, { receiptId: receipt.receiptId })).rejects.toThrow(/outer application failure/i);
    expect(await state()).toEqual(before);
  });
});

describe("internal synthetic receipt foundation", () => {
  async function prepared() {
    const f = await fixture();
    const intent = await f.actor.mutation(api.payments.createIntent, f.args);
    const attempt = await f.actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-receipt-attempt" });
    return { ...f, intent, attempt };
  }

  test("trusted mock completion records explicit synthetic evidence and pending application without credit", async () => {
    const { t, actor, attempt, intent, state } = await prepared();
    const before = await state();
    const result = await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    expect(result).toMatchObject({ verification: "synthetic", applicationState: "pending" });
    const after = await state();
    expect(after.receipts).toHaveLength(1);
    expect(after.receipts[0]).toMatchObject({ attemptId: attempt.attemptId, intentId: intent.intentId, provider: "mock",
      environment: "synthetic", scope: "synthetic_v1", verification: "synthetic", outcome: "paid", applicationState: "pending", amountMinor: 1001, currency: "PKR" });
    expect(after.events.filter((event) => event.kind === "receipt_recorded")).toHaveLength(1);
    expect(after.events.find((event) => event.kind === "receipt_recorded")).toMatchObject({ actorKind: "synthetic_adapter", receiptId: result.receiptId });
    expect(after.events.find((event) => event.kind === "receipt_recorded")).not.toHaveProperty("actorId");
    expect(after.users).toEqual(before.users);
    expect(after.ledger).toEqual(before.ledger);
    expect(after.intents).toEqual(before.intents);
    expect(after.legacy.find((row) => row._id === attempt.attemptId)).toMatchObject({ status: "paid", receiptId: result.receiptId });
    expect(after.legacy.find((row) => row._id === attempt.attemptId)).not.toHaveProperty("processedAt");
    expect(await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).toEqual(result);
    expect(await state()).toEqual(after);
    expect(await actor.query(api.payments.getStatus, { intentId: intent.intentId })).toMatchObject({ ...intent,
      payment: { paymentState: "paid", verificationState: "synthetic", applicationState: "pending", successful: false, simulation: true } });
    expect((await t.query(api.payments.getCapabilities, {})).initiationAvailable).toBe(false);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10))).toEqual([]);
  });

  test("eight concurrent mock completions persist one receipt and event", async () => {
    const { t, attempt, state } = await prepared();
    const results = await Promise.all(Array.from({ length: 8 }, () => t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })));
    expect(new Set(results.map((r) => r.receiptId)).size).toBe(1);
    expect((await state()).receipts).toHaveLength(1);
    expect((await state()).events.filter((event) => event.kind === "receipt_recorded")).toHaveLength(1);
  });

  test("a receipt reference held by another attempt cannot be reused", async () => {
    const { t, actor, args, attempt, state } = await prepared();
    const secondIntent = await actor.mutation(api.payments.createIntent, { ...args, requestKey: "synthetic-second-receipt" });
    const secondAttempt = await actor.mutation(internal.payments.beginMockAttempt, { intentId: secondIntent.intentId, requestKey: "synthetic-second-receipt" });
    const secondReceipt = await t.mutation(internal.payments.recordMockReceipt, { attemptId: secondAttempt.attemptId });
    await t.run((ctx) => ctx.db.patch(secondReceipt.receiptId, { reference: `synthetic:${attempt.attemptId}` }));
    const before = await state();
    await expect(t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).rejects.toThrow(/review/i);
    expect(await state()).toEqual(before);
  });

  test.each(["disabled", "production", "reset"])("%s environment refuses completion without writes", async (mode) => {
    const { t, attempt, state } = await prepared();
    if (mode === "disabled") vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    if (mode === "production") vi.stubEnv("CONVEX_DEPLOYMENT", "prod:synthetic-payments");
    if (mode === "reset") vi.stubEnv("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED", "1");
    const before = await state();
    await expect(t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).rejects.toThrow(/environment/i);
    expect(await state()).toEqual(before);
  });

  test("legacy attempt cannot acquire synthetic receipt authority", async () => {
    const { t, state } = await prepared();
    const before = await state();
    const legacy = before.legacy.find((row) => row.provider === "easypaisa");
    if (!legacy) throw new Error("Missing synthetic historical control");
    await expect(t.mutation(internal.payments.recordMockReceipt, { attemptId: legacy._id })).rejects.toThrow(/synthetic.*not found/i);
    expect(await state()).toEqual(before);
  });

  test.each(["amount", "currency", "owner", "quote", "order", "terminal", "processed", "duplicate-attempt", "duplicate-order"])("%s conflicting completion requires review", async (mode) => {
    const { t, attempt, intent, otherId, state } = await prepared();
    await t.run(async (ctx) => {
      if (mode === "amount") await ctx.db.patch(attempt.attemptId, { amount: 99 });
      if (mode === "currency") await ctx.db.patch(attempt.attemptId, { currency: "USD" });
      if (mode === "owner") await ctx.db.patch(attempt.attemptId, { userId: otherId });
      if (mode === "quote") await ctx.db.patch(intent.intentId, { quote: { ...intent.quote, amountMinor: 1100 } });
      if (mode === "order") await ctx.db.patch(attempt.attemptId, { orderRefNum: "synthetic-conflicting-order" });
      if (mode === "terminal") await ctx.db.patch(attempt.attemptId, { status: "failed" });
      if (mode === "processed") await ctx.db.patch(attempt.attemptId, { processedAt: 0 });
      if (mode === "duplicate-attempt" || mode === "duplicate-order") {
        const row = await ctx.db.get(attempt.attemptId);
        if (!row) throw new Error("Missing synthetic attempt");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("paymentTransactions", { ...copy, ...(mode === "duplicate-attempt" ? { orderRefNum: "synthetic-duplicate-attempt" } : { paymentIntentId: undefined }) });
      }
    });
    const before = await state();
    await expect(t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).rejects.toThrow(/review/i);
    expect(await state()).toEqual(before);
  });

  test.each(["amount", "owner", "intent", "reference", "pointer", "duplicate"])("%s receipt corruption refuses replay", async (mode) => {
    const { t, attempt, actor, args, otherId, state } = await prepared();
    const otherIntent = await actor.mutation(api.payments.createIntent, { ...args, requestKey: "synthetic-other-intent" });
    const result = await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    await t.run(async (ctx) => {
      if (mode === "amount") await ctx.db.patch(result.receiptId, { amountMinor: 1002 });
      if (mode === "owner") await ctx.db.patch(result.receiptId, { userId: otherId });
      if (mode === "intent") await ctx.db.patch(result.receiptId, { intentId: otherIntent.intentId });
      if (mode === "reference") await ctx.db.patch(result.receiptId, { reference: "synthetic-conflicting-receipt" });
      if (mode === "pointer") await ctx.db.patch(attempt.attemptId, { receiptId: undefined });
      if (mode === "duplicate") {
        const row = await ctx.db.get(result.receiptId);
        if (!row) throw new Error("Missing synthetic receipt");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("paymentReceipts", { ...copy, reference: "synthetic-duplicate-receipt" });
      }
    });
    const before = await state();
    await expect(t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).rejects.toThrow(/conflict|review/i);
    expect(await state()).toEqual(before);
  });

  test("late synthetic receipt records liability after KYC revocation and suspension", async () => {
    const { t, attempt, userId, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(userId, { kycVerificationStatus: "pending", accountStatus: "suspended", suspendedUntil: null }));
    const before = await state();
    expect((await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId })).applicationState).toBe("pending");
    expect((await state()).users).toEqual(before.users);
    expect((await state()).ledger).toEqual(before.ledger);
  });

  test.each(["preflight_basics", "preflight_final"])("pending receipt blocks deletion at %s even after attempt becomes paid", async (stage) => {
    const { t, attempt, userId } = await prepared();
    await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    const jobId = await t.run(async (ctx) => {
      await ctx.db.patch(userId, { walletBalance: 0, walletHeldBalance: 0 });
      return ctx.db.insert("accountDeletionJobs", { userId, status: "queued", stage, requestedByAdminName: "Synthetic Admin",
        requestedByAdminEmail: "synthetic-admin@example.test", verificationIdentifiers: [], shortId: "synthetic", anonEmail: "synthetic-deleted@example.test",
        processedRows: 0, attempts: 0, createdAt: 1, updatedAt: 1, priorAccountStatus: "active" });
    });
    expect((await t.mutation(internal.accountDeletion.processAccountDeletionJob, { jobId })).status).toBe("blocked");
    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.error).toMatch(/receipt.*financial application/i);
    expect(await t.run((ctx) => ctx.db.query("paymentReceipts").take(10))).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(userId))).not.toBeNull();
  });

  test("another owner's pending receipt does not block an otherwise clear deletion preflight", async () => {
    const { t, attempt, otherId } = await prepared();
    await t.mutation(internal.payments.recordMockReceipt, { attemptId: attempt.attemptId });
    const jobId = await t.run(async (ctx) => {
      await ctx.db.patch(otherId, { walletBalance: 0, walletHeldBalance: 0 });
      return ctx.db.insert("accountDeletionJobs", { userId: otherId, status: "queued", stage: "preflight_basics", requestedByAdminName: "Synthetic Admin",
        requestedByAdminEmail: "synthetic-admin@example.test", verificationIdentifiers: [], shortId: "synthetic", anonEmail: "synthetic-deleted@example.test",
        processedRows: 0, attempts: 0, createdAt: 1, updatedAt: 1, priorAccountStatus: "active" });
    });
    await t.mutation(internal.accountDeletion.processAccountDeletionJob, { jobId });
    expect(await t.run((ctx) => ctx.db.get(jobId))).toMatchObject({ status: "running", stage: "preflight_accepted_requests" });
    expect(await t.run((ctx) => ctx.db.query("paymentReceipts").take(10))).toHaveLength(1);
  });
});

describe("internal synthetic attempt construction", () => {
  test("reset opt-in disables quote and attempt writes while keeping owned history readable", async () => {
    const { t, actor, args, state } = await fixture();
    const intent = await actor.mutation(api.payments.createIntent, args);
    vi.stubEnv("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED", "1");
    const before = await state();
    expect((await t.query(api.payments.getCapabilities, {})).syntheticIntentCreation).toBe(false);
    await expect(actor.mutation(api.payments.createIntent, { ...args, requestKey: "synthetic-reset-conflict" })).rejects.toThrow(/environment/i);
    await expect(actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-reset-conflict" })).rejects.toThrow(/environment/i);
    expect(await actor.query(api.payments.getStatus, { intentId: intent.intentId })).toEqual(intent);
    expect(await state()).toEqual(before);
    vi.stubEnv("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED", "0");
    expect((await actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-reset-conflict" })).status).toBe("created");
  });

  async function prepared() {
    const f = await fixture();
    const intent = await f.actor.mutation(api.payments.createIntent, f.args);
    return { ...f, intent, attemptArgs: { intentId: intent.intentId, requestKey: "synthetic-attempt-1" } };
  }

  test("stores one quote-bound attempt and audit event before any transport or financial effect", async () => {
    const { t, actor, intent, attemptArgs, state, userId } = await prepared();
    const before = await state();
    const result = await actor.mutation(internal.payments.beginMockAttempt, attemptArgs);
    const row = await t.run((ctx) => ctx.db.get(result.attemptId));
    expect(row).toMatchObject({ provider: "mock", environment: "synthetic", paymentIntentId: intent.intentId,
      userId, amount: 10.01, amountMinor: 1001, currency: "PKR", status: "created" });
    expect(row).not.toHaveProperty("checkoutToken");
    expect(row).not.toHaveProperty("appReturnUrl");
    expect(row).not.toHaveProperty("providerPayload");
    const after = await state();
    expect(after.users).toEqual(before.users);
    expect(after.ledger).toEqual(before.ledger);
    expect(after.intents).toEqual(before.intents);
    expect(after.legacy.filter((r) => r.provider === "easypaisa")).toEqual(before.legacy);
    expect(after.events).toHaveLength(2);
    expect(after.events.find((event) => event.kind === "attempt_created")).toMatchObject({ attemptId: result.attemptId, actorId: userId });
    expect(await actor.mutation(internal.payments.beginMockAttempt, attemptArgs)).toEqual(result);
    expect(await state()).toEqual(after);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10))).toEqual([]);
    expect((await t.query(api.payments.getCapabilities, {})).initiationAvailable).toBe(false);
  });

  test("eight concurrent exact retries create one attempt and event", async () => {
    const { actor, attemptArgs, state } = await prepared();
    const results = await Promise.all(Array.from({ length: 8 }, () => actor.mutation(internal.payments.beginMockAttempt, attemptArgs)));
    expect(new Set(results.map((r) => r.attemptId)).size).toBe(1);
    expect((await state()).legacy.filter((r) => r.provider === "mock")).toHaveLength(1);
    expect((await state()).events.filter((r) => r.kind === "attempt_created")).toHaveLength(1);
  });

  test("different attempt keys cannot create a second attempt for one intent", async () => {
    const { actor, attemptArgs, state } = await prepared();
    const results = await Promise.allSettled(["first", "second"].map((requestKey) => actor.mutation(internal.payments.beginMockAttempt, { ...attemptArgs, requestKey })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect((await state()).legacy.filter((r) => r.provider === "mock")).toHaveLength(1);
    expect((await state()).events.filter((r) => r.kind === "attempt_created")).toHaveLength(1);
  });

  test.each(["anonymous", "foreign", "kyc", "suspended", "disabled", "production", "nonsynthetic"])("%s cannot construct an attempt", async (mode) => {
    const { t, actor, userId, attemptArgs, state } = await prepared();
    if (mode === "kyc") await t.run((ctx) => ctx.db.patch(userId, { kycVerificationStatus: "pending" }));
    if (mode === "suspended") await t.run((ctx) => ctx.db.patch(userId, { accountStatus: "suspended", suspendedUntil: null }));
    if (mode === "disabled") vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    if (mode === "production") vi.stubEnv("CONVEX_DEPLOYMENT", "prod:synthetic-payments");
    if (mode === "nonsynthetic") vi.stubEnv("MATCHHAI_SYNTHETIC_PAYMENT_DATA", "0");
    const before = await state();
    const caller = mode === "anonymous" ? t : mode === "foreign" ? t.withIdentity({ subject: "intent_other" }) : actor;
    await expect(caller.mutation(internal.payments.beginMockAttempt, attemptArgs)).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each([0, -1, 1.001, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("corrupt stored quote minor amount %s cannot construct", async (amountMinor) => {
    const { t, actor, intent, attemptArgs, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(intent.intentId, { quote: { ...intent.quote, amountMinor } }));
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, attemptArgs)).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("valid cents with conflicting stored quote fingerprint require review", async () => {
    const { t, actor, intent, attemptArgs, state } = await prepared();
    await t.run((ctx) => ctx.db.patch(intent.intentId, { quote: { ...intent.quote, amountMinor: 2000 } }));
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, attemptArgs)).rejects.toThrow(/quote.*review/i);
    expect(await state()).toEqual(before);
  });

  test.each(["easypaisa", "mock"] as const)("global order reference occupied by %s cannot be reused", async (provider) => {
    const { t, actor, userId, otherId, intent, attemptArgs, state } = await prepared();
    await t.run((ctx) => ctx.db.insert("paymentTransactions", { provider, userId: otherId, kind: "wallet_topup", status: "failed",
      amount: 77, currency: "PKR", orderRefNum: `mock:${intent.intentId}`, createdAt: 1, updatedAt: 1,
      ...(provider === "easypaisa" ? { checkoutToken: "synthetic-collision", appReturnUrl: "matchhai://wallet" } : { environment: "synthetic" as const }) }));
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, attemptArgs)).rejects.toThrow(/reference.*review/i);
    expect(await state()).toEqual(before);
    expect(userId).not.toBe(otherId);
  });

  test.each(["amount", "owner", "provider", "status", "processed", "hosted", "order", "duplicate"])("%s attempt corruption refuses retry without writes", async (mode) => {
    const { t, actor, otherId, attemptArgs, state } = await prepared();
    const result = await actor.mutation(internal.payments.beginMockAttempt, attemptArgs);
    await t.run(async (ctx) => {
      if (mode === "amount") await ctx.db.patch(result.attemptId, { amountMinor: 1002 });
      if (mode === "owner") await ctx.db.patch(result.attemptId, { userId: otherId });
      if (mode === "provider") await ctx.db.patch(result.attemptId, { provider: "easypaisa" });
      if (mode === "status") await ctx.db.patch(result.attemptId, { status: "paid" });
      if (mode === "processed") await ctx.db.patch(result.attemptId, { processedAt: 0 });
      if (mode === "hosted") await ctx.db.patch(result.attemptId, { checkoutToken: "synthetic-hosted-conflict" });
      if (mode === "order") await ctx.db.patch(result.attemptId, { orderRefNum: "synthetic-conflicting-order" });
      if (mode === "duplicate") {
        const row = await ctx.db.get(result.attemptId);
        if (!row) throw new Error("Missing synthetic attempt");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("paymentTransactions", { ...copy, orderRefNum: "synthetic-duplicate-attempt" });
      }
    });
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, attemptArgs)).rejects.toThrow(/review|conflict/i);
    expect(await state()).toEqual(before);
  });

  test.each(["", "a b", "x".repeat(129)])("invalid attempt key %s has no write", async (requestKey) => {
    const { actor, attemptArgs, state } = await prepared();
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, { ...attemptArgs, requestKey })).rejects.toThrow(/key/i);
    expect(await state()).toEqual(before);
  });
});

describe("provider-independent synthetic intent foundation", () => {
  test("an immutable quote and creation event are persisted once without financial application", async () => {
    const { t, actor, args, state } = await fixture();
    const before = await state();
    const view = await actor.mutation(api.payments.createIntent, args);
    expect(view).toMatchObject({ environment: "synthetic", state: "created", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 1001 } });
    const first = await state();
    expect(await actor.mutation(api.payments.createIntent, args)).toEqual(view);
    expect(await actor.query(api.payments.getStatus, { intentId: view.intentId })).toEqual(view);
    expect(await state()).toEqual(first);
    expect(first.users).toEqual(before.users);
    expect(first.ledger).toEqual(before.ledger);
    expect(first.legacy).toEqual(before.legacy);
    expect(first.events).toHaveLength(1);
    expect(await t.query(api.payments.getCapabilities, {})).toEqual({ syntheticIntentCreation: true, initiationAvailable: false,
      unavailableReason: "payment_simulation_unavailable" });
    expect(JSON.stringify(view)).not.toContain("requestIdentity");
    expect(JSON.stringify(view)).not.toContain(args.requestKey);
  });

  test("concurrent same-key creation persists one quote/event", async () => {
    const { actor, args, state } = await fixture();
    const views = await Promise.all(Array.from({ length: 8 }, () => actor.mutation(api.payments.createIntent, args)));
    expect(views.every((view) => view.intentId === views[0].intentId)).toBe(true);
    expect((await state()).intents).toHaveLength(1);
    expect((await state()).events).toHaveLength(1);
  });

  test("changed amount on the same request key cannot replace its quote", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.payments.createIntent, args);
    const before = await state();
    await expect(actor.mutation(api.payments.createIntent, { ...args, amount: 10.02 })).rejects.toThrow(/different financial/i);
    expect(await state()).toEqual(before);
  });

  test("anonymous creation/status and another owner's status are denied", async () => {
    const { t, actor, args, state } = await fixture();
    const view = await actor.mutation(api.payments.createIntent, args);
    const before = await state();
    await expect(t.mutation(api.payments.createIntent, args)).rejects.toThrow(/auth/i);
    await expect(t.query(api.payments.getStatus, { intentId: view.intentId })).rejects.toThrow(/auth/i);
    await expect(t.withIdentity({ subject: "intent_other" }).query(api.payments.getStatus, { intentId: view.intentId })).rejects.toThrow(/not found/i);
    expect(await state()).toEqual(before);
  });

  test.each(["pending", "suspended"])("%s identity cannot create an intent", async (mode) => {
    const { t, actor, userId, args, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(userId, mode === "pending" ? { kycVerificationStatus: "pending" } : { accountStatus: "suspended", suspendedUntil: null }));
    const before = await state();
    await expect(actor.mutation(api.payments.createIntent, args)).rejects.toThrow(/verification|suspended/i);
    expect(await state()).toEqual(before);
  });

  test.each([NaN, Infinity, -Infinity, 0, -1, 0.001, Number.MAX_SAFE_INTEGER])("invalid amount %s creates no quote/event", async (amount) => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.payments.createIntent, { ...args, amount })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each(["", " ", "bad/key", "x".repeat(129)])("invalid request key %j creates no quote/event", async (requestKey) => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.payments.createIntent, { ...args, requestKey })).rejects.toThrow(/request key/i);
    expect(await state()).toEqual(before);
  });

  test.each([
    ["MATCHHAI_ENV", "production"], ["MATCHHAI_ENV", "staging"], ["CONVEX_DEPLOYMENT", "prod:synthetic-payments"],
    ["CONVEX_DEPLOYMENT", ""], ["MATCHHAI_PAYMENT_MOCK_ENABLED", "0"], ["MATCHHAI_SYNTHETIC_PAYMENT_DATA", "0"],
  ])("%s=%s fails closed", async (key, value) => {
    const { t, actor, args, state } = await fixture();
    vi.stubEnv(key, value);
    const before = await state();
    expect((await t.query(api.payments.getCapabilities, {})).syntheticIntentCreation).toBe(false);
    await expect(actor.mutation(api.payments.createIntent, args)).rejects.toThrow(/unavailable/i);
    expect(await state()).toEqual(before);
  });

  test("an owner can still inspect their quote after synthetic initiation is disabled", async () => {
    const { actor, args } = await fixture();
    const view = await actor.mutation(api.payments.createIntent, args);
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    expect(await actor.query(api.payments.getStatus, { intentId: view.intentId })).toEqual(view);
  });

  test("owner scopes permit the same customer key without sharing intent identity", async () => {
    const { t, actor, args, state } = await fixture();
    const first = await actor.mutation(api.payments.createIntent, args);
    const second = await t.withIdentity({ subject: "intent_other" }).mutation(api.payments.createIntent, args);
    expect(first.intentId).not.toBe(second.intentId);
    expect((await state()).intents).toHaveLength(2);
  });

  test("runtime validation rejects unsupported purpose and currency", async () => {
    const { actor, args, state } = await fixture();
    const raw = makeFunctionReference<"mutation", { purpose: { kind: string }; amount: number; currency: string; requestKey: string }>("payments:createIntent");
    const before = await state();
    await expect(actor.mutation(raw, { ...args, currency: "USD" })).rejects.toThrow();
    await expect(actor.mutation(raw, { ...args, purpose: { kind: "booking_intent" } })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("duplicate stored key evidence requires review without financial writes", async () => {
    const { t, actor, args, state } = await fixture();
    await actor.mutation(api.payments.createIntent, args);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentIntents").first();
      if (!row) throw new Error("Missing synthetic intent");
      const { _id, _creationTime, ...copy } = row;
      await ctx.db.insert("paymentIntents", copy);
    });
    const before = await state();
    await expect(actor.mutation(api.payments.createIntent, args)).rejects.toThrow(/review/i);
    expect(await state()).toEqual(before);
  });

  test("history pages recover every owned quote without leaking another owner or request identity", async () => {
    const { t, actor, args } = await fixture();
    const expected = [];
    for (let i = 0; i < 7; i++) expected.push(await actor.mutation(api.payments.createIntent, { ...args, requestKey: `synthetic-history-${i}` }));
    await t.withIdentity({ subject: "intent_other" }).mutation(api.payments.createIntent, args);
    const seen: string[] = [];
    let cursor: string | null = null;
    let done = false;
    for (let pageNumber = 0; pageNumber < 4 && !done; pageNumber++) {
      const result: FunctionReturnType<typeof api.payments.listMyHistory> = await actor.query(api.payments.listMyHistory, { paginationOpts: { cursor, numItems: 3 } });
      expect(result.page.length).toBeLessThanOrEqual(3);
      expect(JSON.stringify(result)).not.toContain("requestKey");
      expect(JSON.stringify(result)).not.toContain("requestIdentity");
      seen.push(...result.page.map((view) => view.intentId));
      cursor = result.continueCursor;
      done = result.isDone;
    }
    expect(done).toBe(true);
    expect(seen).toEqual(expected.reverse().map((view) => view.intentId));
    expect(new Set(seen).size).toBe(7);
  });

  test.each([0, -1, 0.5, 51, Infinity, NaN])("history rejects unsafe page size %s", async (numItems) => {
    const { actor, state } = await fixture();
    const before = await state();
    await expect(actor.query(api.payments.listMyHistory, { paginationOpts: { numItems, cursor: null } })).rejects.toThrow(/page size/i);
    expect(await state()).toEqual(before);
  });

  test("history requires identity and remains available when synthetic creation is disabled", async () => {
    const { t, actor, args } = await fixture();
    const view = await actor.mutation(api.payments.createIntent, args);
    const queryArgs = { paginationOpts: { numItems: 50, cursor: null } };
    await expect(t.query(api.payments.listMyHistory, queryArgs)).rejects.toThrow(/auth/i);
    expect((await t.withIdentity({ subject: "intent_other" }).query(api.payments.listMyHistory, queryArgs)).page).toEqual([]);
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    expect((await actor.query(api.payments.listMyHistory, queryArgs)).page).toEqual([
      expect.objectContaining({
        intentId: view.intentId,
        amountMinor: view.quote.amountMinor,
        currency: "PKR",
        createdAt: view.createdAt,
        status: "created",
        verification: "not_verified",
        application: "not_started",
        reference: null,
      }),
    ]);
  });

  test("another owner's cursor never exposes their quotes", async () => {
    const { t, actor, args } = await fixture();
    const own = await actor.mutation(api.payments.createIntent, args);
    const other = t.withIdentity({ subject: "intent_other" });
    for (let i = 0; i < 2; i++) await other.mutation(api.payments.createIntent, { ...args, requestKey: `synthetic-foreign-cursor-${i}` });
    const otherPage = await other.query(api.payments.listMyHistory, { paginationOpts: { numItems: 1, cursor: null } });
    expect(otherPage.isDone).toBe(false);
    const result = await actor.query(api.payments.listMyHistory, { paginationOpts: { numItems: 1, cursor: otherPage.continueCursor } })
      .catch((error: unknown) => {
        if (!(error instanceof Error)) throw error;
        expect(error.message).toMatch(/cursor|pagination/i);
        return null;
      });
    if (result) expect(result.page.every((view) => view.intentId === own.intentId)).toBe(true);
  });
});
