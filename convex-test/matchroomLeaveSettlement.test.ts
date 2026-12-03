import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture(captured = false) {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const now = Date.now();
  const ids = await t.run(async (ctx) => {
    const insertPlayer = async (authId: string) => ctx.db.insert("users", {
      authId,
      email: `${authId}@example.test`,
      fullName: authId,
      username: authId,
      usernameLower: authId,
      accountType: "player",
      isOnline: false,
      kycVerificationStatus: "verified",
      walletBalance: 100,
      walletHeldBalance: 0,
      skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: now } },
      createdAt: now,
      updatedAt: now,
    });
    const hostId = await insertPlayer("leave_host");
    const leaverId = await insertPlayer("leave_player");
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(hostId),
      hostName: "leave_host",
      captainUidA: String(hostId),
      game: "cs2",
      title: "Synthetic Leave Settlement",
      status: "open",
      maxPlayers: 2,
      currentPlayers: 2,
      players: [
        { uid: String(hostId), username: "leave_host", joinedAt: now },
        { uid: String(leaverId), username: "leave_player", joinedAt: now },
      ],
      playerUids: [String(hostId), String(leaverId)],
      location: "Online",
      locationMode: "broadcast",
      scheduledStartAt: now + 7 * 24 * 60 * 60 * 1000,
      pricing: { perPlayer: 30, currency: "PKR" },
      slotsA: [{ slotId: "A1", uid: String(leaverId), status: "confirmed", role: "player" }],
      slotsB: [],
      bookingSource: "player",
      createdAt: now,
      updatedAt: now,
    });
    const zoneId = await ctx.db.insert("zones", {
      ownerUid: hostId,
      name: "Synthetic Leave Venue",
      status: "active",
      games: ["cs2"],
      branches: [{ id: "leave-branch", name: "Synthetic Branch" }],
      pricing: { pc: { standard: { price: 30 } } },
      createdAt: now,
      updatedAt: now,
    });
    const resourceId = await ctx.db.insert("zoneResources", {
      zoneId,
      branchId: "leave-branch",
      kind: "pc",
      name: "Synthetic PC",
      assetType: "pc",
      tier: "standard",
      lifecycleStatus: "booked",
      matchroomId: roomId,
      bookedAt: now,
      bookedByUid: String(hostId),
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(roomId, { zoneId: String(zoneId), resourceIds: [resourceId], locationMode: "zone" });
    const intentId = await ctx.db.insert("bookingIntents", {
      matchroomId: roomId,
      createdByUid: leaverId,
      createdByUsername: "leave_player",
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
    return { hostId, leaverId, roomId, intentId, resourceId };
  });
  const holdReference = `synthetic-leave-hold:${String(ids.intentId)}`;
  await t.mutation(internal.wallet.holdFunds, {
    userId: ids.leaverId,
    amount: 30,
    reference: holdReference,
    metadata: { source: "booking_intent_payment_hold", matchroomId: String(ids.roomId), intentId: String(ids.intentId) },
  });
  await t.run((ctx) => ctx.db.patch(ids.intentId, { heldStatus: "held", heldReference: holdReference, heldAmount: 30 }));
  if (captured) await t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: ids.intentId });

  const actor = t.withIdentity({ subject: "leave_player" });
  const leave = () => actor.mutation(api.matchrooms.leave, { matchroomId: ids.roomId, uid: String(ids.leaverId) });
  const state = () => t.run(async (ctx) => ({
    host: await ctx.db.get(ids.hostId),
    leaver: await ctx.db.get(ids.leaverId),
    room: await ctx.db.get(ids.roomId),
    intent: await ctx.db.get(ids.intentId),
    resource: await ctx.db.get(ids.resourceId),
    ledger: await ctx.db.query("walletTransactions").collect(),
    notifications: await ctx.db.query("notifications").collect(),
  }));
  return { t, ids, leave, state };
}

describe("matchroom leave financial lifecycle", () => {
  test("releases a held seat payment once, even when leave is retried concurrently", async () => {
    const f = await fixture();

    await Promise.all([f.leave(), f.leave()]);

    const state = await f.state();
    expect(state.leaver).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(state.room).toMatchObject({ currentPlayers: 1, playerUids: [String(f.ids.hostId)] });
    expect(state.room?.players.map((player) => player.uid)).toEqual([String(f.ids.hostId)]);
    expect(state.room?.slotsA).toEqual([{ slotId: "A1", status: "open", role: "player" }]);
    expect(state.intent).toMatchObject({ heldStatus: "released", status: "confirmed" });
    expect(state.resource).toMatchObject({ lifecycleStatus: "booked", matchroomId: f.ids.roomId });
    expect(state.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
    expect(state.notifications.filter((row) => row.type === "wallet.booking_credit")).toHaveLength(1);
  });

  test("does not refund a captured seat payment on voluntary leave", async () => {
    const f = await fixture(true);
    const before = await f.state();

    await f.leave();

    const after = await f.state();
    expect(after.leaver?.walletBalance).toBe(before.leaver?.walletBalance);
    expect(after.leaver?.walletHeldBalance).toBe(0);
    expect(after.intent).toMatchObject({ heldStatus: "captured", status: "confirmed" });
    expect(after.ledger.filter((row) => row.type === "refund")).toHaveLength(0);
    expect(after.room).toMatchObject({ currentPlayers: 1, playerUids: [String(f.ids.hostId)] });
  });
});
