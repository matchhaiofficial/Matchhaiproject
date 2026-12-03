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
