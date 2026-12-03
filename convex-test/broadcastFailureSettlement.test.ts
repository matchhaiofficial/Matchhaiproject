import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture(captureSeatBeforeFailure = false, withRejectedCounterOffer = false) {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const now = Date.now();
  const ids = await t.run(async (ctx) => {
    const user = (name: string) => ({
      authId: name,
      email: `${name}@example.test`,
      fullName: name,
      username: name,
      usernameLower: name,
      accountType: "player" as const,
      isOnline: false,
      kycVerificationStatus: "verified" as const,
      walletBalance: 100,
      walletHeldBalance: 0,
      createdAt: now,
      updatedAt: now,
    });
    const hostId = await ctx.db.insert("users", user("broadcast_host"));
    const payerId = await ctx.db.insert("users", user("broadcast_payer"));
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(hostId),
      hostName: "broadcast_host",
      game: "cs2",
      title: "Synthetic Broadcast Failure",
      status: "open",
      maxPlayers: 2,
      currentPlayers: 2,
      players: [
        { uid: String(hostId), username: "broadcast_host", joinedAt: now },
        { uid: String(payerId), username: "broadcast_payer", joinedAt: now },
      ],
      playerUids: [String(hostId), String(payerId)],
      location: "Selected broadcast areas",
      locationMode: "broadcast",
      broadcastAreas: ["Synthetic Area"],
      broadcastRequestStatus: "waiting_for_zones",
      broadcastRequestStartedAt: now - 60_000,
      broadcastRequestExpiresAt: now - 1,
      scheduledStartAt: now + 60_000,
      durationMinutes: 60,
      pricing: { perPlayer: 30, currency: "PKR" },
      slotsA: [],
      slotsB: [],
      bookingSource: "player",
      paymentStatus: "paid",
      paymentAmount: 20,
      paymentReservedSlots: 1,
      paymentCurrency: "PKR",
      createdAt: now,
      updatedAt: now,
    });
    const intentId = await ctx.db.insert("bookingIntents", {
      matchroomId: roomId,
      createdByUid: payerId,
      side: "A",
      selectedSlots: [0],
      selectedSlotIds: ["A1"],
      status: "confirmed",
      paymentStatus: "paid",
      heldStatus: "none",
      pricing: { totalCost: 30, perPlayerCost: 30, currency: "PKR" },
      createdAt: now,
      updatedAt: now,
    });
    let requestId: any;
    let offerId: any;
    if (withRejectedCounterOffer) {
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: hostId,
        name: "Synthetic Broadcast Zone",
        status: "active",
        games: ["cs2"],
        branches: [{ id: "branch-1", name: "Branch 1" }],
        createdAt: now,
        updatedAt: now,
      });
      requestId = await ctx.db.insert("bookingRequests", {
        userId: hostId,
        gameKey: "cs2",
        requestKind: "broadcast_fanout",
        status: "open",
        locationMode: "broadcast",
        playerCount: 2,
        matchroomId: roomId,
        lifecycleStatus: "counter_offer_pending_captains",
        responseExpiresAt: now + 120_000,
        createdAt: now,
        updatedAt: now,
      });
      offerId = await ctx.db.insert("zoneOffers", {
        requestId,
        zoneId,
        status: "pending",
        offerType: "counter_offer",
        requestKind: "broadcast_fanout",
        proposedPrice: 30,
        recipientUids: [String(hostId)],
        expiresAt: now + 120_000,
        responseExpiresAt: now + 120_000,
        createdAt: now,
        updatedAt: now,
      });
    }
    return { hostId, payerId, roomId, intentId, requestId, offerId };
  });
  const holdReference = `matchroom_slot_${String(ids.roomId)}_A1_${String(ids.payerId)}`;
  await t.mutation(internal.wallet.holdFunds, {
    userId: ids.payerId,
    amount: 30,
    reference: holdReference,
    metadata: { source: "booking_intent_payment_hold", matchroomId: String(ids.roomId), intentId: String(ids.intentId) },
  });
  await t.run(async (ctx) => {
    await ctx.db.patch(ids.intentId, { heldStatus: "held", heldReference: holdReference, heldAmount: 30 });
  });
  if (captureSeatBeforeFailure) {
    await t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: ids.intentId });
  }
  await t.mutation(internal.wallet.deductFundsInternal, {
    userId: ids.hostId,
    amount: 20,
    reference: `matchroom_create:${String(ids.roomId)}`,
    metadata: { matchroomId: String(ids.roomId), source: "matchroom_create" },
  });
  const state = () => t.run(async (ctx) => ({
    room: await ctx.db.get(ids.roomId),
    host: await ctx.db.get(ids.hostId),
    payer: await ctx.db.get(ids.payerId),
    intent: await ctx.db.get(ids.intentId),
    ledger: await ctx.db.query("walletTransactions").collect(),
  }));
  return { t, ids, now, state };
}

describe("broadcast failure settlement", () => {
  test.each([false, true])("no-zone response settles %s captured-seat state and direct-create funds exactly once", async (captured) => {
    const f = await fixture(captured);
    await f.t.mutation(internal.matchroomBroadcast.expireBroadcastFanout, {
      matchroomId: f.ids.roomId,
      startedAt: f.now - 60_000,
    });

    const first = await f.state();
    expect(first.room?.status).toBe("expired");
    expect(first.room?.broadcastRequestStatus).toBe("expired");
    expect(first.intent?.heldStatus).toBe(captured ? "refunded" : "released");
    expect(first.host?.walletBalance).toBe(100);
    expect(first.payer?.walletBalance).toBe(100);
    expect(first.payer?.walletHeldBalance).toBe(0);
    expect(first.ledger.filter((row) => row.type === "refund")).toHaveLength(captured ? 2 : 1);
    expect(first.ledger.filter((row) => row.type === "hold_release")).toHaveLength(captured ? 0 : 1);

    await f.t.mutation(internal.matchrooms.settleBroadcastFailure, {
      matchroomId: f.ids.roomId,
      reason: "no_zone_response",
    });
    expect(await f.state()).toEqual(first);
  });

  test.each([false, true])("last broadcast captain rejection settles %s captured-seat state exactly once", async (captured) => {
    const f = await fixture(captured, true);
    const first = await f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.zoneAdminBooking.respondToCounterOffer, {
      offerId: f.ids.offerId,
      responderUid: String(f.ids.hostId),
      decision: "rejected",
    });
    expect(first).toMatchObject({ status: "rejected", locked: false });

    const settled = await f.state();
    const request = await f.t.run((ctx) => ctx.db.get(f.ids.requestId)) as any;
    const offer = await f.t.run((ctx) => ctx.db.get(f.ids.offerId)) as any;
    expect(settled.room?.status).toBe("cancelled");
    expect(settled.room?.broadcastRequestStatus).toBe("expired");
    expect(request?.status).toBe("cancelled");
    expect(request?.closedReason).toBe("counter_offer_rejected");
    expect(offer?.status).toBe("rejected");
    expect(settled.intent?.heldStatus).toBe(captured ? "refunded" : "released");
    expect(settled.payer?.walletBalance).toBe(100);
    expect(settled.payer?.walletHeldBalance).toBe(0);
    expect(settled.host?.walletBalance).toBe(100);
    expect(settled.ledger.filter((row) => row.type === "hold_release")).toHaveLength(captured ? 0 : 1);
    expect(settled.ledger.filter((row) => row.type === "refund")).toHaveLength(captured ? 2 : 1);

    const retry = await f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.zoneAdminBooking.respondToCounterOffer, {
      offerId: f.ids.offerId,
      responderUid: String(f.ids.hostId),
      decision: "rejected",
    });
    expect(retry).toMatchObject({ alreadyClosed: true });
    expect(await f.state()).toEqual(settled);
  });
});
