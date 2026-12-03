import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { v } from "convex/values";
import { internalMutation } from "../convex/_generated/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    email: "synthetic-reset@example.test", fullName: "Synthetic Player", username: "reset_player",
    usernameLower: "reset_player", accountType: "player", isOnline: false, walletBalance: 50,
    createdAt: 1, updatedAt: 1,
  }));
  const ledgerId = await t.run((ctx) => ctx.db.insert("walletTransactions", {
    userId, amount: 50, type: "deposit", status: "completed", reference: "synthetic-reset-credit", createdAt: 1,
  }));
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), ledger: await ctx.db.get(ledgerId) }));
  return { t, state, userId };
}

function resetEnvironment(environment: string, deployment: string, enabled: string) {
  vi.stubEnv("MATCHHAI_ENV", environment);
  vi.stubEnv("CONVEX_DEPLOYMENT", deployment);
  vi.stubEnv("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED", enabled);
  vi.stubEnv("CONVEX_SITE_URL", "");
  vi.stubEnv("MATCHHAI_QA_DEPLOYMENT_ID", "");
}

describe("financial reset retention", () => {
  test.each(["paymentEvents", "paymentReceipts", "paymentTransactions", "paymentIntents", "walletTransactions"])("cleanup stops before users when %s deletion fails", async (failedTable) => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    const visited: string[] = [];
    const t = convexTest(schema, { ...modules, "./devCleanup.ts": async () => ({
      ...await import("../convex/devCleanup"),
      deleteTableBatch: internalMutation({ args: { tableName: v.string(), limit: v.number() }, returns: v.object({ deleted: v.number() }),
        handler: async (_ctx, args) => {
          visited.push(args.tableName);
          if (args.tableName === failedTable) throw new Error("Synthetic child deletion failure");
          return { deleted: 0 };
        } }),
    }) });
    await expect(t.action(internal.devCleanup.wipeAllDevData, { confirm: "DELETE_ALL_MATCHHAI_DEV_DATA", includeAuth: false })).rejects.toThrow(/child deletion failure/i);
    expect(visited).toContain(failedTable);
    if (failedTable === "paymentEvents") {
      expect(visited).not.toContain("paymentTransactions");
      expect(visited).not.toContain("paymentIntents");
    }
    expect(visited).not.toContain("users");
  });

  async function nativeFixture() {
    const f = await fixture();
    const records = await f.t.run(async (ctx) => {
      const intentId = await ctx.db.insert("paymentIntents", { userId: f.userId, environment: "synthetic", purpose: { kind: "wallet_topup" },
        quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 100 }, state: "created",
        requestKey: "synthetic-reset-intent", requestIdentity: JSON.stringify([1, "synthetic", "wallet_topup", 100, "PKR"]), createdAt: 1, updatedAt: 1 });
      const attemptId = await ctx.db.insert("paymentTransactions", { provider: "mock", environment: "synthetic", paymentIntentId: intentId,
        kind: "wallet_topup", status: "created", userId: f.userId, amount: 1, amountMinor: 100, currency: "PKR", orderRefNum: "synthetic-reset-attempt", createdAt: 1, updatedAt: 1 });
      const receiptId = await ctx.db.insert("paymentReceipts", { intentId, attemptId, userId: f.userId,
        provider: "mock", environment: "synthetic", scope: "synthetic_v1", reference: `synthetic:${attemptId}`, verification: "synthetic", outcome: "paid",
        amountMinor: 100, currency: "PKR", applicationState: "pending", createdAt: 1 });
      await ctx.db.patch(attemptId, { status: "paid", receiptId });
      await ctx.db.insert("paymentEvents", { intentId, actorId: f.userId, kind: "intent_created", environment: "synthetic", createdAt: 1 });
      await ctx.db.insert("paymentEvents", { intentId, actorId: f.userId, kind: "attempt_created", attemptId, environment: "synthetic", createdAt: 1 });
      await ctx.db.insert("paymentEvents", { intentId, attemptId, receiptId, actorKind: "synthetic_adapter", kind: "receipt_recorded", environment: "synthetic", createdAt: 1 });
      return { intentId, attemptId, receiptId };
    });
    const nativeState = () => f.t.run(async (ctx) => ({ intents: await ctx.db.query("paymentIntents").take(10), events: await ctx.db.query("paymentEvents").take(10),
      receipts: await ctx.db.query("paymentReceipts").take(10), attempts: await ctx.db.query("paymentTransactions").take(10), users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(10) }));
    return { ...f, ...records, nativeState };
  }

  test("isolated bounded cleanup removes native child records alongside attempts and users", async () => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    const { t, nativeState } = await nativeFixture();
    const result = await t.action(internal.devCleanup.wipeAllDevData, { confirm: "DELETE_ALL_MATCHHAI_DEV_DATA", includeAuth: false });
    expect(result.deleted.paymentEvents).toBe(3);
    expect(result.deleted.paymentReceipts).toBe(1);
    expect(result.deleted.paymentIntents).toBe(1);
    expect(result.deleted.paymentTransactions).toBe(1);
    expect(await nativeState()).toEqual({ intents: [], events: [], receipts: [], attempts: [], users: [], ledger: [] });
  });

  test.each(["dev", "full", "protected"])("%s bounded batch accepts new native tables only in synthetic development", async (tool) => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    const { t, nativeState } = await nativeFixture();
    for (const tableName of ["paymentEvents", "paymentReceipts", "paymentTransactions", "paymentIntents"]) {
      const result = tool === "dev" ? await t.mutation(internal.devCleanup.deleteTableBatch, { tableName, limit: 10 })
        : tool === "full" ? await t.mutation(internal.fullDataReset.deleteApplicationTableBatch, { tableName, limit: 10 })
        : await t.mutation(internal.protectedDataReset.deleteApplicationTableBatch, { tableName, protectedZoneIds: [], protectedOwnerIds: [], paginationOpts: { cursor: null, numItems: 10 } });
      expect(result.deleted).toBe(tableName === "paymentEvents" ? 3 : 1);
    }
    const state = await nativeState();
    expect(state.events).toEqual([]);
    expect(state.receipts).toEqual([]);
    expect(state.intents).toEqual([]);
    expect(state.attempts).toEqual([]);
    expect(state.users).toHaveLength(1);
    expect(state.ledger).toHaveLength(1);
  });

  test("new native records remain unchanged when reset environment is production", async () => {
    resetEnvironment("production", "prod:synthetic-production", "1");
    const { t, nativeState } = await nativeFixture();
    const before = await nativeState();
    for (const tableName of ["paymentEvents", "paymentReceipts", "paymentIntents", "paymentTransactions"]) {
      await expect(t.mutation(internal.devCleanup.deleteTableBatch, { tableName, limit: 10 })).rejects.toThrow(/production|synthetic/i);
      await expect(t.mutation(internal.fullDataReset.deleteApplicationTableBatch, { tableName, limit: 10 })).rejects.toThrow(/production|synthetic/i);
      await expect(t.mutation(internal.protectedDataReset.deleteApplicationTableBatch, { tableName, protectedZoneIds: [], protectedOwnerIds: [], paginationOpts: { cursor: null, numItems: 10 } })).rejects.toThrow(/production|synthetic/i);
    }
    expect(await nativeState()).toEqual(before);
  });

  test.each(["paymentIntents", "paymentEvents", "paymentReceipts", "paymentTransactions"] as const)("old unbounded reset refuses standalone %s before any deletion", async (retainedTable) => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    const { t, nativeState } = await nativeFixture();
    betterAuthTest.register(t);
    await t.run(async (ctx) => {
      for (const table of ["paymentIntents", "paymentEvents", "paymentReceipts", "paymentTransactions"] as const) {
        if (table !== retainedTable) for (const row of await ctx.db.query(table).take(10)) await ctx.db.delete(row._id);
      }
    });
    const before = await nativeState();
    await expect(t.mutation(internal.devReset.resetDevelopmentData, { confirm: "DELETE_ALL_MATCHHAI_DEV_DATA" })).rejects.toThrow(/bounded.*reset/i);
    expect(await nativeState()).toEqual(before);
  });

  test.each([
    ["production", "prod:synthetic-production", "1"],
    ["test", "prod:synthetic-production", "1"],
    ["production", "dev:synthetic-test", "1"],
    ["", "", "1"], ["test", "dev:synthetic-test", "0"],
  ])("all destructive batches fail closed for env=%s deployment=%s enabled=%s", async (environment, deployment, enabled) => {
    resetEnvironment(environment, deployment, enabled);
    const { t, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.devCleanup.deleteTableBatch, { tableName: "walletTransactions", limit: 10 })).rejects.toThrow(/synthetic|production/i);
    await expect(t.mutation(internal.fullDataReset.deleteApplicationTableBatch, { tableName: "walletTransactions", limit: 10 })).rejects.toThrow(/synthetic|production/i);
    await expect(t.mutation(internal.protectedDataReset.deleteApplicationTableBatch, {
      tableName: "walletTransactions", protectedZoneIds: [], protectedOwnerIds: [],
      paginationOpts: { cursor: null, numItems: 10 },
    })).rejects.toThrow(/synthetic|production/i);
    expect(await state()).toEqual(before);
  });

  test("production-target orchestration rejects even with reset flags and token configured", async () => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    vi.stubEnv("MATCHHAI_FULL_RESET_ENABLED", "1");
    vi.stubEnv("MATCHHAI_FULL_RESET_TARGET", "prod");
    vi.stubEnv("MATCHHAI_FULL_RESET_TOKEN", "synthetic-reset-token");
    vi.stubEnv("MATCHHAI_ALLOW_UNPROTECTED_RESET", "1");
    const { t, state } = await fixture();
    const before = await state();
    const args = { target: "prod" as const, confirm: "WIPE_ALL_MATCHHAI_DATA", resetToken: "synthetic-reset-token", includeAuth: true };
    await expect(t.action(api.fullDataReset.wipeAllData, args)).rejects.toThrow(/production/i);
    await expect(t.action(api.protectedDataReset.wipeAllData, args)).rejects.toThrow(/production/i);
    expect(await state()).toEqual(before);
  });

  test("development orchestrators cannot bypass the environment gate", async () => {
    resetEnvironment("production", "prod:synthetic-production", "1");
    const { t, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.devReset.resetDevelopmentData, { confirm: "DELETE_ALL_MATCHHAI_DEV_DATA" })).rejects.toThrow(/production/i);
    await expect(t.action(internal.devCleanup.wipeAllDevData, { confirm: "DELETE_ALL_MATCHHAI_DEV_DATA" })).rejects.toThrow(/production/i);
    expect(await state()).toEqual(before);
  });

  test("an explicitly isolated synthetic dev batch remains usable", async () => {
    resetEnvironment("test", "dev:synthetic-test", "1");
    const { t, state } = await fixture();
    const result = await t.mutation(internal.devCleanup.deleteTableBatch, { tableName: "walletTransactions", limit: 1 });
    expect(result.deleted).toBe(1);
    const after = await state();
    expect(after.ledger).toBeNull();
    expect(after.user?.walletBalance).toBe(50);
  });

  test("a generic persistent local backend cannot use destructive reset even with a private URL", async () => {
    resetEnvironment("local", "anonymous:anonymous-agent", "1");
    vi.stubEnv("CONVEX_SITE_URL", "http://127.0.0.1:3211");
    const { t, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.devCleanup.deleteTableBatch, { tableName: "walletTransactions", limit: 10 }))
      .rejects.toThrow(/isolated synthetic development environment/i);
    expect(await state()).toEqual(before);
  });

  test("the exact disposable local deployment remains eligible for an explicitly enabled reset", async () => {
    resetEnvironment("local", "anonymous:anonymous-qa-stateful-disposable", "1");
    vi.stubEnv("CONVEX_SITE_URL", "http://127.0.0.1:3221");
    vi.stubEnv("MATCHHAI_QA_DEPLOYMENT_ID", "matchhai-stateful-e2e-2026-12-02");
    const { t, state } = await fixture();
    const result = await t.mutation(internal.devCleanup.deleteTableBatch, { tableName: "walletTransactions", limit: 10 });
    expect(result.deleted).toBe(1);
    expect((await state()).ledger).toBeNull();
  });

  test("resource reset cannot silently detach production booking state", async () => {
    resetEnvironment("production", "prod:synthetic-production", "1");
    const { t, userId } = await fixture();
    const { zoneId, resourceId } = await t.run(async (ctx) => {
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: userId, name: "Synthetic Venue", status: "active", games: [], branches: [], createdAt: 1, updatedAt: 1,
      });
      const resourceId = await ctx.db.insert("zoneResources", {
        zoneId, branchId: "b1", kind: "console", name: "Synthetic Resource", assetType: "console",
        lifecycleStatus: "booked", bookedAt: 1, bookedByUid: String(userId), createdAt: 1, updatedAt: 1,
      });
      return { zoneId, resourceId };
    });
    const before = await t.run((ctx) => ctx.db.get(resourceId));
    await expect(t.mutation(internal.protectedDataReset.resetProtectedZoneResourcesPage, {
      zoneId, paginationOpts: { cursor: null, numItems: 10 },
    })).rejects.toThrow(/production/i);
    expect(await t.run((ctx) => ctx.db.get(resourceId))).toEqual(before);
  });
});
