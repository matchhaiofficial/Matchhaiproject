import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture(overrides: Partial<Doc<"users">> = {}) {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "withdrawal-owner", email: "owner@example.test",
    fullName: "Synthetic Owner", username: "synthetic_owner", usernameLower: "synthetic_owner",
    accountType: "zone", isOnline: false, kycVerificationStatus: "verified",
    walletBalance: 500, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
    ...overrides,
  }));
  const zoneId = await t.run((ctx) => ctx.db.insert("zones", {
    ownerUid: userId, name: "Synthetic Venue", status: "active", games: [],
    branches: [{ id: "branch_1", name: "Synthetic Branch" }], createdAt: 1, updatedAt: 1,
  }));
  const args = {
    userId, zoneId: String(zoneId), branchId: "branch_1", branchName: "Synthetic Branch",
    amount: 100, bankName: "Synthetic Bank", accountNumberMasked: "**0000",
    accountNumberLast4: "0000", accountNumberFull: "0000000000",
    requestKey: "synthetic-withdrawal-001",
  };
  const actor = t.withIdentity({ subject: "withdrawal-owner" });
  const state = () => t.run(async (ctx) => ({
    user: await ctx.db.get(userId),
    transactions: await ctx.db.query("walletTransactions").take(20),
    notifications: await ctx.db.query("notifications").take(20),
  }));
  return { t, actor, args, state };
}

describe("withdrawal reservation authority", () => {
  test.each(["not_started", "pending", "rejected"] as const)("direct mutation rejects %s KYC without side effects", async (status) => {
    const { actor, args, state } = await fixture({ kycVerificationStatus: status });
    const before = await state();
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, args)).rejects.toThrow(/verification/i);
    expect(await state()).toEqual(before);
  });

  test("action and mutation both reject an unverified owner", async () => {
    const { actor, args, state } = await fixture({ kycVerificationStatus: "pending" });
    const before = await state();
    await expect(actor.action(api.zoneWithdrawals.requestZoneWithdrawal, {
      userId: args.userId, zoneId: args.zoneId, branchId: args.branchId, branchName: args.branchName,
      amount: args.amount, bankName: args.bankName, accountNumber: "0000000000", requestKey: args.requestKey,
    })).rejects.toThrow(/verification/i);
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, args)).rejects.toThrow(/verification/i);
    expect(await state()).toEqual(before);
  });

  test("suspended owner cannot reserve funds", async () => {
    const { actor, args, state } = await fixture({ accountStatus: "suspended", suspendedUntil: null });
    const before = await state();
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, args)).rejects.toThrow(/suspended/i);
    expect(await state()).toEqual(before);
  });

  test("verified owner reserves once and exact retry preserves the reservation", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, args);
    const first = await state();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, args);
    expect(await state()).toEqual(first);
    expect(first.user?.walletBalance).toBe(400);
    expect(first.user?.walletHeldBalance).toBe(0);
    expect(first.transactions).toHaveLength(1);
    expect(first.transactions[0]).toMatchObject({ userId: args.userId, amount: 100, type: "withdrawal", status: "pending" });
  });

  test("nonowner and invalid branch cannot reserve funds", async () => {
    const { t, actor, args, state } = await fixture();
    const otherId = await t.run((ctx) => ctx.db.insert("users", {
      authId: "verified-outsider", email: "outsider@example.test", fullName: "Other Owner",
      username: "other_owner", usernameLower: "other_owner", accountType: "zone", isOnline: false,
      kycVerificationStatus: "verified", walletBalance: 500, createdAt: 1, updatedAt: 1,
    }));
    const before = await state();
    await expect(t.withIdentity({ subject: "outsider" }).mutation(api.wallet.createZoneWithdrawalTransaction, args)).rejects.toThrow();
    await expect(t.withIdentity({ subject: "verified-outsider" }).mutation(api.wallet.createZoneWithdrawalTransaction, { ...args, userId: otherId })).rejects.toThrow(/authorized/i);
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, { ...args, branchId: "missing" })).rejects.toThrow(/branch/i);
    expect(await state()).toEqual(before);
  });

  test("whole-balance reservation remains retryable after funds are reserved", async () => {
    const { actor, args, state } = await fixture();
    const request = { ...args, amount: 500 };
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, request);
    const first = await state();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, request);
    expect(await state()).toEqual(first);
    expect(first.user?.walletBalance).toBe(0);
    expect(first.transactions).toHaveLength(1);
  });

  test("request identity includes the full destination, even when last four digits match", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, args);
    const first = await state();
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, {
      ...args, accountNumberFull: "1111110000",
    })).rejects.toThrow(/different details/i);
    expect(await state()).toEqual(first);
  });

  test("concurrent retries reserve exactly once", async () => {
    const { actor, args, state } = await fixture();
    await Promise.all(Array.from({ length: 6 }, () => actor.mutation(api.wallet.createZoneWithdrawalTransaction, args)));
    const result = await state();
    expect(result.user?.walletBalance).toBe(400);
    expect(result.transactions).toHaveLength(1);
    expect(result.notifications).toHaveLength(1);
  });

  test("legacy keyless exact retry still reserves once", async () => {
    const { actor, args, state } = await fixture();
    const { requestKey, ...legacyArgs } = args;
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, legacyArgs);
    const first = await state();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, legacyArgs);
    expect(await state()).toEqual(first);
  });

  test("legacy request missing destination evidence cannot cause a second reservation", async () => {
    const { t, actor, args, state } = await fixture();
    await actor.mutation(api.wallet.createZoneWithdrawalTransaction, args);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("walletTransactions").first();
      if (!row) throw new Error("Missing synthetic reservation");
      const { accountNumberFull, ...metadata } = row.metadata;
      await ctx.db.patch(row._id, { metadata });
    });
    const before = await state();
    const { requestKey, ...legacyArgs } = args;
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, legacyArgs)).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each([NaN, Infinity, -Infinity, 0, -1, 0.001, 0.011, Number.MAX_SAFE_INTEGER])("rejects invalid reservation amount %s without writes", async (amount) => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, { ...args, amount })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });
});


test("withdrawal reservation cannot record one cent while leaving available cents unchanged", async () => {
  const { actor, args, state } = await fixture({ walletBalance: 90071992547409.9 });
  const before = await state();
  await expect(actor.mutation(api.wallet.createZoneWithdrawalTransaction, { ...args, amount: 0.01 })).rejects.toThrow("preserve exact cents");
  expect(await state()).toEqual(before);
});
