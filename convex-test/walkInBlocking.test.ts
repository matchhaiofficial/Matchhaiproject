import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

function player(authId: string, username: string) {
  return {
    authId,
    email: `${username}@example.test`,
    fullName: username,
    username,
    usernameLower: username.toLowerCase(),
    accountType: "player" as const,
    role: "player",
    isOnline: false,
    isVerified: true,
    kycVerificationStatus: "verified" as const,
    walletBalance: 1000,
    playsCs2: true,
    skillScores: { cs2: { rating: 50, tier: "Casual", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
    accountStatus: "active" as const,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("PRIV-001 walk-in admission", () => {
  test.each([
    ["guest_pay", "existing_player_blocks_joiner", 500],
    ["guest_pay", "joiner_blocks_existing_player", 500],
    ["venue_pay", "existing_player_blocks_joiner", 500],
    ["venue_pay", "joiner_blocks_existing_player", 500],
    ["guest_pay", "existing_player_blocks_joiner", 0],
    ["guest_pay", "joiner_blocks_existing_player", 0],
  ] as const)("rejects incompatible walk-in admission before side effects (%s, %s, %s PKR)", async (paymentMode, direction, amount) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const existing = await ctx.db.insert("users", player("walkin-existing", "walkin_existing"));
      const joiner = await ctx.db.insert("users", player("walkin-joiner", "walkin_joiner"));
      const host = await ctx.db.insert("users", player("walkin-host", "walkin_host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host),
        hostName: "walkin_host",
        game: "cs2",
        title: "Synthetic Walk-in",
        status: "open",
        bookingSource: "walkin",
        walkIn: { paymentMode },
        maxPlayers: 4,
        currentPlayers: 2,
        players: [
          { uid: String(host), username: "walkin_host", joinedAt: 1, role: "Player", skillTier: "Casual" },
          { uid: String(existing), username: "walkin_existing", joinedAt: 2, role: "Player", skillTier: "Casual" },
        ],
        playerUids: [String(host), String(existing)],
        pricing: { perPlayer: amount, currency: "PKR" },
        slotsA: [
          { slotId: "A1", uid: String(host), status: "confirmed" },
          { slotId: "A2", status: "open" },
        ],
        slotsB: [
          { slotId: "B1", uid: String(existing), status: "confirmed" },
          { slotId: "B2", status: "open" },
        ],
        scheduledStartAt: Date.now() + 60 * 60 * 1000,
        durationMinutes: 60,
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", {
        userId: direction === "existing_player_blocks_joiner" ? existing : joiner,
        blockedUserId: direction === "existing_player_blocks_joiner" ? joiner : existing,
        source: "user_action",
        createdAt: 3,
      });
      return { existing, joiner, roomId };
    });

    const before = await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      intents: await ctx.db.query("bookingIntents").withIndex("by_matchroomId", (q) => q.eq("matchroomId", fixture.roomId)).take(10),
      transactions: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", fixture.joiner)).take(10),
      notifications: await ctx.db.query("notifications").withIndex("by_matchroomId", (q) => q.eq("matchroomId", fixture.roomId)).take(10),
      resources: await ctx.db.query("zoneResources").take(10),
      user: await ctx.db.get(fixture.joiner),
    }));

    await expect(t.withIdentity({ subject: "walkin-joiner" }).mutation(api.matchrooms.requestToJoinMatchroom, {
      matchroomId: fixture.roomId,
      fromUid: fixture.joiner,
      fromUsername: "walkin_joiner",
      role: "Player",
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    expect(await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      intents: await ctx.db.query("bookingIntents").withIndex("by_matchroomId", (q) => q.eq("matchroomId", fixture.roomId)).take(10),
      transactions: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", fixture.joiner)).take(10),
      notifications: await ctx.db.query("notifications").withIndex("by_matchroomId", (q) => q.eq("matchroomId", fixture.roomId)).take(10),
      resources: await ctx.db.query("zoneResources").take(10),
      user: await ctx.db.get(fixture.joiner),
    }))).toEqual(before);
  });

  test("block added after a guest-pay walk-in request settles provider funds to wallet credit without seating the player", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const existing = await ctx.db.insert("users", player("walkin-funded-existing", "walkin_funded_existing"));
      const joiner = await ctx.db.insert("users", player("walkin-funded-joiner", "walkin_funded_joiner"));
      const host = await ctx.db.insert("users", player("walkin-funded-host", "walkin_funded_host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(host), hostName: "walkin_funded_host", game: "cs2", title: "Synthetic Funded Walk-in",
        status: "open", bookingSource: "walkin", walkIn: { paymentMode: "guest_pay" }, maxPlayers: 4, currentPlayers: 2,
        players: [
          { uid: String(host), username: "walkin_funded_host", joinedAt: 1, role: "Player", skillTier: "Casual" },
          { uid: String(existing), username: "walkin_funded_existing", joinedAt: 2, role: "Player", skillTier: "Casual" },
        ],
        playerUids: [String(host), String(existing)], pricing: { perPlayer: 500, currency: "PKR" },
        slotsA: [
          { slotId: "A1", uid: String(host), status: "confirmed" },
          { slotId: "A2", status: "open" },
        ],
        slotsB: [
          { slotId: "B1", uid: String(existing), status: "confirmed" },
          { slotId: "B2", status: "open" },
        ],
        scheduledStartAt: Date.now() + 60 * 60 * 1000, durationMinutes: 60, createdAt: 1, updatedAt: 1,
      });
      return { existing, joiner, roomId };
    });

    const request: any = await t.withIdentity({ subject: "walkin-funded-joiner" }).mutation(api.matchrooms.requestToJoinMatchroom, {
      matchroomId: fixture.roomId, fromUid: fixture.joiner, fromUsername: "walkin_funded_joiner", role: "Player",
    });
    expect(request).toMatchObject({ ok: true, paymentRequired: true, joined: false });

    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "booking_intent", bookingIntentId: request.intentId, status: "pending",
      userId: fixture.joiner, amount: 500, currency: "PKR", orderRefNum: "synthetic-walkin-order",
      checkoutToken: "synthetic-walkin-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1,
    }));
    await t.run((ctx) => ctx.db.insert("userBlocks", {
      userId: fixture.existing, blockedUserId: fixture.joiner, source: "user_action", createdAt: 3,
    }));

    const result = await t.mutation(internal.easypaisa.applyProviderUpdate, {
      orderRefNum: "synthetic-walkin-order", source: "inquiry", snapshot: {
        transactionStatus: "SUCCESS", responseCode: "0000", paymentMode: "MA",
        rawPayload: syntheticLegacyInquiryEvidence("synthetic-walkin-order", 500, "synthetic-walkin-receipt"),
      },
    });

    expect(result).toMatchObject({ ok: true, shouldRetry: false, status: "paid" });
    const snapshot = await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      intent: await ctx.db.get(request.intentId),
      payment: await ctx.db.get(paymentId),
      user: await ctx.db.get(fixture.joiner),
      ledger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", fixture.joiner)).take(10),
    }));
    expect(snapshot.room?.playerUids).not.toContain(String(fixture.joiner));
    expect(snapshot.intent).toMatchObject({ status: "approved_pending_payment", paymentStatus: "unpaid" });
    expect(snapshot.payment).toMatchObject({ status: "paid", providerPayload: { bookingFundsMode: "wallet_hold" } });
    expect(snapshot.payment?.lastError).toMatch(/blocked user/i);
    expect(snapshot.user?.walletBalance).toBe(1500);
    expect(snapshot.user?.walletHeldBalance || 0).toBe(0);
    expect(snapshot.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(snapshot.ledger.filter((row) => row.type === "hold")).toHaveLength(0);
  });
});
