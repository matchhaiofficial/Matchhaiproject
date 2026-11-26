import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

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
