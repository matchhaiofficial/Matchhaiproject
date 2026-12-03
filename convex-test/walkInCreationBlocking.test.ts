import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { getKarachiDateString } from "../convex/karachiDateTime";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

test.each(["first_blocks_second", "second_blocks_first"] as const)(
  "venue walk-in creation rejects reciprocal block pairs before writing state (%s)",
  async (direction) => {
    vi.stubEnv("MATCHHAI_ENV", "test");
    vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", {
        authId: "walkin-create-zone-owner",
        email: "walkin-create-zone-owner@example.test",
        fullName: "Synthetic Zone Owner",
        username: "walkin_create_zone_owner",
        usernameLower: "walkin_create_zone_owner",
        accountType: "zone",
        isOnline: false,
        kycVerificationStatus: "verified",
        walletBalance: 500,
        walletHeldBalance: 0,
        createdAt: 1,
        updatedAt: 1,
      });
      const firstId = await ctx.db.insert("users", {
        authId: "walkin-create-player-first",
        email: "walkin-create-first@example.test",
        fullName: "Synthetic First Player",
        username: "walkin_create_first",
        usernameLower: "walkin_create_first",
        accountType: "player",
        isOnline: false,
        walletBalance: 200,
        createdAt: 1,
        updatedAt: 1,
      });
      const secondId = await ctx.db.insert("users", {
        authId: "walkin-create-player-second",
        email: "walkin-create-second@example.test",
        fullName: "Synthetic Second Player",
        username: "walkin_create_second",
        usernameLower: "walkin_create_second",
        accountType: "player",
        isOnline: false,
        walletBalance: 300,
        createdAt: 1,
        updatedAt: 1,
      });
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: ownerId,
        name: "Synthetic Walk-in Blocking Venue",
        status: "active",
        games: ["tekken8"],
        branches: [{ id: "walkin-create-branch", name: "Synthetic Branch" }],
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("zoneResources", {
        zoneId,
        branchId: "walkin-create-branch",
        kind: "console",
        name: "Synthetic Console",
        assetType: "console",
        lifecycleStatus: "available",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", {
        userId: direction === "first_blocks_second" ? firstId : secondId,
        blockedUserId: direction === "first_blocks_second" ? secondId : firstId,
        source: "user_action",
        createdAt: 2,
      });
      return { ownerId, firstId, secondId, zoneId };
    });
    const scheduledDate = getKarachiDateString(Date.now() + 3 * 24 * 60 * 60 * 1000);
    if (!scheduledDate) throw new Error("Missing synthetic schedule date.");
    const args = {
      zoneId: String(ids.zoneId),
      zoneOwnerUid: String(ids.ownerId),
      branchId: "walkin-create-branch",
      branchName: "Synthetic Branch",
      adminUid: String(ids.ownerId),
      adminName: "Synthetic Zone Owner",
      gameKey: "tekken8",
      title: "Synthetic blocked walk-in",
      scheduledDate,
      scheduledTime: "12:00",
      durationMinutes: 60,
      seatCount: 2,
      bookedSeatCount: 2,
      paymentMode: "matchhai_pay" as const,
      pricePerPlayer: 100,
      currency: "PKR",
      slotsA: [{ slotId: "A1", status: "confirmed" as const, uid: String(ids.firstId) }],
      slotsB: [{ slotId: "B1", status: "confirmed" as const, uid: String(ids.secondId) }],
      players: [
        { uid: String(ids.firstId), username: "walkin_create_first", joinedAt: 1 },
        { uid: String(ids.secondId), username: "walkin_create_second", joinedAt: 1 },
      ],
      playerUids: [String(ids.firstId), String(ids.secondId)],
      currentPlayers: 2,
      paymentStatus: "paid" as const,
      paymentAmount: 200,
      paymentReservedSlots: 2,
      paymentMethod: "wallet",
      walkIn: { branchId: "walkin-create-branch" },
    };
    const actor = t.withIdentity({ subject: "walkin-create-zone-owner" });
    const state = () => t.run(async (ctx) => ({
      rooms: await ctx.db.query("matchrooms").collect(),
      resources: await ctx.db.query("zoneResources").collect(),
      audit: await ctx.db.query("zoneAuditEvents").collect(),
      owner: await ctx.db.get(ids.ownerId),
      first: await ctx.db.get(ids.firstId),
      second: await ctx.db.get(ids.secondId),
      transactions: await ctx.db.query("walletTransactions").collect(),
    }));
    const before = await state();

    await expect(actor.mutation(api.zoneAdminBooking.createWalkInMatchroom, args))
      .rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });
    expect(await state()).toEqual(before);
  },
);
