import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

test("host deletion refunds the exact room payment and releases its allocated venue resource", async () => {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "host-delete-settlement-owner",
    email: "host-delete-settlement@example.test",
    fullName: "Synthetic Room Owner",
    username: "host_delete_owner",
    usernameLower: "host_delete_owner",
    accountType: "player",
    isOnline: false,
    playsCs2: true,
    kycVerificationStatus: "verified",
    walletBalance: 100,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
    createdAt: 1,
    updatedAt: 1,
  }));
  const zoneId = await t.run((ctx) => ctx.db.insert("zones", {
    ownerUid: userId,
    name: "Synthetic Host Deletion Venue",
    status: "active",
    games: ["cs2"],
    branches: [{ id: "host-delete-branch", name: "Synthetic Branch" }],
    pricing: { pc: { standard: { price: 25 } } },
    createdAt: 1,
    updatedAt: 1,
  }));
  const actor = t.withIdentity({ subject: "host-delete-settlement-owner" });
  const roomId = await actor.mutation(api.matchrooms.create, {
    hostUid: String(userId),
    hostName: "host_delete_owner",
    game: "cs2",
    title: "Synthetic Host Deletion Room",
    maxPlayers: 2,
    players: [{ uid: String(userId), username: "host_delete_owner", joinedAt: 1 }],
    playerUids: [String(userId)],
    location: "Online",
    locationMode: "broadcast",
    broadcastAreas: ["Karachi"],
    broadcastRequestStatus: "waiting_for_fill",
    scheduledStartAt: Date.now() + 5 * 24 * 60 * 60 * 1000,
    pricing: { perPlayer: 15, currency: "PKR" },
    slotsA: [],
    slotsB: [],
    bookingSource: "player",
    paymentStatus: "paid",
    paymentAmount: 15,
    paymentReservedSlots: 1,
    paymentCurrency: "PKR",
    clientCreateRequestId: "host-delete-resource-test",
  });
  const resourceId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("zoneResources", {
      zoneId,
      branchId: "host-delete-branch",
      kind: "pc",
      name: "Synthetic Allocated PC",
      assetType: "pc",
      tier: "standard",
      lifecycleStatus: "booked",
      matchroomId: ctx.db.normalizeId("matchrooms", roomId)!,
      bookedAt: Date.now(),
      bookedByUid: String(userId),
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(ctx.db.normalizeId("matchrooms", roomId)!, {
      zoneId: String(zoneId),
      branchId: "host-delete-branch",
      locationMode: "zone",
      resourceIds: [id],
    });
    return id;
  });

  await expect(actor.mutation(api.matchrooms.remove, { matchroomId: roomId })).resolves.toMatchObject({ ok: true });

  const after = await t.run(async (ctx) => ({
    room: await ctx.db.get(ctx.db.normalizeId("matchrooms", roomId)!),
    resource: await ctx.db.get(resourceId),
    user: await ctx.db.get(userId),
    ledger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(10),
    notifications: await ctx.db.query("notifications")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", ctx.db.normalizeId("matchrooms", roomId)!)).take(10),
  }));

  expect(after.room).toMatchObject({ status: "cancelled", cancelReason: "host_deleted" });
  expect(after.resource).toMatchObject({ lifecycleStatus: "available" });
  expect(after.resource?.bookingRequestId).toBeUndefined();
  expect(after.resource?.matchroomId).toBeUndefined();
  expect(after.user).toMatchObject({ walletBalance: 100 });
  expect(after.ledger.map((row) => row.type).sort()).toEqual(["refund", "withdrawal"]);
  expect(after.ledger.find((row) => row.type === "refund")?.reference).toBe(`matchroom_create_refund:${String(roomId)}`);
  expect(after.notifications.filter((row) => row.type === "match.cancelled")).toHaveLength(1);
});

test("Super Admin cancellation is role-gated and releases the room resource", async () => {
  const t = convexTest(schema, modules);
  const { hostId, adminId, roomId, resourceId } = await t.run(async (ctx) => {
    const hostId = await ctx.db.insert("users", {
      authId: "admin-cancel-host",
      email: "admin-cancel-host@example.test",
      fullName: "Synthetic Host",
      username: "admin_cancel_host",
      usernameLower: "admin_cancel_host",
      accountType: "player",
      isOnline: false,
      walletBalance: 100,
      createdAt: 1,
      updatedAt: 1,
    });
    const adminId = await ctx.db.insert("users", {
      authId: "admin-cancel-super-admin",
      email: "admin-cancel-admin@example.test",
      fullName: "Synthetic Super Admin",
      username: "admin_cancel_admin",
      usernameLower: "admin_cancel_admin",
      accountType: "super_admin",
      role: "super_admin",
      isOnline: false,
      createdAt: 1,
      updatedAt: 1,
    });
    const zoneId = await ctx.db.insert("zones", {
      ownerUid: hostId,
      name: "Synthetic Admin Cancellation Venue",
      status: "active",
      games: ["cs2"],
      branches: [{ id: "admin-cancel-branch", name: "Synthetic Branch" }],
      pricing: { pc: { standard: { price: 25 } } },
      createdAt: 1,
      updatedAt: 1,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(hostId),
      hostName: "admin_cancel_host",
      game: "cs2",
      title: "Synthetic Admin Cancellation Room",
      status: "open",
      maxPlayers: 2,
      currentPlayers: 1,
      players: [{ uid: String(hostId), username: "admin_cancel_host", joinedAt: 1 }],
      playerUids: [String(hostId)],
      locationMode: "zone",
      zoneId: String(zoneId),
      branchId: "admin-cancel-branch",
      resourceIds: [],
      pricing: { perPlayer: 0, currency: "PKR" },
      slotsA: [],
      slotsB: [],
      createdAt: 1,
      updatedAt: 1,
    });
    const resourceId = await ctx.db.insert("zoneResources", {
      zoneId,
      branchId: "admin-cancel-branch",
      kind: "pc",
      name: "Synthetic Admin Reserved PC",
      assetType: "pc",
      tier: "standard",
      lifecycleStatus: "booked",
      matchroomId: roomId,
      bookedAt: 1,
      bookedByUid: String(hostId),
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(roomId, { resourceIds: [resourceId] });
    return { hostId, adminId, roomId, resourceId };
  });
  const host = t.withIdentity({ subject: "admin-cancel-host" });
  const admin = t.withIdentity({ subject: "admin-cancel-super-admin" });
  const readState = () => t.run(async (ctx) => ({
    room: await ctx.db.get(roomId),
    resource: await ctx.db.get(resourceId),
    notifications: await ctx.db.query("notifications")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", roomId)).take(10),
  }));
  const before = await readState();

  await expect(host.mutation(api.matchrooms.adminCancel, {
    matchroomId: roomId,
    adminUid: String(hostId),
    reason: "Synthetic administrative review",
  })).rejects.toThrow(/super admin/i);
  expect(await readState()).toEqual(before);

  await expect(admin.mutation(api.matchrooms.adminCancel, {
    matchroomId: roomId,
    adminUid: String(adminId),
    reason: "Synthetic administrative review",
  })).resolves.toMatchObject({ ok: true });
  const after = await readState();
  expect(after.room).toMatchObject({ status: "cancelled", cancelledBy: String(adminId) });
  expect(after.resource).toMatchObject({ lifecycleStatus: "available" });
  expect(after.resource?.matchroomId).toBeUndefined();
  expect(after.notifications.filter((row) => row.type === "match.cancelled")).toHaveLength(1);
});

test("Super Admin cancellation recovers venue payout and audits the platform commission", async () => {
  const t = convexTest(schema, modules);
  const fixture = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert("users", {
      authId: "post-payout-cancel-player",
      email: "post-payout-player@example.test",
      fullName: "Synthetic Paid Player",
      username: "post_payout_player",
      usernameLower: "post_payout_player",
      accountType: "player",
      role: "player",
      isOnline: false,
      walletBalance: 500,
      walletHeldBalance: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const ownerId = await ctx.db.insert("users", {
      authId: "post-payout-cancel-owner",
      email: "post-payout-owner@example.test",
      fullName: "Synthetic Paid Venue",
      username: "post_payout_owner",
      usernameLower: "post_payout_owner",
      accountType: "zone",
      role: "zone_admin",
      isOnline: false,
      walletBalance: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const adminId = await ctx.db.insert("users", {
      authId: "post-payout-cancel-admin",
      email: "post-payout-admin@example.test",
      fullName: "Synthetic Super Admin",
      username: "post_payout_admin",
      usernameLower: "post_payout_admin",
      accountType: "super_admin",
      role: "super_admin",
      isOnline: false,
      createdAt: 1,
      updatedAt: 1,
    });
    const zoneId = await ctx.db.insert("zones", {
      ownerUid: ownerId,
      name: "Synthetic Post-Payout Venue",
      status: "active",
      games: ["cs2"],
      branches: [{ id: "post-payout-branch", name: "Synthetic Branch" }],
      normalPayoutRate: 0.9,
      createdAt: 1,
      updatedAt: 1,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(playerId),
      hostName: "post_payout_player",
      game: "cs2",
      title: "Synthetic Completed Paid Matchroom",
      status: "completed",
      maxPlayers: 2,
      currentPlayers: 2,
      players: [
        { uid: String(playerId), username: "post_payout_player", joinedAt: 1 },
        { uid: "post-payout-opponent", username: "synthetic_opponent", joinedAt: 1 },
      ],
      playerUids: [String(playerId), "post-payout-opponent"],
      zoneId: String(zoneId),
      zoneOwnerUid: String(ownerId),
      zoneAdminApproved: true,
      venueConfirmedAt: 1,
      branchId: "post-payout-branch",
      pricing: { perPlayer: 500, currency: "PKR" },
      slotsA: [],
      slotsB: [],
      resultVerification: { status: "resolved", resolvedAt: 1, finalWinner: "team1" },
      completedAt: 2,
      venuePayoutStatus: "pending",
      venuePayoutEligibleAt: 1,
      createdAt: 1,
      updatedAt: 3,
    });
    const payoutReference = `venue_payout:${String(roomId)}`;
    const intentId = await ctx.db.insert("bookingIntents", {
      matchroomId: roomId,
      createdByUid: playerId,
      createdByUsername: "post_payout_player",
      side: "A",
      selectedSlots: [0],
      status: "confirmed",
      paymentStatus: "paid",
      heldStatus: "captured",
      heldAmount: 500,
      heldReference: undefined,
      heldCapturedAt: 2,
      pricing: { totalCost: 500, perPlayerCost: 500, currency: "PKR" },
      createdAt: 1,
      updatedAt: 2,
    });
    const holdReference = `synthetic-post-payout-hold:${String(intentId)}`;
    await ctx.db.patch(intentId, { heldStatus: "held", heldReference: holdReference });
    return { playerId, ownerId, adminId, roomId, intentId, payoutReference, holdReference };
  });
  await t.mutation(internal.wallet.holdFunds, {
    userId: fixture.playerId,
    amount: 500,
    reference: fixture.holdReference,
    metadata: { source: "booking_intent_payment_hold", matchroomId: String(fixture.roomId), intentId: String(fixture.intentId) },
  });
  await t.mutation(internal.wallet.captureHeldFunds, {
    userId: fixture.playerId,
    amount: 500,
    reference: `capture:booking_intent:${String(fixture.intentId)}`,
    originalHoldReference: fixture.holdReference,
    metadata: { source: "booking_intent_capture", matchroomId: String(fixture.roomId), intentId: String(fixture.intentId) },
  });
  await t.run((ctx) => ctx.db.patch(fixture.intentId, { heldStatus: "captured", heldCapturedAt: 2 }));
  const initialPayout = await t.mutation(internal.matchrooms.settleVenuePayoutAfterResult, {
    matchroomId: fixture.roomId,
  });
  expect(initialPayout).toMatchObject({ ok: true, result: { status: "paid", amount: 450, reference: fixture.payoutReference } });
  const admin = t.withIdentity({ subject: "post-payout-cancel-admin" });

  await expect(admin.mutation(api.matchrooms.adminCancel, {
    matchroomId: fixture.roomId,
    adminUid: String(fixture.adminId),
    reason: "Synthetic exceptional review",
  })).resolves.toMatchObject({ ok: true });

  const payoutRetry = await t.mutation(internal.matchrooms.settleVenuePayoutAfterResult, {
    matchroomId: fixture.roomId,
  });
  expect(payoutRetry).toMatchObject({ ok: true, result: null });

  const after = await t.run(async (ctx) => ({
    room: await ctx.db.get(fixture.roomId),
    intent: await ctx.db.get(fixture.intentId),
    player: await ctx.db.get(fixture.playerId),
    owner: await ctx.db.get(fixture.ownerId),
    payoutTransactions: await ctx.db.query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", fixture.payoutReference)).collect(),
    recoveryTransactions: await ctx.db.query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", `venue_payout_recovery:${String(fixture.roomId)}`)).collect(),
    playerLedger: await ctx.db.query("walletTransactions")
      .withIndex("by_userId", (q) => q.eq("userId", fixture.playerId)).order("asc").collect(),
  }));

  expect(after.room).toMatchObject({ status: "cancelled", venuePayoutStatus: "paid", venuePayoutAmount: 450 });
  expect(after.intent?.heldStatus).toBe("refunded");
  expect(after.player).toMatchObject({ walletBalance: 500, walletHeldBalance: 0 });
  expect(after.owner).toMatchObject({ walletBalance: 0 });
  expect(after.payoutTransactions).toHaveLength(1);
  expect(after.payoutTransactions[0]).toMatchObject({
    amount: 450,
    status: "completed",
    reference: fixture.payoutReference,
    metadata: { grossAmount: 500, platformShareAmount: 50 },
  });
  expect(after.recoveryTransactions).toHaveLength(1);
  expect(after.recoveryTransactions[0]).toMatchObject({
    type: "withdrawal",
    amount: 450,
    metadata: {
      source: "matchroom_admin_cancellation_payout_recovery",
      originalPayoutReference: fixture.payoutReference,
      grossAmount: 500,
      platformCommissionRecovery: 50,
    },
  });
  expect(after.playerLedger.map((row) => row.type)).toEqual(["hold", "hold_capture", "refund"]);
  expect(after.playerLedger[2]?.amount).toBe(500);
});
