import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture(captured = false, withSuccessor = false, withHeldFunds = true) {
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
    const successorId = withSuccessor ? await insertPlayer("leave_successor") : null;
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(hostId),
      hostName: "leave_host",
      captainUidA: String(hostId),
      game: "cs2",
      title: "Synthetic Leave Settlement",
      status: "open",
      maxPlayers: withSuccessor ? 3 : 2,
      currentPlayers: withSuccessor ? 3 : 2,
      players: [
        { uid: String(hostId), username: "leave_host", joinedAt: now },
        { uid: String(leaverId), username: "leave_player", joinedAt: now },
        ...(successorId ? [{ uid: String(successorId), username: "leave_successor", joinedAt: now }] : []),
      ],
      playerUids: [String(hostId), String(leaverId), ...(successorId ? [String(successorId)] : [])],
      location: "Online",
      locationMode: "broadcast",
      scheduledStartAt: now + 7 * 24 * 60 * 60 * 1000,
      pricing: { perPlayer: 30, currency: "PKR" },
      slotsA: [
        { slotId: "A1", uid: String(leaverId), status: "confirmed", role: "player" },
        ...(successorId ? [{ slotId: "A2", uid: String(successorId), status: "confirmed" as const, role: "player" }] : []),
      ],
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
    return { hostId, leaverId, successorId, roomId, intentId, resourceId };
  });
  if (withHeldFunds) {
    const holdReference = `synthetic-leave-hold:${String(ids.intentId)}`;
    await t.mutation(internal.wallet.holdFunds, {
      userId: ids.leaverId,
      amount: 30,
      reference: holdReference,
      metadata: { source: "booking_intent_payment_hold", matchroomId: String(ids.roomId), intentId: String(ids.intentId) },
    });
    await t.run((ctx) => ctx.db.patch(ids.intentId, { heldStatus: "held", heldReference: holdReference, heldAmount: 30 }));
  }
  if (captured) await t.mutation(internal.matchrooms.captureBookingIntentHold, { intentId: ids.intentId });

  const actor = t.withIdentity({ subject: "leave_player" });
  const leave = (quote = true) => actor.mutation(api.matchrooms.leave, {
    matchroomId: ids.roomId,
    uid: String(ids.leaverId),
    ...(quote ? { expectedCancellationContribution: 30, expectedCancellationCharge: 3 } : {}),
  });
  const state = () => t.run(async (ctx) => ({
    host: await ctx.db.get(ids.hostId),
    leaver: await ctx.db.get(ids.leaverId),
    room: await ctx.db.get(ids.roomId),
    intent: await ctx.db.get(ids.intentId),
    resource: await ctx.db.get(ids.resourceId),
    ledger: await ctx.db.query("walletTransactions").collect(),
    revenue: await ctx.db.query("matchhaiRevenueEvents").collect(),
    notifications: await ctx.db.query("notifications").collect(),
  }));
  return { t, ids, leave, state };
}

describe("matchroom leave financial lifecycle", () => {
  test("charges 10% on a held seat payment and returns the balance once on concurrent leave", async () => {
    const f = await fixture();
    const viewer = f.t.withIdentity({ subject: "leave_player" });
    const roomBeforeLeave = await viewer.query(api.matchrooms.getById, { matchroomId: String(f.ids.roomId) });
    expect(roomBeforeLeave?.leaveSettlementQuote).toMatchObject({
      contribution: 30,
      cancellationCharge: 3,
      returnedAmount: 27,
      currency: "PKR",
    });

    await Promise.all([f.leave(), f.leave()]);

    const state = await f.state();
    expect(state.leaver).toMatchObject({ walletBalance: 97, walletHeldBalance: 0 });
    expect(state.room).toMatchObject({ currentPlayers: 1, playerUids: [String(f.ids.hostId)] });
    expect(state.room?.players.map((player) => player.uid)).toEqual([String(f.ids.hostId)]);
    expect(state.room?.slotsA).toEqual([{ slotId: "A1", status: "open", role: "player" }]);
    expect(state.intent).toMatchObject({ heldStatus: "released", status: "cancelled" });
    expect(state.resource).toMatchObject({ lifecycleStatus: "booked", matchroomId: f.ids.roomId });
    const release = state.ledger.find((row) => row.type === "hold_release");
    const charge = state.ledger.find((row) => row.type === "hold_capture");
    expect(release).toMatchObject({ amount: 27, metadata: { source: "booking_cancellation_charge", flow: "booking_cancellation_return" } });
    expect(charge).toMatchObject({ amount: 3, metadata: {
      source: "booking_cancellation_charge",
      flow: "booking_cancellation_charge",
      revenueClassification: "matchhai_cancellation_revenue",
      venueAllocation: 0,
    } });
    expect(state.ledger.filter((row) => row.type === "hold_release")).toHaveLength(1);
    expect(state.ledger.filter((row) => row.type === "hold_capture")).toHaveLength(1);
    expect(state.revenue).toMatchObject([expect.objectContaining({ eventType: "cancellation_fee_recognized", amountMinor: 300, currency: "PKR" })]);
    expect(state.notifications.filter((row) => row.type === "wallet.booking_credit")).toHaveLength(1);
    const history = await f.t.withIdentity({ subject: "leave_player" }).query(api.wallet.listHistory, {
      userId: f.ids.leaverId,
    });
    expect(history).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "Matchhai cancellation charge", amount: 3, subtitle: expect.stringContaining("venue receives PKR 0") }),
      expect.objectContaining({ title: "Booking contribution returned", amount: 27, subtitle: expect.stringContaining("90%") }),
    ]));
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

  test("leaves an unfunded participant without applying a cancellation charge", async () => {
    const f = await fixture(false, false, false);
    await f.leave();
    const after = await f.state();
    expect(after.leaver).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(after.intent?.heldStatus).toBe("none");
    expect(after.ledger).toHaveLength(0);
  });

  test("rejects a stale cancellation quote without changing the roster or wallet", async () => {
    const f = await fixture();
    const before = await f.state();
    await expect(f.leave(false)).rejects.toThrow(/contribution changed/i);
    expect(await f.state()).toEqual(before);
  });

  test("assigns the earliest eligible participant when the host captain leaves without transferring payment ownership", async () => {
    const f = await fixture(false, true);
    const actor = f.t.withIdentity({ subject: "leave_host" });
    await actor.mutation(api.matchrooms.leave, { matchroomId: f.ids.roomId, uid: String(f.ids.hostId) });
    const after = await f.t.run(async (ctx) => ({
      room: await ctx.db.get(f.ids.roomId),
      notifications: await ctx.db.query("notifications").withIndex("by_matchroomId", (q) => q.eq("matchroomId", f.ids.roomId)).collect(),
    }));
    expect(after.room).toMatchObject({
      hostUid: String(f.ids.hostId),
      captainUidA: String(f.ids.leaverId),
      playerUids: [String(f.ids.leaverId), String(f.ids.successorId)],
    });
    expect(after.notifications.some((row) => row.toUid === f.ids.leaverId && row.type === "match.captain_transferred")).toBe(true);
  });

  test("former host keeps ownership attribution but loses operational captain permissions after leaving", async () => {
    const f = await fixture(false, true, false);
    const host = f.t.withIdentity({ subject: "leave_host" });
    await host.mutation(api.matchrooms.leave, { matchroomId: f.ids.roomId, uid: String(f.ids.hostId) });
    await expect(host.mutation(api.matchrooms.updateSlots, { matchroomId: f.ids.roomId, slotsA: [] })).rejects.toThrow(/not authorized|permission/i);
    await expect(host.mutation(api.matchrooms.startMatch, { matchroomId: f.ids.roomId, hostUid: String(f.ids.hostId) })).rejects.toThrow(/not authorized|permission/i);
    await expect(host.mutation(api.matchrooms.updateStatus, { matchroomId: f.ids.roomId, status: "in-progress" })).rejects.toThrow(/not authorized|permission/i);
    await expect(host.mutation(api.matchrooms.inviteToMatchroom, { matchroomId: f.ids.roomId, fromUid: String(f.ids.hostId), fromUsername: "leave_host", toUid: f.ids.successorId!, team: "A", slotId: "A3" })).rejects.toThrow(/captain|invite/i);
    await expect(host.mutation(api.matchrooms.kickFromMatchroom, { matchroomId: f.ids.roomId, callerUid: String(f.ids.hostId), playerUid: String(f.ids.successorId) })).rejects.toThrow(/permission/i);
    await expect(host.mutation(api.matchrooms.transferMatchroomCaptain, { matchroomId: f.ids.roomId, callerUid: String(f.ids.hostId), team: "A", newCaptainUid: String(f.ids.successorId) })).rejects.toThrow(/current captain or the host/i);
    await expect(host.query(api.matchrooms.getSettlementSummary, { matchroomId: f.ids.roomId })).resolves.toMatchObject({ matchroomId: String(f.ids.roomId) });
  });

  test("blocks only the original host who is also captain and the last player on their side", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => ctx.db.patch(f.ids.roomId, {
      slotsA: [{ slotId: "A1", uid: String(f.ids.hostId), status: "confirmed", role: "player" }],
      slotsB: [{ slotId: "B1", uid: String(f.ids.leaverId), status: "confirmed", role: "player" }],
    }));
    const before = await f.state();
    const host = f.t.withIdentity({ subject: "leave_host" });
    await expect(host.mutation(api.matchrooms.leave, { matchroomId: f.ids.roomId, uid: String(f.ids.hostId) }))
      .rejects.toThrow(/host and last player on your team/i);
    const after = await f.state();
    expect(after.room).toEqual(before.room);
    expect(after.host).toEqual(before.host);
    expect(after.ledger).toEqual(before.ledger);
    expect(after.resource).toEqual(before.resource);
  });

  test("allows the original host to leave when a different player is current captain, even if host is last on Team A", async () => {
    const f = await fixture(false, false, false);
    await f.t.run(async (ctx) => ctx.db.patch(f.ids.roomId, {
      captainUidA: String(f.ids.leaverId),
      slotsA: [{ slotId: "A1", uid: String(f.ids.hostId), status: "confirmed", role: "player" }],
      slotsB: [{ slotId: "B1", uid: String(f.ids.leaverId), status: "confirmed", role: "player" }],
    }));
    const host = f.t.withIdentity({ subject: "leave_host" });
    await host.mutation(api.matchrooms.leave, { matchroomId: f.ids.roomId, uid: String(f.ids.hostId) });
    const after = await f.state();
    expect(after.room?.playerUids).toEqual([String(f.ids.leaverId)]);
    expect(after.ledger).toHaveLength(0);
  });

  test("leaves the room active and clears captain assignment when no same-side successor exists", async () => {
    const f = await fixture(false, false, false);
    await f.t.run(async (ctx) => ctx.db.patch(f.ids.roomId, {
      captainUidA: String(f.ids.leaverId),
      slotsA: [{ slotId: "A1", uid: String(f.ids.leaverId), status: "confirmed", role: "player" }],
      slotsB: [{ slotId: "B1", uid: String(f.ids.hostId), status: "confirmed", role: "player" }],
    }));
    const captain = f.t.withIdentity({ subject: "leave_player" });
    await captain.mutation(api.matchrooms.leave, { matchroomId: f.ids.roomId, uid: String(f.ids.leaverId) });
    const after = await f.state();
    expect(after.room).toMatchObject({ status: "open", playerUids: [String(f.ids.hostId)], currentPlayers: 1 });
    expect(after.room?.captainUidA).toBeUndefined();
    expect(after.resource).toMatchObject({ lifecycleStatus: "booked", matchroomId: f.ids.roomId });
  });

  test("does not make the first Team B player captain when the side is captainless", async () => {
    const f = await fixture(false, false, false);
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.ids.roomId, {
        status: "completed", completedAt: Date.now(), startedWithFullRoster: true,
        startedPlayerCount: 2, slotsA: [],
        slotsB: [{ slotId: "B1", uid: String(f.ids.leaverId), status: "confirmed", role: "player" }],
      });
    });
    const teamBPlayer = f.t.withIdentity({ subject: "leave_player" });
    await expect(teamBPlayer.mutation(api.matchrooms.submitCaptainReport, {
      matchroomId: f.ids.roomId, captainUid: String(f.ids.leaverId), winner: "team1",
    })).rejects.toThrow(/assigned team captain/i);
    const afterUnauthorized = await f.t.run((ctx) => ctx.db.get(f.ids.roomId));
    expect(afterUnauthorized?.resultVerification).toBeUndefined();

    const host = f.t.withIdentity({ subject: "leave_host" });
    await host.mutation(api.matchrooms.submitCaptainReport, {
      matchroomId: f.ids.roomId, captainUid: String(f.ids.hostId), winner: "team1",
    });
    const afterReview = await f.t.run((ctx) => ctx.db.get(f.ids.roomId));
    expect(afterReview?.resultVerification).toMatchObject({ status: "admin_review" });
    expect(afterReview?.resultVerification?.team2Captain).toBeUndefined();
  });
});
