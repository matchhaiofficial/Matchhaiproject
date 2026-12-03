import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "../convex/_generated/api";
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
