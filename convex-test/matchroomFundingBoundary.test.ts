import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "room-owner", email: "room-owner@example.test", fullName: "Synthetic Player", username: "room_owner", usernameLower: "room_owner",
    accountType: "player", isOnline: false, playsCs2: true, kycVerificationStatus: "verified", walletBalance: 100,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } }, createdAt: 1, updatedAt: 1,
  }));
  const args = {
    hostUid: String(userId), hostName: "room_owner", game: "cs2", title: "Synthetic Room", maxPlayers: 2,
    players: [{ uid: String(userId), username: "room_owner", joinedAt: 1 }], playerUids: [String(userId)],
    location: "Online", locationMode: "broadcast", broadcastAreas: ["Karachi"],
    broadcastRequestStatus: "waiting_for_fill" as const, scheduledStartAt: Date.now() + 5 * 86400000,
    pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], bookingSource: "player",
    paymentStatus: "paid", paymentAmount: 15, paymentReservedSlots: 1, paymentCurrency: "PKR", clientCreateRequestId: "synthetic-room-create",
  };
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), rooms: await ctx.db.query("matchrooms").take(20), ledger: await ctx.db.query("walletTransactions").take(20) }));
  return { t, actor: t.withIdentity({ subject: "room-owner" }), userId, args, state };
}

describe("matchroom funding authority", () => {
  async function fundedSeatFixture() {
    const f = await fixture();
    const roomId = await f.t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(f.userId), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Funded Seat", status: "open",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [{ slotId: "A1", status: "open" }], slotsB: [{ slotId: "B1", status: "open" }],
      scheduledStartAt: Date.now() + 5 * 86400000, createdAt: 1, updatedAt: 1,
    }));
    const intentId = await f.t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: f.userId, side: "A", selectedSlots: [0], selectedSlotIds: ["A1"],
      status: "approved_pending_payment", paymentStatus: "unpaid", pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" }, createdAt: 1, updatedAt: 1,
    }));
    const paymentId = await f.t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "booking_intent", bookingIntentId: intentId, status: "pending", userId: f.userId, amount: 15, currency: "PKR",
      orderRefNum: "synthetic-seat-order", checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1,
    }));
    const credit = () => f.t.mutation(internal.wallet.addFunds, {
      userId: f.userId, amount: 15, reference: "easypaisa:synthetic-seat-order", metadata: {
        provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-seat-order", bookingIntentId: String(intentId), source: "booking_intent_funding",
      },
    });
    return { ...f, roomId, intentId, paymentId, credit, confirmArgs: { userId: f.userId, intentId, externalPaymentReference: "easypaisa:synthetic-seat-order" } };
  }

  test("funded seat confirms one hold and exact replay preserves it", async () => {
    const { t, credit, confirmArgs, state, intentId } = await fundedSeatFixture();
    await credit();
    await t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs);
    const first = await state();
    await t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs);
    expect(await state()).toEqual(first);
    expect(first.user?.walletBalance).toBe(100);
    expect(first.user?.walletHeldBalance).toBe(15);
    expect(first.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ status: "confirmed", heldStatus: "held" });
  });

  test("stored payment without deposit cannot confirm a seat", async () => {
    const { t, confirmArgs, state, intentId } = await fundedSeatFixture();
    const before = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/funding/i);
    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ status: "approved_pending_payment", paymentStatus: "unpaid" });
  });

  test("paid funding cannot replace the stored booking amount or KYC", async () => {
    const { t, credit, confirmArgs, state, intentId, userId } = await fundedSeatFixture();
    await credit();
    await t.run((ctx) => ctx.db.patch(intentId, { pricing: { totalCost: 16, perPlayerCost: 16, currency: "PKR" } }));
    const credited = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(credited);
    await t.run(async (ctx) => {
      await ctx.db.patch(intentId, { pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" } });
      await ctx.db.patch(userId, { kycVerificationStatus: "not_started" });
    });
    const unverified = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/verification/i);
    expect(await state()).toEqual(unverified);
  });

  test("public create cannot attach an invented provider source", async () => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, sourcePaymentOrderRefNum: "invented-order" })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("ordinary wallet creation still charges exactly once", async () => {
    const { actor, args, state } = await fixture();
    const first = await actor.mutation(api.matchrooms.create, args);
    expect(await actor.mutation(api.matchrooms.create, args)).toBe(first);
    const result = await state();
    expect(result.user?.walletBalance).toBe(85);
    expect(result.rooms).toHaveLength(1);
    expect(result.ledger).toHaveLength(1);
  });

  test("legacy internal creation requires stored funding evidence", async () => {
    const { t, args, userId, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      orderRefNum: "missing-order", userId, amount: 15, matchroomCreateArgs: args,
    })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("stored checkout purpose wins over replacement caller context", async () => {
    const { t, args, userId, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-room-order",
      checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: args } }, createdAt: 1, updatedAt: 1,
    }));
    await t.mutation(internal.wallet.addFunds, { userId, amount: 15, reference: "easypaisa:synthetic-room-order", metadata: {
      provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-room-order", source: "wallet_topup",
    } });
    await t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      orderRefNum: "synthetic-room-order", userId, amount: 15, matchroomCreateArgs: { ...args, title: "Caller replacement" },
    });
    expect((await state()).rooms[0].title).toBe("Synthetic Room");
  });

  test("public seat payment refuses external authority even on an existing confirmed intent", async () => {
    const { t, actor, userId } = await fixture();
    const roomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Seat Room", status: "open",
      maxPlayers: 2, currentPlayers: 1, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid", createdAt: 1, updatedAt: 1,
    }));
    await expect(actor.mutation(api.matchrooms.payMatchroomSeatIntent, { intentId, userId, externalPaymentReference: "invented-source" })).rejects.toThrow();
    expect(await actor.mutation(api.matchrooms.payMatchroomSeatIntent, { intentId, userId })).toMatchObject({ alreadyConfirmed: true });
  });
});
