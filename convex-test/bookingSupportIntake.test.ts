import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.useRealTimers());

async function setup(kickoffOffset = 0) {
  vi.useFakeTimers();
  const now = Date.parse("2026-12-04T12:00:00.000Z");
  vi.setSystemTime(now);
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      authId: "booking-support-player", email: "booking-support-player@example.test", fullName: "Support Player",
      username: "booking_support_player", usernameLower: "booking_support_player", accountType: "player", isOnline: false,
      walletBalance: 0, walletHeldBalance: 0, createdAt: now, updatedAt: now,
    });
    await ctx.db.insert("users", {
      authId: "unrelated-player", email: "unrelated-player@example.test", fullName: "Unrelated Player",
      username: "unrelated_player", usernameLower: "unrelated_player", accountType: "player", isOnline: false,
      walletBalance: 0, walletHeldBalance: 0, createdAt: now, updatedAt: now,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Support Player", game: "cs2", title: "Confirmed venue booking",
      status: "open", maxPlayers: 1, currentPlayers: 1, players: [{ uid: String(userId), username: "Support Player", joinedAt: now }],
      playerUids: [String(userId)], locationMode: "zone", venueConfirmedAt: now - 1_000,
      scheduledStartAt: now + kickoffOffset, durationMinutes: 60, pricing: { perPlayer: 50, currency: "PKR" },
      slotsA: [{ slotId: "a1", uid: String(userId), status: "confirmed" }], slotsB: [],
      createdAt: now - 10_000, updatedAt: now - 1_000,
    });
    const intentId = await ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed",
      paymentStatus: "paid", heldStatus: "captured", heldReference: `hold:${String(roomId)}`, heldAmount: 50,
      pricing: { totalCost: 50, perPlayerCost: 50, currency: "PKR" }, createdAt: now - 2_000, updatedAt: now - 1_000,
    });
    await ctx.db.insert("walletTransactions", {
      userId, type: "hold_capture", amount: 50, status: "completed", reference: `capture:booking_intent:${String(intentId)}`,
      metadata: { originalHoldReference: `hold:${String(roomId)}` }, createdAt: now - 1_000,
    });
    return { userId, roomId, intentId };
  });
  return { t, ids, now };
}

describe("Booking Support intake window and ownership", () => {
  test("opens at scheduled kickoff and creates a private, server-attributed case", async () => {
    const f = await setup();
    const result = await f.t.withIdentity({ subject: "booking-support-player" }).mutation(api.support.createBookingSupportCase, {
      matchroomId: f.ids.roomId, category: "equipment_failure", details: "The court equipment did not work.",
    });
    const stored = await f.t.run(async (ctx) => ({ ticket: await ctx.db.get(result.ticketId), events: await ctx.db.query("bookingSupportEvents").collect() }));
    expect(result.reference).toMatch(/^MH-CASE-/);
    expect(stored.ticket).toMatchObject({ caseType: "booking_support", bookingCaseStatus: "submitted", userId: f.ids.userId, relatedMatchroomId: f.ids.roomId, relatedBookingId: f.ids.intentId, bookingCaseContribution: { intentId: f.ids.intentId, amount: 50, currency: "PKR", heldStatus: "captured" } });
    expect(stored.events[0]?.message).toContain("does not guarantee a refund");
    const retry = await f.t.withIdentity({ subject: "booking-support-player" }).mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Retry after response loss." });
    expect(retry).toMatchObject({ ticketId: result.ticketId, reference: result.reference, alreadyExists: true });
  });

  test("accepts through end plus 48 hours and rejects immediately afterward", async () => {
    const f = await setup();
    const owner = f.t.withIdentity({ subject: "booking-support-player" });
    vi.setSystemTime(f.now + 60 * 60_000 + 48 * 60 * 60_000);
    await owner.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Within the inclusive close boundary." });
    const late = await setup();
    vi.setSystemTime(late.now + 60 * 60_000 + 48 * 60 * 60_000 + 1);
    await expect(late.t.withIdentity({ subject: "booking-support-player" }).mutation(api.support.createBookingSupportCase, { matchroomId: late.ids.roomId, category: "other", details: "Too late." })).rejects.toThrow(/48 hours after the scheduled end/i);
  });

  test("does not let another user open a participant's booking case", async () => {
    const f = await setup();
    await expect(f.t.withIdentity({ subject: "unrelated-player" }).mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Attempt." })).rejects.toThrow(/confirmed booking participant/i);
  });

  test("requires Super Admin approval and atomically records an eligible pre-payout partial refund", async () => {
    const f = await setup();
    const player = f.t.withIdentity({ subject: "booking-support-player" });
    const result = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "equipment_failure", details: "Equipment failure complaint." });
    betterAuthTest.register(f.t);
    const authUser = await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: "Synthetic Super Admin", email: "support-admin@example.test", emailVerified: true, createdAt: f.now, updatedAt: f.now } } });
    const sessionToken = "synthetic-booking-support-admin-session";
    await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: String(authUser._id), token: sessionToken, expiresAt: f.now + 60_000, createdAt: f.now, updatedAt: f.now } } });
    await f.t.run(async (ctx) => {
      await ctx.db.insert("users", { authId: String(authUser._id), email: "support-admin@example.test", fullName: "Synthetic Super Admin", username: "support_admin", usernameLower: "support_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: f.now, updatedAt: f.now });
      await ctx.db.patch(f.ids.roomId, { merchantSettlementAmount: 50 });
    });

    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "approve_refund", refundAmount: 20, reason: "Verified service failure for an eligible participant contribution." });
    const approved = await f.t.run((ctx) => ctx.db.get(result.ticketId));
    expect(approved).toMatchObject({ bookingCaseStatus: "refund_approved", bookingCaseRefundStatus: "pending", bookingCaseRefundAmount: 20 });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "execute_refund", reason: "Execute approved eligible refund." });
    const state = await f.t.run(async (ctx) => ({
      ticket: await ctx.db.get(result.ticketId), intent: await ctx.db.get(f.ids.intentId), room: await ctx.db.get(f.ids.roomId), user: await ctx.db.get(f.ids.userId),
      refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(),
    }));
    expect(state.ticket).toMatchObject({ bookingCaseStatus: "refund_complete", bookingCaseRefundStatus: "complete", bookingCaseRefundAmount: 20 });
    expect(state.intent?.bookingSupportRefundedAmount).toBe(20);
    expect(state.room?.merchantSettlementAmount).toBe(30);
    expect(state.user?.walletBalance).toBe(20);
    expect(state.refunds.filter((row) => row.type === "refund" && row.reference === `booking_support_refund:${String(result.ticketId)}`)).toHaveLength(1);

    const postPayoutCase = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "A second independently reviewed issue." });
    await f.t.run((ctx) => ctx.db.patch(f.ids.roomId, { venuePayoutStatus: "paid" }));
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: postPayoutCase.ticketId, action: "approve_refund", refundAmount: 10, reason: "Approved pending the payout recovery check." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: postPayoutCase.ticketId, action: "execute_refund", reason: "Payout evidence requires financial review." });
    const reviewed = await f.t.run(async (ctx) => ({ ticket: await ctx.db.get(postPayoutCase.ticketId), user: await ctx.db.get(f.ids.userId), refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect() }));
    expect(reviewed.ticket).toMatchObject({ bookingCaseStatus: "financial_review", bookingCaseRefundStatus: "financial_review" });
    expect(reviewed.user?.walletBalance).toBe(20);
    expect(reviewed.refunds.filter((row) => row.type === "refund")).toHaveLength(1);
  });
});
