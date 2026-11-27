import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture(balance = 500) {
  const t = convexTest(schema, modules);
  const [owner, other] = await t.run(async (ctx) => Promise.all(["owner", "other"].map((name) =>
    ctx.db.insert("users", {
      authId: name, email: `${name}@example.test`, fullName: name,
      username: name, usernameLower: name, accountType: "player", isOnline: false,
      walletBalance: balance, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
    }),
  )));
  const state = () => t.run(async (ctx) => ({
    owner: await ctx.db.get(owner), other: await ctx.db.get(other),
    ledger: await ctx.db.query("walletTransactions").take(100),
  }));
  return { t, owner, other, state };
}

describe("wallet operation integrity", () => {
  test("public debit compatibility call cannot write internal references", async () => {
    const { t, owner, state } = await fixture();
    const before = await state();
    await expect(t.withIdentity({ subject: "owner" }).mutation(api.wallet.deductFunds, {
      userId: owner, amount: 10, reference: "easypaisa:synthetic-order",
      metadata: { provider: "easypaisa" },
    })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("credit retry is exact, and cross-owner/type/amount/purpose collisions reject", async () => {
    const { t, owner, other, state } = await fixture();
    const args = { userId: owner, amount: 10, reference: "synthetic-credit", metadata: { source: "topup", transactionId: "attempt-1", currency: "PKR" } };
    await t.mutation(internal.wallet.addFunds, args);
    const credited = await state();
    await t.mutation(internal.wallet.addFunds, args);
    expect(await state()).toEqual(credited);
    for (const changed of [
      { ...args, userId: other }, { ...args, amount: 11 },
      { ...args, metadata: { ...args.metadata, transactionId: "attempt-2" } },
      { ...args, metadata: { ...args.metadata, currency: "USD" } },
    ]) {
      await expect(t.mutation(internal.wallet.addFunds, changed)).rejects.toThrow();
      expect(await state()).toEqual(credited);
    }
    await expect(t.mutation(internal.wallet.holdFunds, args)).rejects.toThrow();
    await expect(t.mutation(internal.wallet.refundFunds, args)).rejects.toThrow();
    await expect(t.mutation(internal.wallet.deductFundsInternal, args)).rejects.toThrow();
    expect(await state()).toEqual(credited);
    expect(credited.owner?.walletBalance).toBe(510);
    expect(credited.ledger).toHaveLength(1);
  });

  test("internal explicit target takes precedence over inherited actor identity", async () => {
    const { t, owner, other, state } = await fixture();
    await t.withIdentity({ subject: "owner" }).mutation(internal.wallet.addFunds, {
      userId: other, amount: 25, reference: "synthetic-other-credit",
    });
    const result = await state();
    expect(result.owner?.walletBalance).toBe(500);
    expect(result.other?.walletBalance).toBe(525);
    expect(result.ledger[0].userId).toBe(other);
    expect(owner).not.toBe(other);
  });

  test.each([NaN, Infinity, -Infinity, -1, 0, 0.001, Number.MAX_SAFE_INTEGER])("rejects invalid amount %s at every primitive", async (amount) => {
    const { t, owner, state } = await fixture();
    const before = await state();
    const args = { userId: owner, amount, reference: "synthetic-invalid", originalHoldReference: "missing" };
    await expect(t.mutation(internal.wallet.addFunds, { userId: owner, amount, reference: args.reference })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.holdFunds, { userId: owner, amount, reference: args.reference })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.refundFunds, { userId: owner, amount, reference: args.reference })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.deductFundsInternal, { userId: owner, amount, reference: args.reference })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.captureHeldFunds, args)).rejects.toThrow();
    await expect(t.mutation(internal.wallet.releaseHeldFunds, args)).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("capture/release share the original hold remainder and preserve unrelated held funds", async () => {
    const { t, owner, other, state } = await fixture();
    await t.mutation(internal.wallet.holdFunds, { userId: owner, amount: 100, reference: "hold-1" });
    await t.mutation(internal.wallet.holdFunds, { userId: owner, amount: 200, reference: "hold-2" });
    const args = { userId: owner, amount: 60, reference: "capture-1", originalHoldReference: "hold-1" };
    await t.mutation(internal.wallet.captureHeldFunds, args);
    const captured = await state();
    await t.mutation(internal.wallet.captureHeldFunds, args);
    expect(await state()).toEqual(captured);
    for (const changed of [
      { ...args, userId: other }, { ...args, originalHoldReference: "hold-2" },
      { ...args, amount: 61 },
    ]) await expect(t.mutation(internal.wallet.captureHeldFunds, changed)).rejects.toThrow();
    await expect(t.mutation(internal.wallet.releaseHeldFunds, {
      ...args, amount: 41, reference: "over-release",
    })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.captureHeldFunds, {
      ...args, amount: 41, reference: "over-capture",
    })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.releaseHeldFunds, {
      ...args, amount: 1, reference: "missing-source", originalHoldReference: "missing",
    })).rejects.toThrow();
    expect(await state()).toEqual(captured);
    const release = { ...args, amount: 40, reference: "release-1" };
    await t.mutation(internal.wallet.releaseHeldFunds, release);
    const resolved = await state();
    await t.mutation(internal.wallet.releaseHeldFunds, release);
    expect(await state()).toEqual(resolved);
    expect(resolved.owner?.walletBalance).toBe(240);
    expect(resolved.owner?.walletHeldBalance).toBe(200);
    expect(resolved.ledger).toHaveLength(4);
  });

  test("fractional PKR operations preserve exact minor-unit deltas", async () => {
    const { t, owner, state } = await fixture(0.3);
    await t.mutation(internal.wallet.deductFundsInternal, { userId: owner, amount: 0.1, reference: "fraction-1" });
    await t.mutation(internal.wallet.deductFundsInternal, { userId: owner, amount: 0.2, reference: "fraction-2" });
    expect((await state()).owner?.walletBalance).toBe(0);
  });

  test("parallel exact credits produce one ledger effect", async () => {
    const { t, owner, state } = await fixture();
    const args = { userId: owner, amount: 25, reference: "parallel-credit" };
    await Promise.all(Array.from({ length: 6 }, () => t.mutation(internal.wallet.addFunds, args)));
    const result = await state();
    expect(result.owner?.walletBalance).toBe(525);
    expect(result.ledger).toHaveLength(1);
  });

  test("competing capture and release cannot exceed one original hold", async () => {
    const { t, owner, state } = await fixture();
    await t.mutation(internal.wallet.holdFunds, { userId: owner, amount: 100, reference: "race-hold" });
    const results = await Promise.allSettled([
      t.mutation(internal.wallet.captureHeldFunds, { userId: owner, amount: 70, reference: "race-capture", originalHoldReference: "race-hold" }),
      t.mutation(internal.wallet.releaseHeldFunds, { userId: owner, amount: 70, reference: "race-release", originalHoldReference: "race-hold" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const result = await state();
    expect(result.owner?.walletHeldBalance).toBe(30);
    expect(result.ledger).toHaveLength(2);
    expect(result.owner?.walletBalance).toBe(results[0].status === "fulfilled" ? 400 : 470);
  });

  test("historical hold resolutions count without rewriting old rows", async () => {
    const { t, owner, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(owner, { walletBalance: 400, walletHeldBalance: 60 });
      await ctx.db.insert("walletTransactions", { userId: owner, type: "hold", amount: 100, status: "completed", reference: "legacy-hold", createdAt: 1 });
      await ctx.db.insert("walletTransactions", { userId: owner, type: "hold_capture", amount: 40, status: "completed", reference: "legacy-capture", metadata: { originalHoldReference: "legacy-hold" }, createdAt: 2 });
    });
    const before = await state();
    await expect(t.mutation(internal.wallet.releaseHeldFunds, {
      userId: owner, amount: 61, reference: "legacy-over", originalHoldReference: "legacy-hold",
    })).rejects.toThrow(/remainder/);
    expect(await state()).toEqual(before);
    await t.mutation(internal.wallet.releaseHeldFunds, {
      userId: owner, amount: 60, reference: "legacy-release", originalHoldReference: "legacy-hold",
    });
    const result = await state();
    expect(result.owner?.walletBalance).toBe(460);
    expect(result.owner?.walletHeldBalance).toBe(0);
    expect(result.ledger.slice(0, 2)).toEqual(before.ledger);
  });

  test("historical precision anomaly is preserved and rejects new effects", async () => {
    const { t, owner, state } = await fixture(0.001);
    const before = await state();
    await expect(t.mutation(internal.wallet.addFunds, { userId: owner, amount: 1, reference: "anomaly-credit" })).rejects.toThrow(/decimal/);
    expect(await state()).toEqual(before);
  });

  test("foreign hold and wrong currency cannot cause any ledger effect", async () => {
    const { t, owner, other, state } = await fixture();
    await t.mutation(internal.wallet.holdFunds, { userId: other, amount: 100, reference: "foreign-hold" });
    const before = await state();
    await expect(t.mutation(internal.wallet.captureHeldFunds, { userId: owner, amount: 10, reference: "foreign-capture", originalHoldReference: "foreign-hold" })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.releaseHeldFunds, { userId: owner, amount: 10, reference: "foreign-release", originalHoldReference: "foreign-hold" })).rejects.toThrow();
    await expect(t.mutation(internal.wallet.addFunds, { userId: owner, amount: 10, reference: "foreign-currency", metadata: { currency: "USD" } })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });
});


describe("wallet result preserves the intended integer cents", () => {
  test.each(["credit", "debit", "hold"] as const)("%s rejects an unrepresentable one-cent result atomically", async operation => {
    const { t, owner, state } = await fixture(operation === "credit" ? 90071992547409.89 : 90071992547409.9);
    const before = await state();
    const args = { userId: owner, amount: 0.01, reference: `synthetic-cent-${operation}` };
    const result = operation === "credit" ? t.mutation(internal.wallet.addFunds, args)
      : operation === "debit" ? t.mutation(internal.wallet.deductFundsInternal, args) : t.mutation(internal.wallet.holdFunds, args);
    await expect(result).rejects.toThrow("preserve exact cents");
    expect(await state()).toEqual(before);
  });

  test("a held balance cannot gain two cents for a one-cent reservation", async () => {
    const { t, owner, state } = await fixture(1);
    await t.run(ctx => ctx.db.patch(owner, { walletHeldBalance: 90071992547409.89 }));
    const before = await state();
    await expect(t.mutation(internal.wallet.holdFunds, { userId: owner, amount: 0.01, reference: "synthetic-cent-held" })).rejects.toThrow("preserve exact cents");
    expect(await state()).toEqual(before);
  });

  test.each(["release-available", "release-held", "capture-held"] as const)("%s cannot lose the intended cent during result conversion", async operation => {
    const { t, owner, state } = await fixture(operation === "release-available" ? 90071992547409.89 : 0);
    await t.run(async ctx => {
      await ctx.db.patch(owner, { walletHeldBalance: operation === "release-available" ? 0.01 : 90071992547409.9 });
      await ctx.db.insert("walletTransactions", { userId: owner, type: "hold", amount: 0.01, status: "completed", reference: "synthetic-cent-original", createdAt: 1 });
    });
    const before = await state();
    const args = { userId: owner, amount: 0.01, reference: "synthetic-cent-settlement", originalHoldReference: "synthetic-cent-original" };
    await expect(operation === "capture-held" ? t.mutation(internal.wallet.captureHeldFunds, args)
      : t.mutation(internal.wallet.releaseHeldFunds, args)).rejects.toThrow("preserve exact cents");
    expect(await state()).toEqual(before);
  });

  test("an evidence-backed refund cannot overcredit during numeric conversion", async () => {
    const { t, owner, state } = await fixture(90071992547409.89);
    await t.run(ctx => ctx.db.insert("walletTransactions", { userId: owner, type: "withdrawal", amount: 0.01, status: "completed",
      reference: "synthetic-cent-purchase", metadata: { source: "matchroom_create", currency: "PKR" }, createdAt: 1 }));
    const before = await state();
    await expect(t.mutation(internal.wallet.refundFunds, { userId: owner, amount: 0.01, reference: "synthetic-cent-refund",
      metadata: { source: "matchroom_create_refund", originalReference: "synthetic-cent-purchase" } })).rejects.toThrow("preserve exact cents");
    expect(await state()).toEqual(before);
  });

  test("representable large credit and debit remain exact and replay-safe", async () => {
    const { t, owner, state } = await fixture(90071992547409.89);
    const credit = { userId: owner, amount: 0.02, reference: "synthetic-representable-credit" };
    await t.mutation(internal.wallet.addFunds, credit);
    const credited = await state();
    expect(credited.owner?.walletBalance).toBe(90071992547409.9);
    expect(credited.ledger[0].amount).toBe(0.02);
    await t.mutation(internal.wallet.addFunds, credit);
    expect(await state()).toEqual(credited);
    await t.mutation(internal.wallet.deductFundsInternal, { userId: owner, amount: 0.02, reference: "synthetic-representable-debit" });
    expect((await state()).owner?.walletBalance).toBe(90071992547409.89);
  });
});
