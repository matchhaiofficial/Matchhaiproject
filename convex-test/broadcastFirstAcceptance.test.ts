import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

test("the first eligible broadcast venue acceptance confirms the room and closes competing requests", async () => {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const now = Date.now();
  const ids = await t.run(async (ctx) => {
    const hostId = await ctx.db.insert("users", {
      authId: "broadcast_first_host", email: "broadcast_first_host@example.test",
      fullName: "Broadcast Host", username: "broadcast_first_host", usernameLower: "broadcast_first_host",
      accountType: "player", isOnline: false, kycVerificationStatus: "verified",
      walletBalance: 100, walletHeldBalance: 0, createdAt: now, updatedAt: now,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(hostId), hostName: "broadcast_first_host", game: "tekken8", title: "First Venue Wins",
      status: "open", maxPlayers: 2, currentPlayers: 1,
      players: [{ uid: String(hostId), username: "broadcast_first_host", joinedAt: now }],
      playerUids: [String(hostId)], location: "Selected areas", locationMode: "broadcast",
      broadcastAreas: ["Synthetic Area"], broadcastRequestStatus: "waiting_for_zones",
      broadcastRequestStartedAt: now, broadcastRequestExpiresAt: now + 12 * 60 * 60 * 1000,
      scheduledStartAt: now + 5 * 24 * 60 * 60 * 1000, durationMinutes: 60,
      pricing: { perPlayer: 50, currency: "PKR" }, slotsA: [], slotsB: [],
      createdAt: now, updatedAt: now,
    });
    const makeVenueRequest = async (ownerAuthId: string, label: string) => {
      const ownerId = await ctx.db.insert("users", {
        authId: ownerAuthId, email: `${ownerAuthId}@example.test`, fullName: label,
        username: ownerAuthId, usernameLower: ownerAuthId, accountType: "zone", isOnline: false,
        kycVerificationStatus: "verified", walletBalance: 0, createdAt: now, updatedAt: now,
      });
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: ownerId, name: label, status: "active", games: ["tekken8"],
        branches: [{ id: "branch-1", name: `${label} Branch` }], createdAt: now, updatedAt: now,
      });
      const resourceId = await ctx.db.insert("zoneResources", {
        zoneId, branchId: "branch-1", kind: "console", name: `${label} PS5`, assetType: "console",
        tier: "ps5", lifecycleStatus: "available", isActive: true, createdAt: now, updatedAt: now,
      });
      const requestId = await ctx.db.insert("bookingRequests", {
        userId: hostId, gameKey: "tekken8", zoneId, userName: "broadcast_first_host",
        title: "First Venue Wins", status: "open", requestKind: "broadcast_fanout",
        workflowVersion: "canonical_v2", fanoutGroupKey: `broadcast:${String(roomId)}`,
        responseExpiresAt: now + 12 * 60 * 60 * 1000, targetAreaLabel: "Synthetic Area",
        scheduledStartAt: now + 5 * 24 * 60 * 60 * 1000, locationMode: "broadcast",
        preferredAreas: ["Synthetic Area"], budgetPerPlayer: 50, currency: "PKR", playerCount: 2,
        requestedResourceAssetType: "console", requestedResourceTier: "ps5", matchroomId: roomId,
        lifecycleStatus: "broadcast_waiting_zone", createdAt: now, updatedAt: now,
      });
      return { ownerId, zoneId, resourceId, requestId };
    };
    const first = await makeVenueRequest("broadcast_first_owner", "First Eligible Venue");
    const second = await makeVenueRequest("broadcast_second_owner", "Competing Venue");
    return { hostId, roomId, first, second };
  });

  const firstOwner = t.withIdentity({ subject: "broadcast_first_owner" });
  await firstOwner.mutation(api.zoneAdminBooking.acceptBookingRequest, {
    requestId: ids.first.requestId,
    adminUid: String(ids.first.ownerId),
    zoneId: String(ids.first.zoneId),
    branchId: "branch-1",
    resourceIds: [ids.first.resourceId],
    matchroomData: {
      hostUid: String(ids.hostId), hostName: "broadcast_first_host", game: "tekken8",
      title: "First Venue Wins", maxPlayers: 2,
      players: [{ uid: String(ids.hostId), username: "broadcast_first_host", joinedAt: now }],
      playerUids: [String(ids.hostId)], location: "Selected areas", locationMode: "broadcast",
      scheduledStartAt: now + 5 * 24 * 60 * 60 * 1000,
      pricing: { perPlayer: 50, currency: "PKR" }, slotsA: [], slotsB: [],
    },
  });

  const result = await t.run(async (ctx) => ({
    room: await ctx.db.get(ids.roomId),
    winningRequest: await ctx.db.get(ids.first.requestId),
    competingRequest: await ctx.db.get(ids.second.requestId),
    resource: await ctx.db.get(ids.first.resourceId),
    offers: await ctx.db.query("zoneOffers").withIndex("by_requestId", (q) => q.eq("requestId", ids.first.requestId)).collect(),
  }));
  expect(result.room).toMatchObject({
    broadcastRequestStatus: "zone_confirmed",
    confirmedZoneId: String(ids.first.zoneId),
    zoneAdminApproved: true,
  });
  expect(result.winningRequest).toMatchObject({ status: "accepted", lifecycleStatus: "zone_confirmed" });
  expect(result.competingRequest).toMatchObject({ status: "cancelled", lifecycleStatus: "closed_elsewhere" });
  expect(result.resource).toMatchObject({ lifecycleStatus: "booked", matchroomId: ids.roomId });
  expect(result.offers).toHaveLength(1);
  expect(result.offers[0]).toMatchObject({ status: "accepted", offerType: "standard_accept" });
});
