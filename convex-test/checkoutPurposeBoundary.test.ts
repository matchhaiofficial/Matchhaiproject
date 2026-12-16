import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "purpose-owner", email: "purpose@example.test", fullName: "Synthetic Player", username: "purpose_player", usernameLower: "purpose_player",
    accountType: "player", isOnline: false, playsCs2: true, kycVerificationStatus: "verified", walletBalance: 100,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } }, createdAt: 1, updatedAt: 1,
  }));
  const args = {
    kind: "wallet_topup" as const, userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-purpose-order", checkoutToken: "synthetic-purpose-token",
    checkoutUrl: "https://example.test/checkout", appReturnUrl: "matchhai://wallet", expiresAt: Date.now() + 600000, flow: "rest",
  };
  const roomArgs = {
    hostUid: String(userId), hostName: "purpose_player", game: "cs2", title: "Synthetic Room", maxPlayers: 2,
    players: [{ uid: String(userId), username: "purpose_player", joinedAt: 1 }], playerUids: [String(userId)], location: "Online",
    locationMode: "broadcast", broadcastAreas: ["Karachi"], broadcastRequestStatus: "waiting_for_fill" as const, scheduledStartAt: Date.now() + 5 * 86400000,
    pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], bookingSource: "player", paymentStatus: "paid", paymentAmount: 15,
    paymentReservedSlots: 1, paymentCurrency: "PKR", clientCreateRequestId: "synthetic-purpose-room",
  };
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), payments: await ctx.db.query("paymentTransactions").take(20),
    rooms: await ctx.db.query("matchrooms").take(20), ledger: await ctx.db.query("walletTransactions").take(20),
    intents: await ctx.db.query("bookingIntents").take(20), jobs: await ctx.db.system.query("_scheduled_functions").take(20) }));
  return { t, actor: t.withIdentity({ subject: "purpose-owner" }), userId, args, roomArgs, state };
}

describe("checkout purpose isolation", () => {
  async function bookingFixture() {
    const f = await fixture();
    const bookingIntentId = await f.t.run(async (ctx) => {
      const matchroomId = await ctx.db.insert("matchrooms", {
        hostUid: String(f.userId), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Booking", status: "open",
        maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], slotsA: [], slotsB: [], pricing: { perPlayer: 15, currency: "PKR" }, createdAt: 1, updatedAt: 1,
      });
      return ctx.db.insert("bookingIntents", { matchroomId, createdByUid: f.userId, side: "A", selectedSlots: [0], selectedSlotIds: ["A1"],
        status: "approved_pending_payment", paymentStatus: "unpaid", pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" }, createdAt: 1, updatedAt: 1 });
    });
    return { ...f, bookingIntentId };
  }

  test("wallet top-up cannot also name a booking intent", async () => {
    const { t, args, bookingIntentId, state } = await bookingFixture();
    const before = await state();
    await expect(t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { ...args, bookingIntentId })).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(before);
  });

  test("booking checkout cannot also embed a create purpose", async () => {
    const { t, args, actor, userId, bookingIntentId, state } = await bookingFixture();
    const before = await state();
    await expect(t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, {
      ...args, kind: "booking_intent", bookingIntentId, matchroomCreateArgs: {},
    })).rejects.toThrow(/purpose/i);
    await expect(actor.query(internal.easypaisa.getStartCheckoutContext, {
      kind: "booking_intent", userId, bookingIntentId, matchroomCreateArgs: {},
    })).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(before);
  });

  test("ordinary booking attempt still uses its stored intent", async () => {
    const { t, args, bookingIntentId } = await bookingFixture();
    const result = await t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { ...args, kind: "booking_intent", bookingIntentId });
    expect(result.transaction.bookingIntentId).toBe(bookingIntentId);
  });
  test.each([
    { matchroomCreateArgs: {}, zoneWalkInCreateArgs: {} },
    { matchroomCreateArgs: {}, teamChallengeHold: {} },
    { zoneWalkInCreateArgs: {}, teamChallengeHold: {} },
    { matchroomCreateArgs: "invalid" }, { zoneWalkInCreateArgs: [] }, { teamChallengeHold: false },
  ])("attempt mutation rejects mixed or malformed purposes %j before writes", async (purpose) => {
    const { t, args, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { ...args, ...purpose })).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(before);
  });

  test("authenticated checkout query rejects two embedded purposes", async () => {
    const { actor, userId, state } = await fixture();
    const before = await state();
    await expect(actor.query(internal.easypaisa.getStartCheckoutContext, {
      kind: "wallet_topup", userId, amount: 15, matchroomCreateArgs: {}, zoneWalkInCreateArgs: {},
    })).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(before);
  });

  test.each([{}, { matchroomCreateArgs: {} }, { zoneWalkInCreateArgs: {} }, { teamChallengeHold: {} },
    { matchroomCreateArgs: null, zoneWalkInCreateArgs: null, teamChallengeHold: null }])("single or absent embedded purpose remains representable %j", async (purpose) => {
    const { t, args } = await fixture();
    const result = await t.mutation(internal.easypaisa.createCheckoutTransactionWithLock, { ...args, ...purpose });
    expect(result.transaction.kind).toBe("wallet_topup");
    expect(result.transaction.amount).toBe(15);
  });

  test.each([false, true])("ambiguous historical purpose preserves funds without fulfillment (already paid %s)", async (alreadyPaid) => {
    const { t, userId, roomArgs, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: alreadyPaid ? "paid" : "pending", userId, amount: 15, currency: "PKR",
      orderRefNum: "synthetic-purpose-order", checkoutToken: "synthetic-purpose-token", appReturnUrl: "matchhai://wallet",
      providerPayload: { checkoutContext: { matchroomCreateArgs: roomArgs, zoneWalkInCreateArgs: {} } },
      processedAt: alreadyPaid ? 1 : undefined, createdAt: 1, updatedAt: 1,
    }));
    if (alreadyPaid) await t.mutation(internal.wallet.addFunds, { userId, amount: 15, reference: "easypaisa:synthetic-purpose-order",
      metadata: { provider: "easypaisa", source: "wallet_topup", transactionId: String(paymentId), bookingIntentId: null, orderRefNum: "synthetic-purpose-order", providerReference: "synthetic-purpose-receipt" } });
    const update = { orderRefNum: "synthetic-purpose-order", source: "inquiry" as const,
      snapshot: { transactionStatus: "SUCCESS", responseCode: "0000", rawPayload: syntheticLegacyInquiryEvidence("synthetic-purpose-order", 15, "synthetic-purpose-receipt") } };
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const first = await state();
    expect(first.user?.walletBalance).toBe(115);
    expect(first.rooms).toHaveLength(0);
    expect(first.ledger).toHaveLength(1);
    expect(first.payments[0]).toMatchObject({ status: "paid", lastError: "checkout_purpose_requires_review" });
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const replay = await state();
    expect(replay.user).toEqual(first.user);
    expect(replay.ledger).toEqual(first.ledger);
    expect(replay.rooms).toEqual(first.rooms);
    // A changed payload cannot silently clear an established financial review.
    await t.run(async (ctx) => {
      const row = await ctx.db.get(paymentId);
      await ctx.db.patch(paymentId, { providerPayload: { ...row?.providerPayload, checkoutContext: { matchroomCreateArgs: roomArgs } } });
    });
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const changedPayload = await state();
    expect(changedPayload.user).toEqual(first.user);
    expect(changedPayload.ledger).toEqual(first.ledger);
    expect(changedPayload.rooms).toHaveLength(0);
    await expect(t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      userId, amount: 15, orderRefNum: "synthetic-purpose-order", matchroomCreateArgs: roomArgs,
    })).rejects.toThrow(/purpose/i);
  });

  test("ambiguous purpose cannot bypass missing provider evidence", async () => {
    const { t, userId, state } = await fixture();
    await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-purpose-order",
      checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: {}, zoneWalkInCreateArgs: {} } }, createdAt: 1, updatedAt: 1,
    }));
    const before = await state();
    await t.mutation(internal.easypaisa.applyProviderUpdate, { orderRefNum: "synthetic-purpose-order", source: "inquiry",
      snapshot: { transactionStatus: "SUCCESS", responseCode: "0000" } });
    const after = await state();
    expect(after.user).toEqual(before.user);
    expect(after.rooms).toEqual(before.rooms);
    expect(after.ledger).toEqual(before.ledger);
    expect(after.payments[0].status).toBe("pending");
  });

  test("direct room finalizer also refuses ambiguous stored purpose", async () => {
    const { t, userId, roomArgs, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-purpose-order",
      checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: roomArgs, zoneWalkInCreateArgs: {} } }, createdAt: 1, updatedAt: 1,
    }));
    await t.mutation(internal.wallet.addFunds, { userId, amount: 15, reference: "easypaisa:synthetic-purpose-order",
      metadata: { provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-purpose-order" } });
    const before = await state();
    await expect(t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      userId, amount: 15, orderRefNum: "synthetic-purpose-order", matchroomCreateArgs: roomArgs,
    })).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(before);
  });

  test("review of already fulfilled history preserves the existing purchase and debit", async () => {
    const { t, userId, roomArgs, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-purpose-order",
      checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: roomArgs } }, createdAt: 1, updatedAt: 1,
    }));
    const update = { orderRefNum: "synthetic-purpose-order", source: "inquiry" as const,
      snapshot: { transactionStatus: "SUCCESS", responseCode: "0000", rawPayload: syntheticLegacyInquiryEvidence("synthetic-purpose-order", 15, "synthetic-purpose-receipt") } };
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    await t.run(async (ctx) => {
      const row = await ctx.db.get(paymentId);
      await ctx.db.patch(paymentId, { providerPayload: { ...row?.providerPayload,
        checkoutContext: { ...row?.providerPayload?.checkoutContext, zoneWalkInCreateArgs: {} } } });
    });
    const before = await state();
    expect(before.rooms).toHaveLength(1);
    expect(before.ledger).toHaveLength(3);
    expect(before.ledger.filter((row) => row.type === "refund" && row.reference?.startsWith("matchroom_create_refund:"))).toHaveLength(1);
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const after = await state();
    expect(after.user).toEqual(before.user);
    expect(after.rooms).toEqual(before.rooms);
    expect(after.ledger).toEqual(before.ledger);
    expect(after.payments[0].providerPayload.matchroomCreate).toEqual(before.payments[0].providerPayload.matchroomCreate);
    expect(after.payments[0].lastError).toBe("checkout_purpose_requires_review");
  });
});
