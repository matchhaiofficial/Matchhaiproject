import { convexTest, type TestConvex } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

type FixtureIds = {
  hostId: Id<"users">;
  payerId: Id<"users">;
  roomId: Id<"matchrooms">;
  intentId: Id<"bookingIntents">;
};

type BroadcastFixtureBase = {
  t: TestConvex<typeof schema>;
  now: number;
  ids: FixtureIds;
  state: () => Promise<{
    room: import("../convex/_generated/dataModel").Doc<"matchrooms"> | null;
    host: import("../convex/_generated/dataModel").Doc<"users"> | null;
    payer: import("../convex/_generated/dataModel").Doc<"users"> | null;
    intent: import("../convex/_generated/dataModel").Doc<"bookingIntents"> | null;
    ledger: import("../convex/_generated/dataModel").Doc<"walletTransactions">[];
  }>;
};

type CounterOfferIds = {
  requestId: Id<"bookingRequests">;
  offerId: Id<"zoneOffers">;
  zoneId: Id<"zones">;
};

function fixture(captureSeatBeforeFailure: boolean, withRejectedCounterOffer: true): Promise<BroadcastFixtureBase & { ids: FixtureIds & CounterOfferIds }>;
function fixture(captureSeatBeforeFailure?: boolean, withRejectedCounterOffer?: false): Promise<BroadcastFixtureBase & { ids: FixtureIds }>;
async function fixture(captureSeatBeforeFailure = false, withRejectedCounterOffer = false): Promise<BroadcastFixtureBase & { ids: FixtureIds & Partial<CounterOfferIds> }> {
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
    let requestId: Id<"bookingRequests"> | undefined;
    let offerId: Id<"zoneOffers"> | undefined;
    let zoneId: Id<"zones"> | undefined;
    if (withRejectedCounterOffer) {
      zoneId = await ctx.db.insert("zones", {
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
        zoneId,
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
    if (withRejectedCounterOffer && (!requestId || !offerId || !zoneId)) {
      throw new Error("Synthetic broadcast counter-offer fixture was not created");
    }
    return { hostId, payerId, roomId, intentId, ...(requestId && offerId && zoneId ? { requestId, offerId, zoneId } : {}) };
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
  test("broadcast counter-offer stays pending until every captain responds", async () => {
    const f = await fixture(false, true);
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.ids.roomId, { captainUidA: String(f.ids.hostId), captainUidB: String(f.ids.payerId) });
      await ctx.db.patch(f.ids.offerId, {
        recipientUids: [String(f.ids.hostId), String(f.ids.payerId)],
        scheduleOptions: [{ date: "2026-12-11", time: "18:00", startAt: f.now + 7 * 24 * 60 * 60 * 1000 }],
      });
    });
    const hostResponse = await f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.zoneAdminBooking.respondToCounterOffer, {
      offerId: f.ids.offerId, responderUid: String(f.ids.hostId), decision: "accepted", selectedOptionIndex: 0,
    });
    expect(hostResponse).toMatchObject({ status: "pending", acceptedCount: 1, requiredCount: 2, locked: false });
    expect((await f.t.run((ctx) => ctx.db.get(f.ids.offerId)))?.status).toBe("pending");

    const secondCaptainResponse = await f.t.withIdentity({ subject: "broadcast_payer" }).mutation(api.zoneAdminBooking.respondToCounterOffer, {
      offerId: f.ids.offerId, responderUid: String(f.ids.payerId), decision: "rejected",
    });
    expect(secondCaptainResponse).toMatchObject({ status: "rejected", locked: false });
    expect((await f.t.run((ctx) => ctx.db.get(f.ids.offerId)))?.status).toBe("rejected");
  });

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

  test("zone rejection preserves a pending broadcast alternative, then settles after the last rejection", async () => {
    const f = await fixture(false, true);
    const scenario = await f.t.run(async (ctx) => {
      const request = await ctx.db.get(f.ids.requestId);
      const room = await ctx.db.get(f.ids.roomId);
      if (!request) throw new Error("Synthetic broadcast request missing");
      if (!room) throw new Error("Synthetic broadcast room missing");
      await ctx.db.patch(request._id, { lifecycleStatus: "broadcast_waiting_for_zones" });
      await ctx.db.patch(f.ids.roomId, {
        broadcastRequestExpiresAt: f.now + 120_000,
        scheduledStartAt: f.now + 7 * 24 * 60 * 60 * 1000,
      });
      const rejectedResourceId = await ctx.db.insert("zoneResources", {
        zoneId: f.ids.zoneId, branchId: "branch-1", kind: "pc", name: "Rejected Venue Resource",
        assetType: "pc", tier: "standard", lifecycleStatus: "held", bookingRequestId: f.ids.requestId,
        matchroomId: f.ids.roomId, createdAt: f.now, updatedAt: f.now,
      });
      await ctx.db.patch(f.ids.requestId, { allocatedResourceIds: [rejectedResourceId] });
      const offer = await ctx.db.get(f.ids.offerId);
      if (offer) await ctx.db.patch(offer._id, { status: "rejected" });
      const siblingRequestId = await ctx.db.insert("bookingRequests", {
        userId: f.ids.hostId,
        gameKey: "cs2",
        requestKind: "broadcast_fanout",
        status: "open",
        lifecycleStatus: "broadcast_waiting_for_zones",
        locationMode: "broadcast",
        playerCount: 2,
        matchroomId: f.ids.roomId,
        zoneId: f.ids.zoneId,
        createdAt: f.now,
        updatedAt: f.now,
      });
      return { siblingRequestId, rejectedResourceId };
    });
    const owner = f.t.withIdentity({ subject: "broadcast_host" });
    const rejectionArgs = {
      adminUid: String(f.ids.hostId),
      zoneId: String(f.ids.zoneId),
      reason: "Synthetic venue declined",
    };

    await owner.mutation(api.zoneAdminBooking.rejectBookingRequest, {
      ...rejectionArgs, requestId: f.ids.requestId,
    });
    await expect(owner.mutation(api.zoneAdminBooking.rejectBookingRequest, {
      ...rejectionArgs, requestId: f.ids.requestId,
    })).rejects.toThrow(/can no longer be updated/i);
    const midway = await f.state();
    expect(midway.room?.status).toBe("open");
    expect(midway.room?.broadcastRequestStatus).toBe("waiting_for_zones");
    expect(midway.intent?.heldStatus).toBe("held");
    expect(midway.payer?.walletBalance).toBe(70);
    expect(await f.t.run((ctx) => ctx.db.get(scenario.rejectedResourceId))).toMatchObject({ lifecycleStatus: "available" });
    const declineNotices = await f.t.run((ctx) => ctx.db.query("notifications")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", f.ids.roomId)).collect());
    expect(declineNotices.filter((row) => row.title === "A venue declined")).toHaveLength(2);

    await owner.mutation(api.zoneAdminBooking.rejectBookingRequest, {
      ...rejectionArgs, requestId: scenario.siblingRequestId,
    });
    const final = await f.state();
    expect(final.room?.status).toBe("expired");
    expect(final.room?.broadcastRequestStatus).toBe("expired");
    expect(final.intent?.heldStatus).toBe("released");
    expect(final.payer).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(final.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
    expect(final.ledger.filter((row) => row.type === "refund")).toHaveLength(1);
  });

  test("one venue rejection leaves an already accepted broadcast venue and its room intact", async () => {
    const f = await fixture(false, true);
    const acceptedRequestId = await f.t.run(async (ctx) => {
      const room = await ctx.db.get(f.ids.roomId);
      const request = await ctx.db.get(f.ids.requestId);
      const offer = await ctx.db.get(f.ids.offerId);
      if (!room || !request || !offer) throw new Error("Synthetic broadcast state missing");
      await ctx.db.patch(request._id, { lifecycleStatus: "broadcast_waiting_for_zones" });
      await ctx.db.patch(offer._id, { status: "rejected" });
      const winner = await ctx.db.insert("bookingRequests", {
        userId: f.ids.hostId,
        gameKey: "cs2",
        requestKind: "broadcast_fanout",
        status: "accepted",
        lifecycleStatus: "zone_confirmed",
        locationMode: "broadcast",
        playerCount: 2,
        matchroomId: f.ids.roomId,
        zoneId: f.ids.zoneId,
        createdAt: f.now,
        updatedAt: f.now,
      });
      await ctx.db.patch(f.ids.roomId, {
        broadcastRequestStatus: "zone_confirmed",
        confirmedZoneId: String(f.ids.zoneId),
        venueConfirmedAt: f.now,
        zoneAdminApproved: true,
        broadcastRequestExpiresAt: f.now + 120_000,
        scheduledStartAt: f.now + 7 * 24 * 60 * 60 * 1000,
      });
      return winner;
    });
    const owner = f.t.withIdentity({ subject: "broadcast_host" });
    await owner.mutation(api.zoneAdminBooking.rejectBookingRequest, {
      requestId: f.ids.requestId,
      adminUid: String(f.ids.hostId),
      zoneId: String(f.ids.zoneId),
      reason: "A different broadcast venue was already accepted",
    });

    const after = await f.state();
    const winner = await f.t.run((ctx) => ctx.db.get(acceptedRequestId));
    expect(after.room).toMatchObject({ status: "open", broadcastRequestStatus: "zone_confirmed", zoneAdminApproved: true });
    expect(winner).toMatchObject({ status: "accepted", lifecycleStatus: "zone_confirmed" });
    expect(after.intent?.heldStatus).toBe("held");
    expect(after.payer).toMatchObject({ walletBalance: 70, walletHeldBalance: 30 });
    expect(after.ledger.filter((row) => row.type === "refund" || row.type === "hold_release")).toHaveLength(0);
  });

  test("concurrent venue acceptance and a different venue rejection settle to the accepted venue", async () => {
    const f = await fixture(false, true);
    const contender = await f.t.run(async (ctx) => {
      const alternateOwnerId = await ctx.db.insert("users", {
        authId: "broadcast-alternate-owner", email: "broadcast-alternate@example.test",
        fullName: "Alternate Venue Owner", username: "alternate_owner", usernameLower: "alternate_owner",
        accountType: "zone", isOnline: false, kycVerificationStatus: "verified",
        walletBalance: 0, createdAt: f.now, updatedAt: f.now,
      });
      const alternateZoneId = await ctx.db.insert("zones", {
        ownerUid: alternateOwnerId, name: "Alternate Broadcast Zone", status: "active", games: ["cs2"],
        branches: [{ id: "branch-2", name: "Branch 2" }], createdAt: f.now, updatedAt: f.now,
      });
      const alternateRequestId = await ctx.db.insert("bookingRequests", {
        userId: f.ids.hostId, gameKey: "cs2", requestKind: "broadcast_fanout", zoneId: alternateZoneId,
        status: "open", lifecycleStatus: "broadcast_waiting_for_zones", locationMode: "broadcast",
        playerCount: 2, matchroomId: f.ids.roomId, responseExpiresAt: f.now + 120_000,
        createdAt: f.now, updatedAt: f.now,
      });
      const resourceId = await ctx.db.insert("zoneResources", {
        zoneId: f.ids.zoneId, branchId: "branch-1", kind: "pc", name: "Winner Resource",
        assetType: "pc", tier: "standard", lifecycleStatus: "held", bookingRequestId: f.ids.requestId,
        matchroomId: f.ids.roomId, createdAt: f.now, updatedAt: f.now,
      });
      await ctx.db.patch(f.ids.requestId, {
        lifecycleStatus: "broadcast_waiting_for_zones", allocatedResourceIds: [resourceId],
      });
      await ctx.db.patch(f.ids.offerId, {
        offerType: "standard_accept", zoneOwnerUid: String(f.ids.hostId), zoneName: "Winning Zone",
        branchId: "branch-1", branchName: "Branch 1", resourceIds: [resourceId],
      });
      await ctx.db.patch(f.ids.roomId, {
        broadcastRequestExpiresAt: f.now + 120_000,
        scheduledStartAt: f.now + 7 * 24 * 60 * 60 * 1000,
      });
      return { alternateOwnerId, alternateZoneId, alternateRequestId, resourceId };
    });

    const results = await Promise.allSettled([
      f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.matchroomBroadcast.selectBroadcastOffer, {
        matchroomId: f.ids.roomId,
        offerId: f.ids.offerId,
      }),
      f.t.withIdentity({ subject: "broadcast-alternate-owner" }).mutation(api.zoneAdminBooking.rejectBookingRequest, {
        requestId: contender.alternateRequestId,
        adminUid: String(contender.alternateOwnerId),
        zoneId: String(contender.alternateZoneId),
        reason: "Competing venue declined",
      }),
    ]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    const after = await f.state();
    const winner = await f.t.run((ctx) => ctx.db.get(f.ids.requestId));
    const alternate = await f.t.run((ctx) => ctx.db.get(contender.alternateRequestId));
    const resource = await f.t.run((ctx) => ctx.db.get(contender.resourceId));
    expect(after.room).toMatchObject({ broadcastRequestStatus: "zone_confirmed", confirmedZoneId: String(f.ids.zoneId) });
    expect(winner).toMatchObject({ status: "accepted", lifecycleStatus: "zone_confirmed" });
    expect(alternate?.status).toBe("cancelled");
    expect(resource).toMatchObject({ lifecycleStatus: "booked", bookingRequestId: f.ids.requestId, matchroomId: f.ids.roomId });
    expect(after.intent?.heldStatus).toBe("held");
    expect(after.payer).toMatchObject({ walletBalance: 70, walletHeldBalance: 30 });
    expect(after.ledger.filter((row) => row.type === "refund" || row.type === "hold_release")).toHaveLength(0);
  });

  test("a rejected request plus an expired final alternative terminalizes the unconfirmed room", async () => {
    const f = await fixture(false, true);
    const siblingRequestId = await f.t.run(async (ctx) => await ctx.db.insert("bookingRequests", {
      userId: f.ids.hostId,
      gameKey: "cs2",
      requestKind: "broadcast_fanout",
      status: "open",
      lifecycleStatus: "broadcast_waiting_for_zones",
      locationMode: "broadcast",
      playerCount: 2,
      matchroomId: f.ids.roomId,
      zoneId: f.ids.zoneId,
      responseExpiresAt: f.now + 120_000,
      createdAt: f.now,
      updatedAt: f.now,
    }));
    await f.t.run(async (ctx) => {
      const request = await ctx.db.get(f.ids.requestId);
      const offer = await ctx.db.get(f.ids.offerId);
      const room = await ctx.db.get(f.ids.roomId);
      if (!request || !offer) throw new Error("Synthetic counter-offer missing");
      await ctx.db.patch(request._id, { responseExpiresAt: f.now - 1 });
      await ctx.db.patch(offer._id, { expiresAt: f.now - 1, responseExpiresAt: f.now - 1 });
      if (room) await ctx.db.patch(f.ids.roomId, {
        broadcastRequestExpiresAt: f.now + 120_000,
        scheduledStartAt: f.now + 7 * 24 * 60 * 60 * 1000,
      });
    });
    await f.t.mutation(internal.matchroomBroadcast.expireBroadcastCounterOffer, { offerId: f.ids.offerId });
    const whileAlternativeOpen = await f.state();
    expect(whileAlternativeOpen.room?.status).toBe("open");
    expect(whileAlternativeOpen.intent?.heldStatus).toBe("held");
    await f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.zoneAdminBooking.rejectBookingRequest, {
      requestId: siblingRequestId,
      adminUid: String(f.ids.hostId),
      zoneId: String(f.ids.zoneId),
      reason: "Last remaining zone declined",
    });
    const result = await f.state();
    expect(result.room?.status).toBe("expired");
    expect(result.room?.broadcastRequestStatus).toBe("expired");
    expect(result.intent?.heldStatus).toBe("released");
    expect(result.payer).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(result.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
  });

  test("all pending broadcast counter-offers expire before the room is settled", async () => {
    const f = await fixture(false, true);
    const sibling = await f.t.run(async (ctx) => {
      const requestId = await ctx.db.insert("bookingRequests", {
        userId: f.ids.hostId, gameKey: "cs2", requestKind: "broadcast_fanout", zoneId: f.ids.zoneId,
        status: "open", lifecycleStatus: "broadcast_waiting_for_zones", locationMode: "broadcast",
        playerCount: 2, matchroomId: f.ids.roomId, responseExpiresAt: f.now + 120_000,
        createdAt: f.now, updatedAt: f.now,
      });
      const offerId = await ctx.db.insert("zoneOffers", {
        requestId, zoneId: f.ids.zoneId, status: "pending", offerType: "counter_offer",
        requestKind: "broadcast_fanout", proposedPrice: 30, recipientUids: [String(f.ids.hostId)],
        expiresAt: f.now + 120_000, responseExpiresAt: f.now + 120_000,
        createdAt: f.now, updatedAt: f.now,
      });
      const firstRequest = await ctx.db.get(f.ids.requestId);
      const firstOffer = await ctx.db.get(f.ids.offerId);
      if (!firstRequest || !firstOffer) throw new Error("Synthetic broadcast offer missing");
      await ctx.db.patch(firstRequest._id, { lifecycleStatus: "broadcast_waiting_for_zones" });
      await ctx.db.patch(firstOffer._id, { expiresAt: f.now - 1, responseExpiresAt: f.now - 1 });
      await ctx.db.patch(offerId, { expiresAt: f.now - 1, responseExpiresAt: f.now - 1 });
      await ctx.db.patch(f.ids.roomId, {
        broadcastRequestExpiresAt: f.now + 120_000,
        scheduledStartAt: f.now + 7 * 24 * 60 * 60 * 1000,
      });
      return { requestId, offerId };
    });

    await f.t.mutation(internal.matchroomBroadcast.expireBroadcastCounterOffer, { offerId: f.ids.offerId });
    expect((await f.state()).room?.status).toBe("open");
    await f.t.mutation(internal.matchroomBroadcast.expireBroadcastCounterOffer, { offerId: sibling.offerId });
    const after = await f.state();
    expect(after.room?.status).toBe("expired");
    expect(after.room?.broadcastRequestStatus).toBe("expired");
    expect(after.intent?.heldStatus).toBe("released");
    expect(after.payer).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(after.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
    expect(await f.t.mutation(internal.matchroomBroadcast.expireBroadcastCounterOffer, { offerId: sibling.offerId }))
      .toMatchObject({ expired: false });
    expect(await f.state()).toEqual(after);
  });

  test("kickoff cancellation closes pending offers and rejects late venue acceptance", async () => {
    const f = await fixture(false, true);
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.ids.roomId, {
        scheduledStartAt: Date.now() - 1,
        startTime: Date.now() - 1,
        broadcastRequestExpiresAt: Date.now() + 120_000,
      });
      await ctx.db.patch(f.ids.intentId, { captureScheduledAt: Date.now() - 1 });
    });
    await f.t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: f.ids.intentId });
    await expect(f.t.withIdentity({ subject: "broadcast_host" }).mutation(api.matchroomBroadcast.selectBroadcastOffer, {
      matchroomId: f.ids.roomId,
      offerId: f.ids.offerId,
    })).rejects.toThrow(/no longer available/i);
    const after = await f.state();
    const request: any = await f.t.run((ctx) => ctx.db.get(f.ids.requestId));
    const offer: any = await f.t.run((ctx) => ctx.db.get(f.ids.offerId));
    expect(after.room?.status).toBe("cancelled");
    expect(request?.status).toBe("cancelled");
    expect(offer?.status).toBe("expired");
    expect(after.intent?.heldStatus).toBe("released");
    expect(after.payer).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(after.ledger.filter((row) => row.type === "hold_capture")).toHaveLength(0);
    expect(after.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
    expect(after.room?.venuePayoutStatus).not.toBe("paid");
    expect(after.ledger.some((row) => String(row.reference || "").startsWith("venue_payout:"))).toBe(false);
    const retry = await f.t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: f.ids.intentId });
    expect(retry).toMatchObject({ captured: false, reason: "not_held" });
    expect(await f.state()).toEqual(after);
  });
});
