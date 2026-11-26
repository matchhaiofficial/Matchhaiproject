import { convexTest } from "convex-test";
import { makeFunctionReference, type FunctionReturnType } from "convex/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const noNetwork = vi.fn(async () => { throw new Error("Network is forbidden in synthetic intent tests"); });
afterEach(() => {
  try { expect(noNetwork).not.toHaveBeenCalled(); }
  finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

async function fixture() {
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", CONVEX_DEPLOYMENT: "dev:synthetic-payments",
    MATCHHAI_PAYMENT_MOCK_ENABLED: "1", MATCHHAI_SYNTHETIC_PAYMENT_DATA: "1", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
  noNetwork.mockClear();
  vi.stubGlobal("fetch", noNetwork);
  const t = convexTest(schema, modules);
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
    users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(10), legacy: await ctx.db.query("paymentTransactions").take(10) }));
  return { t, actor, userId, otherId, args, state };
}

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
      unavailableReason: "payment_transport_not_implemented" });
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
    expect((await actor.query(api.payments.listMyHistory, queryArgs)).page).toEqual([view]);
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
