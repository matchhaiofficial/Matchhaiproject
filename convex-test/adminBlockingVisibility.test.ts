import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

function profile(authId: string, username: string, accountType: "player" | "zone" | "super_admin", role: string) {
  return {
    authId,
    email: `${username}@example.test`,
    fullName: username,
    username,
    usernameLower: username.toLowerCase(),
    accountType,
    role,
    isOnline: false,
    isVerified: true,
    kycVerificationStatus: "verified" as const,
    walletBalance: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("PRIV-001 authorized administrative visibility", () => {
  test("zone owner and Super Admin retain matchroom access while cross-zone access is denied", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const host = await ctx.db.insert("users", profile("visibility-host", "blocked_host", "player", "player"));
      const blockedViewer = await ctx.db.insert("users", profile("visibility-blocked-viewer", "blocked_viewer", "player", "player"));
      const bookingPayer = await ctx.db.insert("users", profile("visibility-booking-payer", "booking_payer", "player", "player"));
      const zoneOwner = await ctx.db.insert("users", profile("visibility-zone-owner", "zone_admin", "zone", "zone_admin"));
      const otherZoneOwner = await ctx.db.insert("users", profile("visibility-other-zone", "other_zone_admin", "zone", "zone_admin"));
      await ctx.db.insert("users", profile("visibility-super-admin", "super_admin", "super_admin", "super_admin"));
      await ctx.db.insert("users", profile("visibility-unrelated-player", "unrelated_player", "player", "player"));
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: zoneOwner,
        name: "Authorized Synthetic Venue",
        status: "active",
        games: ["cs2"],
        branches: [
          { id: "branch-1", name: "Synthetic Branch" },
          { id: "branch-2", name: "Second Synthetic Branch" },
        ],
        createdAt: 1,
        updatedAt: 1,
      });
      const otherZoneId = await ctx.db.insert("zones", {
        ownerUid: otherZoneOwner,
        name: "Other Synthetic Venue",
        status: "active",
        games: ["cs2"],
        branches: [{ id: "other-branch", name: "Other Branch" }],
        createdAt: 1,
        updatedAt: 1,
      });
      const bookingRequestId = await ctx.db.insert("bookingRequests", {
        userId: blockedViewer,
        gameKey: "cs2",
        zoneId,
        userName: "blocked_viewer",
        title: "Operational visibility fixture",
        status: "open",
        playerCount: 2,
        createdAt: 1,
        updatedAt: 1,
      });
      const matchroomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host), hostName: "blocked_host", game: "cs2", title: "Authorized Walk-in Booking",
        status: "open", bookingSource: "walkin", zoneId: String(zoneId), branchId: "branch-1", captainUidA: String(host),
        maxPlayers: 4, currentPlayers: 2,
        pricing: { perPlayer: 500, currency: "PKR" },
        players: [
          { uid: String(host), username: "blocked_host", joinedAt: 1, role: "Player" },
          { uid: String(bookingPayer), username: "booking_payer", joinedAt: 2, role: "Player" },
        ],
        playerUids: [String(host), String(bookingPayer)],
        slotsA: [{ slotId: "A1", uid: String(host), status: "confirmed" }, { slotId: "A2", status: "open" }],
        slotsB: [{ slotId: "B1", status: "open" }, { slotId: "B2", status: "open" }],
        createdAt: 1,
        updatedAt: 1,
      });
      const olderZoneRoomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host), hostName: "blocked_host", game: "cs2", title: "Older Authorized Zone Room",
        status: "open", bookingSource: "zone_accepted", zoneAdminApproved: true,
        zoneId: String(zoneId), branchId: "branch-1", maxPlayers: 4, currentPlayers: 1,
        pricing: { perPlayer: 500, currency: "PKR" },
        players: [{ uid: String(host), username: "blocked_host", joinedAt: 2, role: "Player" }],
        playerUids: [String(host)], slotsA: [], slotsB: [], createdAt: 2, updatedAt: 2,
      });
      const secondBranchRoomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host), hostName: "blocked_host", game: "cs2", title: "Second Branch Authorized Room",
        status: "open", bookingSource: "zone_accepted", zoneAdminApproved: true,
        zoneId: String(zoneId), branchId: "branch-2", maxPlayers: 4, currentPlayers: 1,
        pricing: { perPlayer: 500, currency: "PKR" },
        players: [{ uid: String(host), username: "blocked_host", joinedAt: 2.5, role: "Player" }],
        playerUids: [String(host)], slotsA: [], slotsB: [], createdAt: 2.5, updatedAt: 2.5,
      });
      const newestZoneRoomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host), hostName: "blocked_host", game: "cs2", title: "Newest Authorized Zone Room",
        status: "open", bookingSource: "zone_accepted", zoneAdminApproved: true,
        zoneId: String(zoneId), branchId: "branch-1", maxPlayers: 4, currentPlayers: 1,
        pricing: { perPlayer: 500, currency: "PKR" },
        players: [{ uid: String(host), username: "blocked_host", joinedAt: 3, role: "Player" }],
        playerUids: [String(host)], slotsA: [], slotsB: [], createdAt: 3, updatedAt: 3,
      });
      const bookingIntentId = await ctx.db.insert("bookingIntents", {
        matchroomId,
        createdByUid: bookingPayer,
        createdByUsername: "booking_payer",
        side: "A",
        selectedSlots: [1],
        status: "confirmed",
        paymentStatus: "paid",
        heldStatus: "captured",
        heldAmount: 500,
        pricing: { totalCost: 500, perPlayerCost: 500, currency: "PKR" },
        game: "cs2",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", {
        userId: host,
        blockedUserId: blockedViewer,
        source: "user_action",
        createdAt: 2,
      });
      await ctx.db.insert("userBlocks", {
        userId: host,
        blockedUserId: bookingPayer,
        source: "user_action",
        createdAt: 3,
      });
      return { matchroomId, olderZoneRoomId, secondBranchRoomId, newestZoneRoomId, zoneId, otherZoneId, bookingRequestId, bookingIntentId, blockedViewer, bookingPayer };
    });

    await expect(t.withIdentity({ subject: "visibility-blocked-viewer" }).query(api.matchrooms.getById, {
      matchroomId: String(fixture.matchroomId),
    })).resolves.toBeNull();

    const zoneRoom = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.matchrooms.getById, {
      matchroomId: String(fixture.matchroomId),
    });
    expect(zoneRoom).toMatchObject({ _id: fixture.matchroomId, accessLevel: "full" });
    expect(zoneRoom?.branchId).toBe("branch-1");

    const bookingRequest = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.bookings.getRequestById, {
      requestId: fixture.bookingRequestId,
    });
    expect(bookingRequest).toMatchObject({
      requestId: String(fixture.bookingRequestId),
      userId: String(fixture.blockedViewer),
      title: "Operational visibility fixture",
    });
    const zoneRequests = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.bookings.listRequestsByZone, {
      zoneId: fixture.zoneId,
    });
    expect(zoneRequests.map((request: any) => request.requestId)).toContain(String(fixture.bookingRequestId));
    await expect(t.withIdentity({ subject: "visibility-other-zone" }).query(api.bookings.getRequestById, {
      requestId: fixture.bookingRequestId,
    })).rejects.toThrow(/not found/i);
    await expect(t.withIdentity({ subject: "visibility-zone-owner" }).query(api.bookings.listRequestsByZone, {
      zoneId: fixture.otherZoneId,
    })).rejects.toThrow(/not authorized/i);

    const bookingIntent = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.bookings.getIntentById, {
      intentId: fixture.bookingIntentId,
    });
    expect(bookingIntent).toMatchObject({
      intentId: String(fixture.bookingIntentId),
      heldStatus: "captured",
      heldAmount: 500,
    });
    const payerReceipt = await t.withIdentity({ subject: "visibility-booking-payer" }).query(api.bookings.getIntentById, {
      intentId: fixture.bookingIntentId,
    });
    expect(payerReceipt).toMatchObject({
      intentId: String(fixture.bookingIntentId),
      receiptVenueName: "Authorized Synthetic Venue",
      receiptBranchName: "Synthetic Branch",
      receiptVenueStatus: "awaiting_confirmation",
    });
    const hostReceipt = await t.withIdentity({ subject: "visibility-host" }).query(api.bookings.getIntentById, {
      intentId: fixture.bookingIntentId,
    });
    expect(hostReceipt?.intentId).toBe(String(fixture.bookingIntentId));
    await expect(t.withIdentity({ subject: "visibility-unrelated-player" }).query(api.bookings.getIntentById, {
      intentId: fixture.bookingIntentId,
    })).resolves.toBeNull();
    await expect(t.withIdentity({ subject: "visibility-super-admin" }).query(api.bookings.getIntentById, {
      intentId: fixture.bookingIntentId,
    })).resolves.toBeNull();
    const roomIntents = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    });
    expect(roomIntents.map((intent: any) => String(intent.intentId))).toContain(String(fixture.bookingIntentId));
    const participantIntents = await t.withIdentity({ subject: "visibility-booking-payer" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    });
    expect(participantIntents.map((intent: any) => String(intent.intentId))).toContain(String(fixture.bookingIntentId));
    const hostIntents = await t.withIdentity({ subject: "visibility-host" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    });
    expect(hostIntents.map((intent: any) => String(intent.intentId))).toContain(String(fixture.bookingIntentId));
    await expect(t.withIdentity({ subject: "visibility-other-zone" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    })).rejects.toThrow(/not authorized/i);
    await expect(t.withIdentity({ subject: "visibility-unrelated-player" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    })).rejects.toThrow(/not authorized/i);
    await expect(t.withIdentity({ subject: "visibility-super-admin" }).query(api.bookings.listIntentsForMatchroom, {
      matchroomId: fixture.matchroomId,
    })).rejects.toThrow(/not authorized/i);

    const listed = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.zoneAdminBooking.listMatchroomsForZone, {
      zoneId: String(fixture.zoneId),
    });
    expect(listed.map((row: any) => row._id)).toContain(fixture.matchroomId);
    const firstPage = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.zoneAdminBooking.listMatchroomsPageForZone, {
      zoneId: String(fixture.zoneId),
      limit: 1,
    });
    expect(firstPage).toMatchObject({
      total: 4,
      isDone: false,
      continueCursor: "1",
    });
    expect(firstPage.page[0]?._id).toBe(fixture.newestZoneRoomId);
    const secondPage = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.zoneAdminBooking.listMatchroomsPageForZone, {
      zoneId: String(fixture.zoneId),
      limit: 1,
      cursor: firstPage.continueCursor,
    });
    expect(secondPage.page[0]).toMatchObject({ _id: fixture.secondBranchRoomId, branchId: "branch-2" });
    const thirdPage = await t.withIdentity({ subject: "visibility-zone-owner" }).query(api.zoneAdminBooking.listMatchroomsPageForZone, {
      zoneId: String(fixture.zoneId),
      limit: 1,
      cursor: secondPage.continueCursor,
    });
    expect(thirdPage.page[0]?._id).toBe(fixture.olderZoneRoomId);
    await expect(t.withIdentity({ subject: "visibility-other-zone" }).query(api.zoneAdminBooking.listMatchroomsPageForZone, {
      zoneId: String(fixture.zoneId),
      limit: 1,
    })).rejects.toThrow(/not authorized/i);
    await expect(t.withIdentity({ subject: "visibility-other-zone" }).query(api.zoneAdminBooking.listMatchroomsForZone, {
      zoneId: String(fixture.zoneId),
    })).rejects.toThrow(/not authorized/i);

    const adminRoom = await t.withIdentity({ subject: "visibility-super-admin" }).query(api.matchrooms.getById, {
      matchroomId: String(fixture.matchroomId),
    });
    expect(adminRoom).toMatchObject({ _id: fixture.matchroomId, accessLevel: "full" });
  });

  test("zone report view hides reporter and moderation context while Super Admin can review it", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const zoneOwner = await ctx.db.insert("users", profile("report-zone-owner", "report_zone", "zone", "zone_admin"));
      const reporter = await ctx.db.insert("users", profile("reporter-private", "private_reporter", "player", "player"));
      const reported = await ctx.db.insert("users", profile("reported-private", "private_reported", "player", "player"));
      await ctx.db.insert("users", profile("report-super-admin", "report_super_admin", "super_admin", "super_admin"));
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: zoneOwner, name: "Report Venue", status: "active", games: ["cs2"], branches: [], createdAt: 1, updatedAt: 1,
      });
      const matchroomId = await ctx.db.insert("matchrooms", {
        hostUid: String(reported), hostName: "private_reported", game: "cs2", title: "Reported Room", status: "open",
        zoneId: String(zoneId), bookingSource: "walkin", maxPlayers: 4, currentPlayers: 1,
        pricing: { perPlayer: 500, currency: "PKR" },
        players: [{ uid: String(reported), username: "private_reported", joinedAt: 1, role: "Player" }],
        playerUids: [String(reported)], createdAt: 1, updatedAt: 1,
        slotsA: [], slotsB: [],
      });
      const reportId = await ctx.db.insert("reports", {
        reporterUid: reporter,
        reportedUserId: reported,
        zoneId,
        matchroomId,
        type: "user_report",
        status: "pending",
        reason: "harassment",
        description: "Synthetic report details.",
        moderationNotes: [{ id: "note-1", note: "Private admin review", action: "note", authorName: "Synthetic Moderator", createdAt: 2 }],
        reviewerNote: "Internal reviewer context",
        createdAt: 1,
        updatedAt: 1,
      });
      return { reportId };
    });

    const zoneView = await t.withIdentity({ subject: "report-zone-owner" }).query(api.reports.getForMyZoneById, { reportId: fixture.reportId });
    expect(zoneView?.description).toBe("Synthetic report details.");
    expect(zoneView).not.toHaveProperty("reporterUid");
    expect(zoneView).not.toHaveProperty("reportedUserId");
    expect(zoneView).not.toHaveProperty("moderationNotes");
    expect(zoneView).not.toHaveProperty("reviewerNote");

    const superAdminView = await t.withIdentity({ subject: "report-super-admin" }).query(api.reports.getById, { reportId: fixture.reportId });
    expect(superAdminView?.moderationNotes?.[0]?.note).toBe("Private admin review");
    expect(superAdminView?.reporterUid).toBeDefined();
  });
});
