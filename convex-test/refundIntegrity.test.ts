import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  const [owner, other] = await t.run((ctx) => Promise.all(["refund-owner", "refund-other"].map((name) =>
    ctx.db.insert("users", {
      authId: name, email: `${name}@example.test`, fullName: name, username: name, usernameLower: name,
      accountType: "player", isOnline: false, walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
    }),
  )));
  const originalId = await t.run((ctx) => ctx.db.insert("walletTransactions", {
    userId: owner, type: "withdrawal", amount: 50, status: "completed", reference: "synthetic-purchase",
    metadata: { source: "matchroom_create", currency: "PKR" }, createdAt: 1,
  }));
  const refund = (amount: number, reference = "synthetic-refund") => ({
    userId: owner, amount, reference, metadata: { source: "matchroom_create_refund", originalReference: "synthetic-purchase", originalTransactionId: String(originalId) },
  });
  const state = () => t.run(async (ctx) => ({ users: await ctx.db.query("users").take(10), rows: await ctx.db.query("walletTransactions").take(400), refunds: await ctx.db.query("paymentRefunds").take(100) }));
  return { t, owner, other, originalId, refund, state };
}

describe("refund original payment integrity", () => {
  async function roomFixture() {
    const f = await fixture();
    const roomId = await f.t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(f.owner), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Refund Room",
      status: "cancelled", maxPlayers: 2, currentPlayers: 1, players: [], playerUids: [],
      pricing: { perPlayer: 50, currency: "PKR" }, slotsA: [], slotsB: [], paymentStatus: "paid", paymentAmount: 50,
      createdAt: 1, updatedAt: 1,
    }));
    return { ...f, roomId };
  }

  test("room paid marker cannot substitute for missing ledger evidence", async () => {
    const { t, roomId, state } = await roomFixture();
    const before = await state();
    await expect(t.mutation(internal.matchrooms.refundCreatePaymentForMatchroom, {
      matchroomId: roomId, reason: "cancelled",
    })).rejects.toThrow(/review|evidence/i);
    expect(await state()).toEqual(before);
  });

  test("historical room payment beyond recent history is refunded exactly once", async () => {
    const { t, owner, originalId, roomId, state } = await roomFixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(originalId, { metadata: { matchroomId: String(roomId) } });
      for (let i = 0; i < 251; i++) await ctx.db.insert("walletTransactions", {
        userId: owner, type: "deposit", amount: 1, status: "completed", reference: `synthetic-noise-${i}`, createdAt: 2 + i,
      });
    });
    const args = { matchroomId: roomId, reason: "cancelled" };
    expect(await t.mutation(internal.matchrooms.refundCreatePaymentForMatchroom, args)).toMatchObject({ refunded: true, usedFallback: false });
    const credited = await state();
    expect(await t.mutation(internal.matchrooms.refundCreatePaymentForMatchroom, { ...args, reason: "another-retry-reason" })).toMatchObject({ alreadyApplied: true });
    expect(await state()).toEqual(credited);
    expect(credited.users.find((u) => u._id === owner)?.walletBalance).toBe(150);
  });

  test("missing payment and foreign owner cannot generate credit", async () => {
    const { t, other, refund, state } = await fixture();
    const before = await state();
    for (const args of [
      { ...refund(10), metadata: undefined },
      { ...refund(10), metadata: { originalReference: "missing" } },
      { ...refund(10), userId: other },
    ]) {
      await expect(t.mutation(internal.wallet.refundFunds, args)).rejects.toThrow();
      expect(await state()).toEqual(before);
    }
  });

  test("partial refunds share one remainder and exact replay adds nothing", async () => {
    const { t, owner, refund, state } = await fixture();
    await t.mutation(internal.wallet.refundFunds, refund(30));
    const partial = await state();
    await t.mutation(internal.wallet.refundFunds, refund(30));
    expect(await state()).toEqual(partial);
    await expect(t.mutation(internal.wallet.refundFunds, refund(21, "over-refund"))).rejects.toThrow();
    expect(await state()).toEqual(partial);
    await t.mutation(internal.wallet.refundFunds, refund(20, "final-refund"));
    const final = await state();
    expect(final.users.find((u) => u._id === owner)?.walletBalance).toBe(150);
    expect(final.refunds).toHaveLength(2);
    expect(final.refunds.map((row) => row.amountMinor).sort()).toEqual([2000, 3000]);
    expect(final.refunds.every((row) => row.kind === "internal_wallet" && row.status === "completed")).toBe(true);
    expect(final.refunds.every((row) => final.rows.some((ledger) => ledger._id === row.originalWalletTransactionId && ledger.type === "withdrawal"))).toBe(true);
    expect(final.refunds.every((row) => final.rows.some((ledger) => ledger._id === row.refundWalletTransactionId && ledger.type === "refund" && ledger.status === "completed"))).toBe(true);
  });

  test("conflicting source identifiers reject without writing", async () => {
    const { t, owner, refund, state } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId: owner, type: "withdrawal", amount: 50, status: "completed", reference: "different-purchase", createdAt: 1,
    }));
    const before = await state();
    await expect(t.mutation(internal.wallet.refundFunds, {
      ...refund(10), metadata: { ...refund(10).metadata, originalReference: "different-purchase" },
    })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each(["deposit", "hold", "hold_release"] as const)("%s is not a captured payment", async (type) => {
    const { t, originalId, refund, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(originalId, { type }));
    const before = await state();
    await expect(t.mutation(internal.wallet.refundFunds, refund(10))).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("historical capture refunds with legacy metadata consume the remainder", async () => {
    const { t, owner, originalId, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(originalId, { type: "hold_capture", metadata: { originalHoldReference: "synthetic-hold" } });
      await ctx.db.insert("walletTransactions", {
        userId: owner, type: "refund", amount: 40, status: "completed", reference: "legacy-refund",
        metadata: { originalHoldReference: "synthetic-hold", originalCaptureReference: "synthetic-purchase" }, createdAt: 1,
      });
    });
    const args = { userId: owner, amount: 11, reference: "new-capture-refund", metadata: {
      originalHoldReference: "synthetic-hold", originalCaptureReference: "synthetic-purchase",
    } };
    const before = await state();
    await expect(t.mutation(internal.wallet.refundFunds, args)).rejects.toThrow();
    expect(await state()).toEqual(before);
    await t.mutation(internal.wallet.refundFunds, { ...args, amount: 10 });
  });

  test("concurrent distinct refund requests cannot exceed the payment", async () => {
    const { t, owner, refund, state } = await fixture();
    const outcomes = await Promise.allSettled(["a", "b"].map((key) => t.mutation(internal.wallet.refundFunds, refund(30, `concurrent-${key}`))));
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await state()).users.find((u) => u._id === owner)?.walletBalance).toBe(130);
  });

  test("non-PKR or noncompleted original remains unchanged", async () => {
    const { t, originalId, refund, state } = await fixture();
    for (const patch of [{ metadata: { currency: "USD" } }, { metadata: { currency: "PKR" }, status: "pending" as const }]) {
      await t.run((ctx) => ctx.db.patch(originalId, patch));
      const before = await state();
      await expect(t.mutation(internal.wallet.refundFunds, refund(10))).rejects.toThrow();
      expect(await state()).toEqual(before);
    }
  });

  test("historical identifier-only refunds and reference-only refunds share the remainder", async () => {
    const { t, owner, originalId, refund, state } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId: owner, type: "refund", amount: 25, status: "completed", reference: "legacy-id-only",
      metadata: { originalTransactionId: String(originalId) }, createdAt: 1,
    }));
    const args = { ...refund(25), metadata: { originalReference: "synthetic-purchase" } };
    await t.mutation(internal.wallet.refundFunds, args);
    const full = await state();
    await expect(t.mutation(internal.wallet.refundFunds, refund(1, "excess"))).rejects.toThrow();
    expect(await state()).toEqual(full);
  });

  test.each(["pending", "foreign-owner", "conflicting-link"])("%s refund history requires review", async (anomaly) => {
    const { t, owner, other, originalId, refund, state } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId: anomaly === "foreign-owner" ? other : owner, type: "refund", amount: 10,
      status: anomaly === "pending" ? "pending" : "completed", reference: "synthetic-anomaly",
      metadata: { originalReference: "synthetic-purchase", originalTransactionId: anomaly === "conflicting-link" ? "different-id" : String(originalId) }, createdAt: 1,
    }));
    const before = await state();
    await expect(t.mutation(internal.wallet.refundFunds, refund(1))).rejects.toThrow(/history/i);
    expect(await state()).toEqual(before);
  });

  test("failed refund attempts do not consume a completed payment", async () => {
    const { t, owner, refund } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId: owner, type: "refund", amount: 50, status: "failed", reference: "failed-attempt",
      metadata: { originalReference: "synthetic-purchase" }, createdAt: 1,
    }));
    expect(await t.mutation(internal.wallet.refundFunds, refund(50))).toMatchObject({ alreadyApplied: false, newBalance: 150 });
  });

  test("refund replay cannot change amount, owner or original payment", async () => {
    const { t, other, refund, state } = await fixture();
    await t.mutation(internal.wallet.refundFunds, refund(10));
    const before = await state();
    for (const args of [
      { ...refund(10), amount: 11 }, { ...refund(10), userId: other },
      { ...refund(10), metadata: { originalReference: "different" } },
    ]) {
      await expect(t.mutation(internal.wallet.refundFunds, args)).rejects.toThrow();
      expect(await state()).toEqual(before);
    }
  });
});
