import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

const transport = vi.hoisted(() => ({ calls: 0, fail: false, body: {} as Record<string, unknown> }));
const unexpectedNetwork = vi.fn(async () => { throw new Error("Unexpected network request in synthetic payment test"); });
// Never import or call the actual Node provider transport in this suite.
vi.mock("../convex/easypaisaNode", async () => {
  const { internalAction } = await import("../convex/_generated/server");
  const { v } = await import("convex/values");
  return { inquireRestTransaction: internalAction({ args: { orderId: v.string(), storeId: v.string() }, handler: async () => {
    transport.calls++;
    if (transport.fail) throw new Error("Synthetic transport unavailable");
    return { status: 200, ok: true, body: transport.body };
  } }) };
});

afterEach(() => {
  try { expect(unexpectedNetwork).not.toHaveBeenCalled(); }
  finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); }
});

async function fixture() {
  unexpectedNetwork.mockClear();
  vi.stubGlobal("fetch", unexpectedNetwork);
  for (const [name, value] of Object.entries({ MATCHHAI_ENV: "test", EASYPAISA_ENABLED: "1", EASYPAISA_ENV: "staging",
    CONVEX_SITE_URL: "https://example.test", EASYPAISA_STORE_ID: "synthetic-store", EASYPAISA_API_USERNAME: "synthetic-user", EASYPAISA_API_PASSWORD: "synthetic-mock-only",
    EASYPAISA_HOSTED_FALLBACK_ENABLED: "1", EASYPAISA_REQUEST_TIMEOUT_MS: "25000", POSTHOG_PROJECT_TOKEN: "" })) vi.stubEnv(name, value);
  transport.calls = 0;
  transport.fail = false;
  transport.body = { responseCode: "0000", transactionStatus: "PENDING" };
  const t = convexTest(schema, modules);
  const { ownerId, outsiderId } = await t.run(async (ctx) => {
    const user = (name: string) => ({ authId: name, email: `${name}@example.test`, fullName: "Synthetic Player", username: name,
      usernameLower: name, accountType: "player" as const, isOnline: false, walletBalance: 0, createdAt: 1, updatedAt: 1 });
    const ownerId = await ctx.db.insert("users", user("refresh_owner"));
    const outsiderId = await ctx.db.insert("users", user("refresh_outsider"));
    await ctx.db.insert("paymentTransactions", { provider: "easypaisa", kind: "wallet_topup", status: "pending", userId: ownerId,
      amount: 15, currency: "PKR", orderRefNum: "synthetic-refresh-order", checkoutToken: "synthetic-refresh-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1 });
    return { ownerId, outsiderId };
  });
  const state = () => t.run(async (ctx) => ({ payments: await ctx.db.query("paymentTransactions").take(10),
    ledger: await ctx.db.query("walletTransactions").take(10), users: await ctx.db.query("users").take(10) }));
  return { t, ownerId, outsiderId, state };
}

describe("public payment refresh authority", () => {
  test("concurrent legacy constructors reserve one global order across owners", async () => {
    const { t, ownerId, outsiderId, state } = await fixture();
    await t.run(async (ctx) => {
      for (const userId of [ownerId, outsiderId]) await ctx.db.patch(userId, { kycVerificationStatus: "verified" });
    });
    const results = await Promise.allSettled([ownerId, outsiderId].map((userId) => t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, {
      kind: "wallet_topup", userId, amount: 10, currency: "PKR", orderRefNum: "synthetic-concurrent-global", checkoutToken: `synthetic-${userId}`,
      checkoutUrl: "https://example.test/checkout", appReturnUrl: "matchhai://wallet", expiresAt: Date.now() + 600000, flow: "rest",
    })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect((await state()).payments.filter((r) => r.orderRefNum === "synthetic-concurrent-global")).toHaveLength(1);
  });

  test("concurrent legacy and mock construction cannot reserve the same global reference", async () => {
    const { t, ownerId, outsiderId } = await fixture();
    for (const [key, value] of Object.entries({ MATCHHAI_PAYMENT_MOCK_ENABLED: "1", MATCHHAI_SYNTHETIC_PAYMENT_DATA: "1",
      MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0", CONVEX_DEPLOYMENT: "dev:synthetic-payments", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
    await t.run(async (ctx) => {
      for (const userId of [ownerId, outsiderId]) await ctx.db.patch(userId, { kycVerificationStatus: "verified" });
    });
    const actor = t.withIdentity({ subject: "refresh_owner" });
    const intent = await actor.mutation(api.payments.createIntent, { purpose: { kind: "wallet_topup" }, amount: 10, currency: "PKR", requestKey: "synthetic-cross-provider" });
    const orderRefNum = `mock:${intent.intentId}`;
    const results = await Promise.allSettled([
      actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "synthetic-cross-provider" }),
      t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { kind: "wallet_topup", userId: outsiderId, amount: 10, currency: "PKR",
        orderRefNum, checkoutToken: "synthetic-cross-token", checkoutUrl: "https://example.test/checkout", appReturnUrl: "matchhai://wallet",
        expiresAt: Date.now() + 600000, flow: "rest" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const rows = await t.run((ctx) => ctx.db.query("paymentTransactions").withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum)).take(3));
    expect(rows).toHaveLength(1);
    const events = await t.run((ctx) => ctx.db.query("paymentEvents").withIndex("by_intentId", (q) => q.eq("intentId", intent.intentId)).take(3));
    expect(events.filter((event) => event.kind === "attempt_created")).toHaveLength(rows[0].provider === "mock" ? 1 : 0);
  });

  test("refused replacement order rolls back stale retirement and active pointer changes", async () => {
    const { t, ownerId, outsiderId, state } = await fixture();
    await t.run(async (ctx) => {
      const old = await ctx.db.query("paymentTransactions").first();
      if (!old) throw new Error("Missing synthetic old attempt");
      await ctx.db.patch(old._id, { expiresAt: 1, providerStatus: "FAILED", lastError: "inquiry_unverified" });
      await ctx.db.patch(ownerId, { kycVerificationStatus: "verified", activeTopupPaymentTransactionId: old._id });
      await ctx.db.insert("paymentTransactions", { provider: "mock", userId: outsiderId, kind: "wallet_topup", status: "failed", amount: 1,
        currency: "PKR", orderRefNum: "synthetic-occupied-replacement", createdAt: 1, updatedAt: 1, environment: "synthetic" });
    });
    const before = await state();
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100));
    await expect(t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { kind: "wallet_topup", userId: ownerId, amount: 10, currency: "PKR",
      orderRefNum: "synthetic-occupied-replacement", checkoutToken: "synthetic-replacement-token", checkoutUrl: "https://example.test/checkout",
      appReturnUrl: "matchhai://wallet", expiresAt: Date.now() + 600000, flow: "rest", forceNew: true })).rejects.toThrow(/reference.*review/i);
    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100))).toEqual(jobs);
  });

  test.each(["easypaisa", "mock"] as const)("legacy constructor refuses an order already occupied by %s", async (provider) => {
    const { t, ownerId, outsiderId, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(ownerId, { kycVerificationStatus: "verified" });
      await ctx.db.insert("paymentTransactions", { provider, userId: outsiderId, kind: "wallet_topup", status: "failed", amount: 1,
        currency: "PKR", orderRefNum: "synthetic-occupied-order", createdAt: 1, updatedAt: 1,
        ...(provider === "easypaisa" ? { checkoutToken: "synthetic-occupied-token", appReturnUrl: "matchhai://wallet" } : { environment: "synthetic" as const }) });
    });
    const before = await state();
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100));
    await expect(t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { kind: "wallet_topup", userId: ownerId,
      amount: 10, currency: "PKR", orderRefNum: "synthetic-occupied-order", checkoutToken: "synthetic-new-token",
      checkoutUrl: "https://example.test/checkout", appReturnUrl: "matchhai://wallet", expiresAt: Date.now() + 600000, flow: "rest" })).rejects.toThrow(/reference.*review/i);
    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100))).toEqual(jobs);
    expect(transport.calls).toBe(0);
  });

  async function mockAttemptFixture(hostedFields = false) {
    const f = await fixture();
    const mockId = await f.t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "mock", environment: "synthetic", kind: "wallet_topup", status: "pending", userId: f.ownerId,
      amount: 10, amountMinor: 1000, currency: "PKR", orderRefNum: "synthetic-mock-order",
      ...(hostedFields ? { checkoutToken: "synthetic-mock-token", appReturnUrl: "matchhai://wallet" } : {}), createdAt: Date.now(), updatedAt: 1,
    }));
    return { ...f, mockId };
  }

  test("native mock attempt needs no hosted checkout fields", async () => {
    const { t, mockId } = await mockAttemptFixture();
    const row = await t.run((ctx) => ctx.db.get(mockId));
    expect(row).toMatchObject({ provider: "mock", amountMinor: 1000, environment: "synthetic" });
    expect(row).not.toHaveProperty("checkoutToken");
    expect(row).not.toHaveProperty("appReturnUrl");
  });

  test("legacy update cannot credit a mock attempt even with complete synthetic legacy evidence", async () => {
    const { t, state } = await mockAttemptFixture(true);
    const before = await state();
    await expect(t.mutation(internal.easypaisa.applyProviderUpdate, { orderRefNum: "synthetic-mock-order", source: "inquiry", snapshot: {
      transactionStatus: "SUCCESS", responseCode: "0000", rawPayload: syntheticLegacyInquiryEvidence("synthetic-mock-order", 10, "synthetic-mock-cross-provider-receipt"),
    } })).rejects.toThrow(/provider|legacy|transaction/i);
    expect(await state()).toEqual(before);
  });

  test("legacy lookup and public refresh refuse mock attempts before inquiry", async () => {
    const { t, state } = await mockAttemptFixture(true);
    const before = await state();
    expect(await t.query(internal.easypaisa.getTransactionByOrderRef, { orderRefNum: "synthetic-mock-order" })).toBeNull();
    await expect(t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-mock-order" })).rejects.toThrow(/not found/i);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test("legacy hosted session and token mutations refuse a mock attempt", async () => {
    const { t, state } = await mockAttemptFixture(true);
    const before = await state();
    expect(await t.query(internal.easypaisa.getCheckoutSessionByToken, { token: "synthetic-mock-token" })).toBeNull();
    await t.mutation(internal.easypaisa.markRedirected, { token: "synthetic-mock-token" });
    await expect(t.mutation(internal.easypaisa.registerProviderToken, { token: "synthetic-mock-token", authToken: "synthetic-token-not-authority" })).rejects.toThrow(/not found|provider/i);
    expect(await state()).toEqual(before);
  });

  test("legacy scheduling refuses mock attempts", async () => {
    const { t, state } = await mockAttemptFixture();
    const before = await state();
    expect(await t.mutation(internal.easypaisa.scheduleNextPaymentInquiry, { orderRefNum: "synthetic-mock-order", attempt: 0 })).toBe(false);
    expect(await t.mutation(internal.easypaisa.claimProviderInquiry, { orderRefNum: "synthetic-mock-order" })).toBeNull();
    expect(await state()).toEqual(before);
  });

  test("legacy customer status/history exclude mock attempts", async () => {
    const { t, ownerId } = await mockAttemptFixture(true);
    const actor = t.withIdentity({ subject: "refresh_owner" });
    expect(await actor.query(api.easypaisa.getCheckoutStatus, { orderRefNum: "synthetic-mock-order" })).toBeNull();
    expect((await actor.query(api.easypaisa.listMyTransactions, {})).map((row) => row.orderRefNum)).toEqual(["synthetic-refresh-order"]);
    expect((await actor.query(api.wallet.listHistory, { userId: ownerId })).some((row) => row.reference === "synthetic-mock-order")).toBe(false);
    expect((await actor.query(api.wallet.listHistoryPage, { userId: ownerId })).page.some((row) => row.reference === "synthetic-mock-order")).toBe(false);
  });

  test("legacy initiation bookkeeping cannot mutate a native mock attempt", async () => {
    const { t, mockId, state } = await mockAttemptFixture(true);
    const before = await state();
    const args = { transactionId: mockId, flow: "rest", endpointPath: "/synthetic-only", requestPayload: {}, message: "Synthetic failure" };
    await t.mutation(internal.easypaisa.markCheckoutFailed, args);
    await t.mutation(internal.easypaisa.markCheckoutPendingAfterInitiateTimeout, { ...args, actionRequired: "approve_in_easypaisa" });
    expect(await state()).toEqual(before);
  });

  test("legacy forced retry cannot retire a mock attempt through an old shared pointer", async () => {
    const { t, mockId, ownerId } = await mockAttemptFixture(true);
    await t.run(async (ctx) => {
      await ctx.db.patch(mockId, { expiresAt: 1 });
      await ctx.db.patch(ownerId, { activeTopupPaymentTransactionId: mockId });
    });
    const original = await t.run((ctx) => ctx.db.get(mockId));
    const result = await t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { kind: "wallet_topup", userId: ownerId,
      amount: 10, currency: "PKR", orderRefNum: "synthetic-real-legacy-retry", checkoutToken: "synthetic-legacy-retry-token",
      checkoutUrl: "https://example.test/checkout", appReturnUrl: "matchhai://wallet", expiresAt: Date.now() + 600000, flow: "rest", forceNew: true });
    expect(result.transaction.provider).toBe("easypaisa");
    expect(await t.run((ctx) => ctx.db.get(mockId))).toEqual(original);
  });

  test("newer mock volume cannot hide an existing active legacy top-up", async () => {
    const { t, ownerId } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic legacy attempt");
      await ctx.db.patch(row._id, { expiresAt: Date.now() + 600000, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.patch(ownerId, { kycVerificationStatus: "verified" });
      for (let i = 0; i < 6; i++) await ctx.db.insert("paymentTransactions", { provider: "mock", environment: "synthetic", kind: "wallet_topup",
        status: "pending", userId: ownerId, amount: 15, amountMinor: 1500, currency: "PKR", orderRefNum: `synthetic-active-mock-${i}`,
        expiresAt: Date.now() + 600000, createdAt: Date.now(), updatedAt: Date.now() });
    });
    const context = await t.withIdentity({ subject: "refresh_owner" }).query(internal.easypaisa.getStartCheckoutContext, { kind: "wallet_topup", amount: 15 });
    expect(context.activeTransaction?.orderRefNum).toBe("synthetic-refresh-order");
    expect(transport.calls).toBe(0);
  });

  test("unsupported-provider callbacks leave attempt, money, pointers and schedules unchanged", async () => {
    const { t, state } = await mockAttemptFixture(true);
    const before = await state();
    const scheduledBefore = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100));
    expect((await t.fetch("/payments/easypaisa/ipn?orderRefNum=synthetic-mock-order&status=SUCCESS")).status).toBe(404);
    expect((await t.fetch("/payments/easypaisa/finalize?token=synthetic-mock-token&status=SUCCESS")).status).toBe(404);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(100))).toEqual(scheduledBefore);
  });

  test("cross-provider duplicate order identity fails closed before legacy financial application", async () => {
    const { t, mockId, state } = await mockAttemptFixture(true);
    await t.run((ctx) => ctx.db.patch(mockId, { orderRefNum: "synthetic-refresh-order" }));
    const before = await state();
    await expect(t.query(internal.easypaisa.getTransactionByOrderRef, { orderRefNum: "synthetic-refresh-order" })).rejects.toThrow(/unique|more than one|duplicate/i);
    await expect(t.mutation(internal.easypaisa.applyProviderUpdate, { orderRefNum: "synthetic-refresh-order", source: "inquiry", snapshot: {
      transactionStatus: "SUCCESS", responseCode: "0000", rawPayload: syntheticLegacyInquiryEvidence("synthetic-refresh-order", 15, "synthetic-order-collision-receipt"),
    } })).rejects.toThrow(/unique|more than one|duplicate/i);
    expect(await state()).toEqual(before);
  });

  test.each(["anonymous", "anonymous_with_owner_id", "outsider", "outsider_with_owner_id"])("%s cannot trigger provider inquiry or read another payment", async (mode) => {
    const { t, ownerId, state } = await fixture();
    const actor = mode.startsWith("outsider") ? t.withIdentity({ subject: "refresh_outsider" }) : t;
    const before = await state();
    await expect(actor.action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order",
      ...(mode.endsWith("owner_id") ? { userId: ownerId } : {}) })).rejects.toThrow(/auth|own|not found|mismatch/i);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test.each([false, true])("owner can refresh using authenticated identity (legacy user hint %s)", async (withHint) => {
    const { t, ownerId } = await fixture();
    const result = await t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, {
      orderRefNum: "synthetic-refresh-order", ...(withHint ? { userId: ownerId } : {}),
    });
    expect(result.status).toBe("pending");
    expect(transport.calls).toBe(1);
  });

  test("concurrent owner refreshes share one inquiry", async () => {
    const { t } = await fixture();
    const actor = t.withIdentity({ subject: "refresh_owner" });
    await Promise.all(Array.from({ length: 8 }, () => actor.action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" })));
    expect(transport.calls).toBe(1);
  });

  test("immediate repeated refresh does not bypass the shared cooldown", async () => {
    const { t } = await fixture();
    const actor = t.withIdentity({ subject: "refresh_owner" });
    await actor.action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" });
    await actor.action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" });
    expect(transport.calls).toBe(1);
  });

  test("already paid records do not trigger another provider request", async () => {
    const { t } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic payment");
      await ctx.db.patch(row._id, { status: "paid", processedAt: 1 });
    });
    expect(await t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" })).toMatchObject({ status: "paid" });
    expect(transport.calls).toBe(0);
  });

  test("HTTP callback, hosted return and owner refresh use one shared inquiry", async () => {
    const { t } = await fixture();
    const owner = t.withIdentity({ subject: "refresh_owner" });
    const results = await Promise.all([
      t.fetch("/payments/easypaisa/ipn?orderRefNum=synthetic-refresh-order&status=SUCCESS"),
      t.fetch("/payments/easypaisa/finalize?token=synthetic-refresh-token&status=SUCCESS&auth_token=synthetic-untrusted"),
      owner.action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" }),
    ]);
    expect(results[0].status).toBe(200);
    expect(results[1].status).toBe(200);
    expect(transport.calls).toBe(1);
  });

  test("expired worker generation cannot release a newer claim", async () => {
    const { t } = await fixture();
    vi.stubEnv("EASYPAISA_REQUEST_TIMEOUT_MS", "60000");
    const clock = vi.spyOn(Date, "now").mockReturnValue(2_000_000_000_000);
    const first = await t.mutation(internal.easypaisa.claimProviderInquiry, { orderRefNum: "synthetic-refresh-order" });
    expect(first?.claimed).toBe(true);
    const claimed = await t.run((ctx) => ctx.db.query("paymentTransactions").first());
    expect(claimed?.inquiryClaimExpiresAt).toBe(2_000_000_070_000);
    clock.mockReturnValue(2_000_000_070_001);
    const second = await t.mutation(internal.easypaisa.claimProviderInquiry, { orderRefNum: "synthetic-refresh-order" });
    expect(second?.claimed).toBe(true);
    if (!first || !second) throw new Error("Missing synthetic claim");
    expect(second.generation).toBe(first.generation + 1);
    expect(await t.mutation(internal.easypaisa.finishProviderInquiry, { orderRefNum: "synthetic-refresh-order", generation: first.generation })).toBe(false);
    expect((await t.mutation(internal.easypaisa.claimProviderInquiry, { orderRefNum: "synthetic-refresh-order" }))?.claimed).toBe(false);
  });

  test("transport failure releases its lease while keeping the short cooldown", async () => {
    const { t } = await fixture();
    transport.fail = true;
    await expect(t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" })).rejects.toThrow(/Synthetic transport/);
    const row = await t.run((ctx) => ctx.db.query("paymentTransactions").first());
    expect(row?.inquiryClaimExpiresAt).toBeUndefined();
    expect(row?.nextInquiryAt).toBeGreaterThan(Date.now());
    expect(row?.status).toBe("pending");
  });

  test("late complete inquiry can still credit an expired old payment", async () => {
    const { t, ownerId } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic payment");
      await ctx.db.patch(row._id, { status: "expired", expiresAt: 2 });
    });
    transport.body = { responseCode: "0000", transactionStatus: "SUCCESS", transactionId: "synthetic-late-receipt", orderRefNumber: "synthetic-refresh-order", amount: 15, currency: "PKR" };
    expect(await t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" })).toMatchObject({ status: "paid" });
    expect(await t.run((ctx) => ctx.db.get(ownerId))).toMatchObject({ walletBalance: 15 });
    expect(transport.calls).toBe(1);
  });

  test.each([0, 6])("pending scheduled recovery has a bounded continuation at attempt %s", async (attempt) => {
    const { t } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic payment");
      await ctx.db.patch(row._id, { createdAt: Date.now() - 11 * 60000, nextReconcileAt: Date.now() - 1 });
    });
    const result = await t.action(internal.easypaisa.reconcilePaymentByOrderRef, { orderRefNum: "synthetic-refresh-order", attempt });
    expect(transport.calls).toBe(1);
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10));
    expect(jobs).toHaveLength(attempt < 6 ? 1 : 0);
    expect(result).toMatchObject({ retryExhausted: attempt === 6 });
  });

  test("late pending response from an expired generation cannot replace paid evidence", async () => {
    const { t, ownerId } = await fixture();
    const clock = vi.spyOn(Date, "now").mockReturnValue(2_000_000_000_000);
    await t.mutation(internal.easypaisa.claimProviderInquiry, { orderRefNum: "synthetic-refresh-order" });
    clock.mockReturnValue(2_000_000_040_000);
    transport.body = { responseCode: "0000", transactionStatus: "SUCCESS", transactionId: "synthetic-race-receipt", orderRefNumber: "synthetic-refresh-order", amount: 15, currency: "PKR" };
    await t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" });
    const before = await t.run(async (ctx) => ({ payment: await ctx.db.query("paymentTransactions").first(), user: await ctx.db.get(ownerId), ledger: await ctx.db.query("walletTransactions").take(10) }));
    await t.mutation(internal.easypaisa.applyProviderUpdate, { orderRefNum: "synthetic-refresh-order", source: "inquiry",
      snapshot: { responseCode: "0000", transactionStatus: "PENDING", rawPayload: { rest: { inquiry: { httpStatus: 200, ok: true,
        response: { responseCode: "0000", transactionStatus: "PENDING" } } } } } });
    const after = await t.run(async (ctx) => ({ payment: await ctx.db.query("paymentTransactions").first(), user: await ctx.db.get(ownerId), ledger: await ctx.db.query("walletTransactions").take(10) }));
    expect(after).toEqual(before);
  });

  test.each(["0", "-1", "NaN", "Infinity", "0.5", "120001", "2147483648"])("invalid timeout %s refuses the claim before provider calls", async (timeout) => {
    const { t, state } = await fixture();
    vi.stubEnv("EASYPAISA_REQUEST_TIMEOUT_MS", timeout);
    const before = await state();
    await expect(t.withIdentity({ subject: "refresh_owner" }).action(api.easypaisa.syncTransactionStatus, { orderRefNum: "synthetic-refresh-order" })).rejects.toThrow(/timeout/i);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test("an early scheduled worker rearms after a newer foreground inquiry postponed the due time", async () => {
    const { t } = await fixture();
    const dueAt = Date.now() + 30000;
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic payment");
      await ctx.db.patch(row._id, { createdAt: Date.now() - 11 * 60000, nextReconcileAt: dueAt });
    });
    await t.action(internal.easypaisa.reconcilePaymentByOrderRef, { orderRefNum: "synthetic-refresh-order", attempt: 1 });
    expect(transport.calls).toBe(0);
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].scheduledTime).toBeGreaterThanOrEqual(dueAt);
  });

  test("duplicate scheduled workers reserve one inquiry and one continuation", async () => {
    const { t } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.query("paymentTransactions").first();
      if (!row) throw new Error("Missing synthetic payment");
      await ctx.db.patch(row._id, { createdAt: Date.now() - 11 * 60000, nextReconcileAt: Date.now() - 1 });
    });
    await Promise.all(Array.from({ length: 8 }, () => t.action(internal.easypaisa.reconcilePaymentByOrderRef, {
      orderRefNum: "synthetic-refresh-order", attempt: 0,
    })));
    expect(transport.calls).toBe(1);
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(10))).toHaveLength(1);
  });

  test.each([NaN, Infinity, -1, 0.5, 7])("invalid scheduled attempt %s cannot consume inquiry budget", async (attempt) => {
    const { t, state } = await fixture();
    const before = await state();
    await expect(t.action(internal.easypaisa.reconcilePaymentByOrderRef, { orderRefNum: "synthetic-refresh-order", attempt })).rejects.toThrow(/attempt/i);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });
});
