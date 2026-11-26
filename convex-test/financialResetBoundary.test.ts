import { convexTest } from "convex-test";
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
}

describe("financial reset retention", () => {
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
