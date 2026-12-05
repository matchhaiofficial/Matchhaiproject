import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

test("host deletion is blocked after venue confirmation", async () => {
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
  const roomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
    hostUid: String(userId), hostName: "host_delete_owner", game: "cs2", title: "Synthetic Host Deletion Room",
    status: "open", maxPlayers: 2, currentPlayers: 1,
    players: [{ uid: String(userId), username: "host_delete_owner", joinedAt: 1 }], playerUids: [String(userId)],
    location: "Online", locationMode: "zone", zoneId: String(zoneId), branchId: "host-delete-branch",
    venueConfirmedAt: Date.now(), scheduledStartAt: Date.now() + 5 * 24 * 60 * 60 * 1000,
    pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
  }));
  const actor = t.withIdentity({ subject: "host-delete-settlement-owner" });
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
      resourceIds: [id],
    });
    return id;
  });

  const before = await t.run(async (ctx) => ({
    room: await ctx.db.get(ctx.db.normalizeId("matchrooms", roomId)!),
    resource: await ctx.db.get(resourceId),
    user: await ctx.db.get(userId),
    ledger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(10),
    notifications: await ctx.db.query("notifications")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", ctx.db.normalizeId("matchrooms", roomId)!)).take(10),
  }));
  await expect(actor.mutation(api.matchrooms.remove, { matchroomId: roomId })).rejects.toThrow(/cannot be ordinarily cancelled/i);

  const after = await t.run(async (ctx) => ({
    room: await ctx.db.get(ctx.db.normalizeId("matchrooms", roomId)!),
    resource: await ctx.db.get(resourceId),
    user: await ctx.db.get(userId),
    ledger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(10),
    notifications: await ctx.db.query("notifications")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", ctx.db.normalizeId("matchrooms", roomId)!)).take(10),
  }));

  expect(after.room).toEqual(before.room);
  expect(after.user).toEqual(before.user);
  expect(after.ledger).toEqual(before.ledger);
  expect(after.resource).toEqual(before.resource);
  expect(after.notifications).toEqual(before.notifications);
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

  await Promise.all([1, 2].map(() => admin.mutation(api.matchrooms.adminCancel, {
    matchroomId: fixture.roomId,
    adminUid: String(fixture.adminId),
    reason: "Synthetic duplicate cancellation retry",
  })));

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
    auditLogs: await ctx.db.query("superAdminAuditLogs")
      .withIndex("by_targetType_targetId", (q) => q.eq("targetType", "matchroom").eq("targetId", String(fixture.roomId))).collect(),
    playerLedger: await ctx.db.query("walletTransactions")
      .withIndex("by_userId", (q) => q.eq("userId", fixture.playerId)).order("asc").collect(),
    revenueEvents: await ctx.db.query("matchhaiRevenueEvents")
      .withIndex("by_matchroomId_and_eventType", (q) => q.eq("matchroomId", fixture.roomId)).collect(),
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
  expect(after.auditLogs.length).toBeGreaterThan(0);
  expect(after.auditLogs.every((row) => row.action === "venue_payout_recovery_cancel" && row.status === "success")).toBe(true);
  expect(after.auditLogs[0]?.metadataSafe).toMatchObject({
    grossAmount: 500,
    platformShareAmount: 50,
    platformShareRecoveryAmount: 50,
    financialTreatment: "venue_payout_recovered_and_platform_share_allocated_to_player_refund",
  });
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
  expect(after.revenueEvents.filter((row) => row.eventType === "commission_recognized")).toHaveLength(1);
  expect(after.revenueEvents.filter((row) => row.eventType === "commission_reversed")).toMatchObject([
    { amountMinor: -5000, idempotencyKey: `commission_reversed:admin_cancel:${String(fixture.roomId)}` },
  ]);
});

async function payoutRecoveryReviewFixture(input: { evidence: "missing" | "bad_commission" | "valid"; pendingWithdrawal?: boolean }) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert("users", {
      authId: "review-payout-player", email: "review-player@example.test", fullName: "Review Player",
      username: "review_player", usernameLower: "review_player", accountType: "player", role: "player",
      isOnline: false, walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
    });
    const ownerId = await ctx.db.insert("users", {
      authId: "review-payout-owner", email: "review-owner@example.test", fullName: "Review Venue",
      username: "review_owner", usernameLower: "review_owner", accountType: "zone", role: "zone_admin",
      isOnline: false, walletBalance: 0, createdAt: 1, updatedAt: 1,
    });
    const adminId = await ctx.db.insert("users", {
      authId: "review-payout-admin", email: "review-admin@example.test", fullName: "Review Admin",
      username: "review_admin", usernameLower: "review_admin", accountType: "super_admin", role: "super_admin",
      isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(playerId), hostName: "review_player", game: "cs2", title: "Recovery review room",
      status: "completed", maxPlayers: 2, currentPlayers: 2,
      players: [{ uid: String(playerId), username: "review_player", joinedAt: 1 }],
      playerUids: [String(playerId)], zoneOwnerUid: String(ownerId),
      pricing: { perPlayer: 250, currency: "PKR" }, slotsA: [], slotsB: [],
      resultVerification: { status: "resolved", resolvedAt: 1 },
      venuePayoutStatus: "paid", venuePayoutAmount: 450, venuePayoutReference: "venue_payout:review",
      merchantSettlementAmount: 500, createdAt: 1, updatedAt: 1,
    });
    if (input.evidence !== "missing") {
      await ctx.db.insert("walletTransactions", {
        userId: ownerId, type: "deposit", amount: 450, status: "completed", reference: "venue_payout:review",
        metadata: input.evidence === "bad_commission"
          ? { grossAmount: 500, platformShareAmount: 80 }
          : { grossAmount: 500, platformShareAmount: 50 },
        createdAt: 1,
      });
    }
    if (input.pendingWithdrawal) {
      await ctx.db.insert("walletTransactions", {
        userId: ownerId, type: "withdrawal", amount: 450, status: "pending",
        reference: "zone_withdrawal:review", metadata: { source: "zone_admin_withdrawal_request" }, createdAt: 2,
      });
    }
    return { playerId, ownerId, adminId, roomId };
  });
  return { t, ids, admin: t.withIdentity({ subject: "review-payout-admin" }) };
}

test.each([
  ["missing", false, /original payout evidence is missing/i],
  ["bad_commission", false, /commission evidence is missing or inconsistent/i],
  ["valid", true, /insufficient wallet balance/i],
] as const)("payout recovery review is atomic for %s evidence", async (evidence, pendingWithdrawal, expectedReason) => {
  const f = await payoutRecoveryReviewFixture({ evidence, pendingWithdrawal });
  const before = await f.t.run(async (ctx) => ({
    room: await ctx.db.get(f.ids.roomId),
    player: await ctx.db.get(f.ids.playerId),
    owner: await ctx.db.get(f.ids.ownerId),
    ledger: await ctx.db.query("walletTransactions").collect(),
  }));

  await expect(f.admin.mutation(api.matchrooms.adminCancel, {
    matchroomId: f.ids.roomId,
    adminUid: String(f.ids.adminId),
    reason: "Synthetic recovery review",
  })).resolves.toMatchObject({ ok: false, reviewRequired: true });

  const after = await f.t.run(async (ctx) => ({
    room: await ctx.db.get(f.ids.roomId),
    player: await ctx.db.get(f.ids.playerId),
    owner: await ctx.db.get(f.ids.ownerId),
    ledger: await ctx.db.query("walletTransactions").collect(),
    audit: await ctx.db.query("superAdminAuditLogs")
      .withIndex("by_targetType_targetId", (q) => q.eq("targetType", "matchroom").eq("targetId", String(f.ids.roomId))).collect(),
  }));
  expect(after.room).toEqual(before.room);
  expect(after.player).toEqual(before.player);
  expect(after.owner).toEqual(before.owner);
  expect(after.ledger).toEqual(before.ledger);
  expect(after.audit).toHaveLength(1);
  expect(after.audit[0]).toMatchObject({
    action: "venue_payout_recovery_cancel", status: "failed",
    metadataSafe: { cancellationApplied: false, playerRefundApplied: false, venuePayoutChanged: false, commissionChanged: false, reviewRequired: true },
  });
  expect(after.audit[0]?.reason).toMatch(expectedReason);
});

test("payout recovery failure is role gated and cannot create a review record", async () => {
  const f = await payoutRecoveryReviewFixture({ evidence: "valid" });
  const player = f.t.withIdentity({ subject: "review-payout-player" });
  await expect(player.mutation(api.matchrooms.adminCancel, {
    matchroomId: f.ids.roomId,
    adminUid: String(f.ids.playerId),
    reason: "Unauthorized attempt",
  })).rejects.toThrow(/super admin/i);
  const audit = await f.t.run((ctx) => ctx.db.query("superAdminAuditLogs")
    .withIndex("by_targetType_targetId", (q) => q.eq("targetType", "matchroom").eq("targetId", String(f.ids.roomId))).collect());
  expect(audit).toHaveLength(0);
});
