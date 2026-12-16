import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const noNetwork = vi.fn(async () => { throw new Error("Network is forbidden in PayFast intent preparation tests"); });

afterEach(() => {
  try { expect(noNetwork).not.toHaveBeenCalled(); }
  finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

async function fixture() {
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", CONVEX_DEPLOYMENT: "dev:payfast-intents",
    CONVEX_CLOUD_URL: "https://hip-newt-300.convex.cloud", CONVEX_SITE_URL: "https://hip-newt-300.convex.site",
    PAYFAST_HOSTED_CHECKOUT_ENABLED: "1", PAYFAST_ENV: "sandbox", PAYFAST_SANDBOX_MERCHANT_ID: "14833",
    PAYFAST_SANDBOX_SECURED_KEY: "synthetic-test-only-key", MATCHHAI_PAYMENT_MOCK_ENABLED: "1",
    MATCHHAI_SYNTHETIC_PAYMENT_DATA: "1", MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", noNetwork);
  noNetwork.mockClear();
  const t = convexTest(schema, modules);
  const { userId, otherId } = await t.run(async (ctx) => {
    const user = (name: string) => ({ authId: name, email: `${name}@example.test`, fullName: "PayFast Player", username: name,
      usernameLower: name, accountType: "player" as const, isOnline: false, kycVerificationStatus: "verified" as const,
      walletBalance: 12.34, walletHeldBalance: 1, createdAt: 1, updatedAt: 1 });
    return { userId: await ctx.db.insert("users", user("payfast_owner")), otherId: await ctx.db.insert("users", user("payfast_other")) };
  });
  const actor = t.withIdentity({ subject: "payfast_owner" });
  const args = { purpose: { kind: "wallet_topup" as const }, amount: 15, currency: "PKR" as const, requestKey: "payfast-intent-1" };
  const state = () => t.run(async (ctx) => ({ intents: await ctx.db.query("paymentIntents").take(20),
    events: await ctx.db.query("paymentEvents").take(30), attempts: await ctx.db.query("paymentTransactions").take(30),
    users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(20) }));
  return { t, actor, userId, otherId, args, state };
}

describe("PayFast sandbox intent and attempt preparation", () => {
  test("feature and isolated-deployment gates fail closed without writes", async () => {
    const { actor, args, state } = await fixture();
    const before = await state();
    vi.stubEnv("PAYFAST_HOSTED_CHECKOUT_ENABLED", "0");
    await expect(actor.mutation(internal.payments.createPayFastSandboxIntent, args)).rejects.toThrow(/unavailable/i);
    expect(await state()).toEqual(before);
    vi.stubEnv("PAYFAST_HOSTED_CHECKOUT_ENABLED", "1");
    vi.stubEnv("PAYFAST_ENV", "production");
    await expect(actor.mutation(internal.payments.createPayFastSandboxIntent, args)).rejects.toThrow(/unavailable/i);
    expect(await state()).toEqual(before);
    vi.stubEnv("PAYFAST_ENV", "sandbox");
    vi.stubEnv("CONVEX_DEPLOYMENT", "prod:payfast-intents");
    vi.stubEnv("CONVEX_CLOUD_URL", "https://other-deployment.convex.cloud");
    vi.stubEnv("CONVEX_SITE_URL", "https://other-deployment.convex.site");
    await expect(actor.mutation(internal.payments.createPayFastSandboxIntent, args)).rejects.toThrow(/unavailable/i);
    expect(await state()).toEqual(before);
  });

  test("concurrent same-key requests create one sandbox quote and audit event without financial effects", async () => {
    const { actor, args, state, userId } = await fixture();
    const before = await state();
    const views = await Promise.all(Array.from({ length: 8 }, () =>
      actor.mutation(internal.payments.createPayFastSandboxIntent, args)));
    expect(views.every((view) => view.intentId === views[0].intentId)).toBe(true);
    expect(views[0]).toMatchObject({ environment: "sandbox", state: "created", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 1500 } });
    const after = await state();
    expect(after.intents).toHaveLength(1);
    expect(after.events).toHaveLength(1);
    expect(after.events[0]).toMatchObject({ kind: "intent_created", environment: "sandbox", actorId: userId });
    expect(after.attempts).toHaveLength(0);
    expect(after.users).toEqual(before.users);
    expect(after.ledger).toEqual(before.ledger);
    expect(noNetwork).not.toHaveBeenCalled();
  });

  test("a request key cannot be rebound to a different amount or purpose", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    const before = await state();
    await expect(actor.mutation(internal.payments.createPayFastSandboxIntent, { ...args, amount: 15.01 }))
      .rejects.toThrow(/different financial/i);
    expect(await state()).toEqual(before);
  });

  test("anonymous and non-KYC users cannot create sandbox intents; identity is owner-derived", async () => {
    const { t, actor, args, userId, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.payments.createPayFastSandboxIntent, args)).rejects.toThrow(/auth/i);
    const otherView = await t.withIdentity({ subject: "payfast_other" })
      .mutation(internal.payments.createPayFastSandboxIntent, args);
    const ownerView = await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    expect(otherView.intentId).not.toBe(ownerView.intentId);
    await t.run((ctx) => ctx.db.patch(userId, { kycVerificationStatus: "pending" }));
    const afterOther = await state();
    await expect(actor.mutation(internal.payments.createPayFastSandboxIntent, { ...args, requestKey: "not-kyc" }))
      .rejects.toThrow(/verification/i);
    expect((await state()).intents).toEqual(afterOther.intents);
    expect(before.intents).toHaveLength(0);
  });

  test("attempt creation is globally reference-checked and idempotent, with no token or financial application", async () => {
    const { actor, args, state, userId } = await fixture();
    const intent = await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    const attemptArgs = { intentId: intent.intentId, requestKey: "payfast-attempt-1" };
    const first = await actor.mutation(internal.payments.beginPayFastSandboxAttempt, attemptArgs);
    const afterFirst = await state();
    const retry = await actor.mutation(internal.payments.beginPayFastSandboxAttempt, attemptArgs);
    expect(retry).toEqual(first);
    const afterRetry = await state();
    await expect(actor.mutation(internal.payments.beginPayFastSandboxAttempt, { ...attemptArgs, requestKey: "changed-key" }))
      .rejects.toThrow(/conflicts/i);
    expect(await state()).toEqual(afterRetry);
    expect(afterRetry.attempts).toHaveLength(1);
    expect(afterRetry.events).toHaveLength(2);
    expect(afterRetry.attempts[0]).toMatchObject({ provider: "payfast", environment: "sandbox", userId,
      status: "created", amount: 15, amountMinor: 1500, currency: "PKR", orderRefNum: `PF${intent.intentId}` });
    expect(afterRetry.attempts[0]).not.toHaveProperty("checkoutToken");
    expect(afterRetry.users).toEqual(afterFirst.users);
    expect(afterRetry.ledger).toEqual(afterFirst.ledger);
    expect(noNetwork).not.toHaveBeenCalled();
  });

  test("a PayFast basket reference already owned by a legacy attempt fails closed", async () => {
    const { t, actor, args, userId, state } = await fixture();
    const intent = await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    const orderRefNum = `PF${intent.intentId}`;
    await t.run((ctx) => ctx.db.insert("paymentTransactions", { provider: "easypaisa", kind: "wallet_topup",
      status: "failed", userId, amount: 15, currency: "PKR", orderRefNum, createdAt: 1, updatedAt: 1 }));
    const before = await state();
    await expect(actor.mutation(internal.payments.beginPayFastSandboxAttempt, {
      intentId: intent.intentId, requestKey: "payfast-attempt-collision",
    })).rejects.toThrow(/reference requires review/i);
    expect(await state()).toEqual(before);
  });

  test("a sandbox intent cannot enter the synthetic attempt flow", async () => {
    const { actor, args, state } = await fixture();
    const intent = await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    const before = await state();
    await expect(actor.mutation(internal.payments.beginMockAttempt, { intentId: intent.intentId, requestKey: "wrong-provider" }))
      .rejects.toThrow(/quote requires review/i);
    expect(await state()).toEqual(before);
  });

  test("legacy synthetic wallet history remains scoped to synthetic intents", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.payments.createIntent, { ...args, requestKey: "synthetic-history-control" });
    await actor.mutation(internal.payments.createPayFastSandboxIntent, args);
    const history = await actor.query(api.payments.listMyHistory, { paginationOpts: { numItems: 10, cursor: null } });
    expect(history.page).toHaveLength(1);
    expect(history.page[0].status).toBe("created");
    expect((await state()).intents).toHaveLength(2);
  });
});
