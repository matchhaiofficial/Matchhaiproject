import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { getKarachiDateString, parseKarachiDateTimeMillis } from "../convex/karachiDateTime";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function rejectionFixture(includeMalformedHold: boolean) {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const now = Date.now();
  const scheduledDate = getKarachiDateString(now + 7 * 24 * 60 * 60 * 1000)!;
  const scheduledTime = "19:00";
  const scheduledStartAt = parseKarachiDateTimeMillis(scheduledDate, scheduledTime)!;
  const ids = await t.run(async (ctx) => {
    const zoneOwnerId = await ctx.db.insert("users", {
      authId: "settlement-zone-owner",
      email: "settlement-zone-owner@example.test",
      fullName: "Synthetic Zone Owner",
      username: "settlement_zone_owner",
      usernameLower: "settlement_zone_owner",
      accountType: "zone",
      isOnline: false,
      kycVerificationStatus: "verified",
      walletBalance: 100,
      createdAt: now,
      updatedAt: now,
    });
    const playerId = await ctx.db.insert("users", {
      authId: "settlement-booking-player",
      email: "settlement-booking-player@example.test",
      fullName: "Synthetic Booking Player",
      username: "settlement_booking_player",
      usernameLower: "settlement_booking_player",
      accountType: "player",
      isOnline: false,
      kycVerificationStatus: "verified",
      walletBalance: 100,
      walletHeldBalance: 0,
      createdAt: now,
      updatedAt: now,
    });
    const zoneId = await ctx.db.insert("zones", {
      ownerUid: zoneOwnerId,
      name: "Synthetic Settlement Venue",
      status: "active",
      games: ["cs2"],
      branches: [{ id: "settlement-branch", name: "Synthetic Branch" }],
      pricing: { pc: { standard: { price: 25 } } },
      createdAt: now,
      updatedAt: now,
    });
    const matchroomId = await ctx.db.insert("matchrooms", {
      hostUid: String(playerId),
      hostName: "settlement_booking_player",
      game: "cs2",
      title: "Synthetic Venue Rejection",
      status: "open",
      maxPlayers: 2,
      currentPlayers: 1,
      players: [{ uid: String(playerId), username: "settlement_booking_player", joinedAt: now }],
      playerUids: [String(playerId)],
      locationMode: "zone",
      zoneId: String(zoneId),
      branchId: "settlement-branch",
      scheduledDate,
      scheduledTime,
      scheduledStartAt,
      durationMinutes: 60,
      selectedZoneRateKey: "pc:standard",
      requestedResourceAssetType: "pc",
      requestedResourceTier: "standard",
      pricing: { perPlayer: 25, currency: "PKR" },
      slotsA: [{ slotId: "A1", uid: String(playerId), status: "confirmed" }],
      slotsB: [{ slotId: "B1", status: "open" }],
      createdAt: now,
      updatedAt: now,
    });
    const requestId = await ctx.db.insert("bookingRequests", {
      userId: playerId,
      gameKey: "cs2",
      zoneId,
      userName: "settlement_booking_player",
      title: "Synthetic booking request",
      status: "open",
      requestKind: "direct_zone",
      workflowVersion: "canonical_v2",
      preferredDate: now + 7 * 24 * 60 * 60 * 1000,
      preferredTime: "19:00",
      locationMode: "zone",
      playerCount: 1,
      matchroomId,
      createdAt: now,
      updatedAt: now,
    });
    const resourceIds = [];
    for (let index = 0; index < 10; index += 1) {
      resourceIds.push(await ctx.db.insert("zoneResources", {
        zoneId,
        branchId: "settlement-branch",
        kind: "pc",
        name: `Synthetic Reserved PC ${index + 1}`,
        assetType: "pc",
        tier: "standard",
        lifecycleStatus: "booked",
        bookingRequestId: requestId,
        matchroomId,
        bookedAt: now,
        bookedByUid: String(playerId),
        createdAt: now,
        updatedAt: now,
      }));
    }
    await ctx.db.patch(matchroomId, { resourceIds });
    const validIntentId = await ctx.db.insert("bookingIntents", {
      matchroomId,
      createdByUid: playerId,
      createdByUsername: "settlement_booking_player",
      side: "A",
      selectedSlots: [0],
      selectedSlotIds: ["A2"],
      status: "confirmed",
      paymentStatus: "paid",
      heldStatus: "none",
      pricing: { totalCost: 25, perPlayerCost: 25, currency: "PKR" },
      createdAt: now,
      updatedAt: now,
    });
    const malformedIntentId = includeMalformedHold ? await ctx.db.insert("bookingIntents", {
      matchroomId,
      createdByUid: playerId,
      createdByUsername: "settlement_booking_player",
      side: "A",
      selectedSlots: [1],
      selectedSlotIds: ["A3"],
      status: "confirmed",
      paymentStatus: "paid",
      heldStatus: "held",
      heldAmount: 25,
      // A missing original hold reference must prevent the settlement from
      // claiming that this payment was safely released.
      pricing: { totalCost: 25, perPlayerCost: 25, currency: "PKR" },
      createdAt: now,
      updatedAt: now,
    }) : null;
    return { zoneOwnerId, playerId, zoneId, matchroomId, requestId, resourceIds, validIntentId, malformedIntentId,
      scheduledDate, scheduledTime };
  });
  const validHoldReference = `synthetic-rejection-hold:${String(ids.validIntentId)}`;
  await t.mutation(internal.wallet.holdFunds, {
    userId: ids.playerId,
    amount: 25,
    reference: validHoldReference,
    metadata: { source: "booking_intent_payment_hold", matchroomId: String(ids.matchroomId), intentId: String(ids.validIntentId) },
  });
  await t.run((ctx) => ctx.db.patch(ids.validIntentId, {
    heldStatus: "held", heldAmount: 25, heldReference: validHoldReference,
  }));
  const actor = t.withIdentity({ subject: "settlement-zone-owner" });
  const readState = () => t.run(async (ctx) => ({
    request: await ctx.db.get(ids.requestId),
    room: await ctx.db.get(ids.matchroomId),
    resources: await Promise.all(ids.resourceIds.map((id) => ctx.db.get(id))),
    validIntent: await ctx.db.get(ids.validIntentId),
    malformedIntent: ids.malformedIntentId ? await ctx.db.get(ids.malformedIntentId) : null,
    player: await ctx.db.get(ids.playerId),
    ledger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", ids.playerId)).take(10),
    notifications: await ctx.db.query("notifications").withIndex("by_matchroomId", (q) => q.eq("matchroomId", ids.matchroomId)).take(10),
  }));
  return { t, actor, playerActor: t.withIdentity({ subject: "settlement-booking-player" }), ids, readState };
}

test("venue rejection rolls back partial settlement when any hold lacks release evidence", async () => {
  const f = await rejectionFixture(true);
  const before = await f.readState();

  await expect(f.actor.mutation(api.zoneAdminBooking.rejectBookingRequest, {
    requestId: f.ids.requestId,
    adminUid: String(f.ids.zoneOwnerId),
    zoneId: String(f.ids.zoneId),
    reason: "Synthetic settlement boundary",
  })).rejects.toThrow(/Booking funds remain unsettled/i);

  expect(await f.readState()).toEqual(before);
  expect(before.request?.status).toBe("open");
  expect(before.room?.status).toBe("open");
  expect(before.validIntent?.heldStatus).toBe("held");
  expect(before.malformedIntent?.heldStatus).toBe("held");
  expect(before.player).toMatchObject({ walletBalance: 75, walletHeldBalance: 25 });
  expect(before.ledger).toHaveLength(1);
  expect(before.notifications).toHaveLength(0);
});

test("rejecting the only venue cancels the room and releases its resources and hold", async () => {
  const f = await rejectionFixture(false);

  await expect(f.actor.mutation(api.zoneAdminBooking.rejectBookingRequest, {
    requestId: f.ids.requestId,
    adminUid: String(f.ids.zoneOwnerId),
    zoneId: String(f.ids.zoneId),
    reason: "Synthetic venue unavailable",
  })).resolves.toBe(true);

  const after = await f.readState();
  expect(after.request?.status).toBe("cancelled");
  expect(after.room?.status).toBe("cancelled");
  expect(after.room?.playerUids).toEqual([String(f.ids.playerId)]);
  expect(after.resources).toHaveLength(10);
  expect(after.resources.every((resource) => resource?.lifecycleStatus !== "booked")).toBe(true);
  const laterAvailability = await f.actor.query(api.matchrooms.checkRateOptionsAvailability, {
    zoneId: f.ids.zoneId,
    branchId: "settlement-branch",
    game: "cs2",
    scheduledDate: f.ids.scheduledDate,
    scheduledTime: f.ids.scheduledTime,
    durationMinutes: 60,
    options: [{ key: "pc:standard", assetType: "pc", tier: "standard" }],
  });
  expect(laterAvailability[0]).toMatchObject({ available: true, availableCount: 10, requiredCount: 10 });
  expect(after.validIntent?.heldStatus).toBe("released");
  expect(after.player).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
  expect(after.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
  expect(after.ledger.some((row) => row.metadata?.source === "booking_cancellation_charge")).toBe(false);
  expect(after.notifications.filter((row) => row.type === "wallet.booking_credit")).toHaveLength(1);
});

test("scheduled seat capture cancels and releases funds when venue approval is still pending at kickoff", async () => {
  vi.useFakeTimers();
  const f = await rejectionFixture(false);
  const captureAt = Date.now() + 1_000;

  await f.t.run(async (ctx) => {
    const secondPlayerId = await ctx.db.insert("users", {
      authId: "settlement-second-player",
      email: "settlement-second-player@example.test",
      fullName: "Synthetic Second Player",
      username: "settlement_second_player",
      usernameLower: "settlement_second_player",
      accountType: "player",
      isOnline: false,
      kycVerificationStatus: "verified",
      walletBalance: 100,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const room = await ctx.db.get(f.ids.matchroomId);
    if (!room) throw new Error("Synthetic room missing");
    await ctx.db.patch(f.ids.matchroomId, {
      currentPlayers: 2,
      players: [...room.players, { uid: String(secondPlayerId), username: "settlement_second_player", joinedAt: Date.now() }],
      playerUids: [...room.playerUids, String(secondPlayerId)],
      slotsA: [{ slotId: "A1", uid: String(f.ids.playerId), status: "confirmed" }],
      slotsB: [{ slotId: "B1", uid: String(secondPlayerId), status: "confirmed" }],
      scheduledStartAt: captureAt,
      startTime: captureAt,
      zoneAdminApproved: false,
      venueConfirmedAt: undefined,
    });
    await ctx.db.patch(f.ids.validIntentId, { captureScheduledAt: captureAt });
    await ctx.scheduler.runAt(captureAt, internal.matchrooms.captureBookingIntentHold, {
      intentId: f.ids.validIntentId,
    });
  });

  await vi.advanceTimersByTimeAsync(1_001);
  await f.t.finishInProgressScheduledFunctions();

  const after = await f.readState();
  expect(after.request?.status).toBe("cancelled");
  expect(after.room).toMatchObject({
    status: "cancelled",
    currentPlayers: 2,
    zoneAdminApproved: false,
  });
  expect(after.room?.venueConfirmedAt).toBeUndefined();
  expect(after.validIntent?.heldStatus).toBe("released");
  expect(after.player).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
  expect(after.ledger.map((row) => row.type)).toEqual(["hold", "hold_release"]);
});

test("scheduled seat capture proceeds for an already approved venue", async () => {
  const f = await rejectionFixture(false);
  await f.t.run(async (ctx) => {
    const room = await ctx.db.get(f.ids.matchroomId);
    if (!room) throw new Error("Synthetic room missing");
    await ctx.db.patch(f.ids.matchroomId, {
      zoneAdminApproved: true,
      confirmedZoneId: String(f.ids.zoneId),
      venueConfirmedAt: Date.now(),
      confirmedBranchId: "settlement-branch",
    });
    await ctx.db.patch(f.ids.validIntentId, { captureScheduledAt: Date.now() });
  });
  await f.t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: f.ids.validIntentId });
  const after = await f.readState();
  expect(after.room).toMatchObject({ status: "open", zoneAdminApproved: true, confirmedZoneId: String(f.ids.zoneId) });
  expect(after.validIntent?.heldStatus).toBe("captured");
  expect(after.player).toMatchObject({ walletBalance: 75, walletHeldBalance: 0 });
  expect(after.ledger.map((row) => row.type)).toEqual(["hold", "hold_capture"]);
});

test("selected venue cannot accept at the exact final 24-hour boundary", async () => {
  const f = await rejectionFixture(false);
  const now = Date.now();
  await f.t.run(async (ctx) => {
    await ctx.db.patch(f.ids.matchroomId, {
      scheduledStartAt: now + 24 * 60 * 60 * 1000,
      lockAt: now,
      zoneAdminApproved: false,
      venueConfirmedAt: undefined,
      confirmedZoneId: undefined,
    });
  });
  const room = await f.t.run((ctx) => ctx.db.get(f.ids.matchroomId));
  if (!room) throw new Error("Synthetic room missing");
  await expect(f.actor.mutation(api.zoneAdminBooking.acceptBookingRequest, {
    requestId: f.ids.requestId,
    adminUid: String(f.ids.zoneOwnerId),
    zoneId: String(f.ids.zoneId),
    branchId: "settlement-branch",
    resourceIds: f.ids.resourceIds,
    matchroomData: {
      hostUid: String(f.ids.playerId), hostName: "settlement_booking_player",
      game: "cs2", title: "Synthetic booking request", maxPlayers: 2,
      players: room.players, playerUids: room.playerUids,
      scheduledDate: room.scheduledDate, scheduledTime: room.scheduledTime,
      scheduledStartAt: room.scheduledStartAt,
      pricing: { perPlayer: 25, currency: "PKR" }, slotsA: room.slotsA, slotsB: room.slotsB,
    },
  })).rejects.toThrow(/expired|within 24 hours/i);
  const after = await f.readState();
  expect(after.request?.status).toBe("open");
  expect(after.room?.zoneAdminApproved).toBe(false);
  expect(after.resources.every((resource) => resource?.lifecycleStatus === "booked")).toBe(true);
});

test("public start paths reject an unapproved zone booking without capturing its hold", async () => {
  const f = await rejectionFixture(false);
  await f.t.run(async (ctx) => {
    const room = await ctx.db.get(f.ids.matchroomId);
    if (!room) throw new Error("Synthetic room missing");
    await ctx.db.patch(f.ids.matchroomId, {
      currentPlayers: 2,
      players: [...room.players, { uid: "synthetic-second-player", username: "synthetic_second_player", joinedAt: Date.now() }],
      playerUids: [...room.playerUids, "synthetic-second-player"],
      slotsA: [{ slotId: "A1", uid: String(f.ids.playerId), status: "confirmed" }],
      slotsB: [{ slotId: "B1", uid: "synthetic-second-player", status: "confirmed" }],
      scheduledStartAt: Date.now() - 1_000,
      startTime: Date.now() - 1_000,
      zoneAdminApproved: false,
      venueConfirmedAt: undefined,
    });
  });

  const before = await f.readState();
  await expect(f.playerActor.mutation(api.matchrooms.startMatch, {
    matchroomId: f.ids.matchroomId,
    hostUid: String(f.ids.playerId),
  })).rejects.toThrow(/venue_not_confirmed/i);
  await expect(f.playerActor.mutation(api.matchrooms.updateStatus, {
    matchroomId: f.ids.matchroomId,
    status: "in-progress",
  })).rejects.toThrow(/venue_not_confirmed/i);

  expect(await f.readState()).toEqual(before);
  expect(before.room).toMatchObject({ status: "open", currentPlayers: 2, zoneAdminApproved: false });
  expect(before.room?.venueConfirmedAt).toBeUndefined();
  expect(before.validIntent?.heldStatus).toBe("held");
  expect(before.player).toMatchObject({ walletBalance: 75, walletHeldBalance: 25 });
});

test.each(["approved_zone", "confirmed_broadcast", "unallocated_room"] as const)(
  "public start still accepts the %s venue state",
  async (venueState) => {
    const f = await rejectionFixture(false);
    await f.t.run(async (ctx) => {
      const room = await ctx.db.get(f.ids.matchroomId);
      if (!room) throw new Error("Synthetic room missing");
      await ctx.db.patch(f.ids.matchroomId, {
        currentPlayers: 2,
        players: [...room.players, { uid: "synthetic-second-player", username: "synthetic_second_player", joinedAt: Date.now() }],
        playerUids: [...room.playerUids, "synthetic-second-player"],
        slotsA: [{ slotId: "A1", uid: String(f.ids.playerId), status: "confirmed" }],
        slotsB: [{ slotId: "B1", uid: "synthetic-second-player", status: "confirmed" }],
        scheduledStartAt: Date.now() - 1_000,
        startTime: Date.now() - 1_000,
        ...(venueState === "approved_zone" ? { locationMode: "zone" as const, zoneAdminApproved: true } : {}),
        ...(venueState === "confirmed_broadcast" ? {
          locationMode: "broadcast" as const,
          broadcastRequestStatus: "zone_confirmed" as const,
          confirmedZoneId: String(f.ids.zoneId),
          venueConfirmedAt: Date.now(),
        } : {}),
        ...(venueState === "unallocated_room" ? { locationMode: undefined, zoneId: undefined } : {}),
      });
    });

    await expect(f.playerActor.mutation(api.matchrooms.startMatch, {
      matchroomId: f.ids.matchroomId,
      hostUid: String(f.ids.playerId),
    })).resolves.toMatchObject({ ok: true });
    const after = await f.readState();
    expect(after.room?.status).toBe("in-progress");
    expect(after.validIntent?.heldStatus).toBe("captured");
    expect(after.player).toMatchObject({ walletBalance: 75, walletHeldBalance: 0 });
  },
);
