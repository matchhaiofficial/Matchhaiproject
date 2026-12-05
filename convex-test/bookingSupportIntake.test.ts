import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, components } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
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
    const venueOwnerId = await ctx.db.insert("users", {
      authId: "booking-support-venue", email: "booking-support-venue@example.test", fullName: "Support Venue",
      username: "booking_support_venue", usernameLower: "booking_support_venue", accountType: "zone", isOnline: false,
      walletBalance: 450, walletHeldBalance: 0, createdAt: now, updatedAt: now,
    });
    const unrelatedUserId = await ctx.db.insert("users", {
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
      zoneOwnerUid: String(venueOwnerId), createdAt: now - 10_000, updatedAt: now - 1_000,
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
    return { userId, venueOwnerId, unrelatedUserId, roomId, intentId };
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

  test("finds the room's active case even when it is older than 100 closed cases", async () => {
    const f = await setup();
    const owner = f.t.withIdentity({ subject: "booking-support-player" });
    const active = await owner.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Keep this open case discoverable." });
    await f.t.run(async (ctx) => {
      for (let i = 0; i < 105; i += 1) await ctx.db.insert("supportTickets", {
        caseType: "booking_support", bookingCaseStatus: "resolved_no_refund", reference: `MH-CLOSED-${i}`, userId: f.ids.userId,
        relatedMatchroomId: f.ids.roomId, issueSummary: "Closed history", conversationExcerpt: [], status: "resolved", source: "help_support_chat",
        createdAt: f.now + i + 1, updatedAt: f.now + i + 1,
      });
    });
    await expect(owner.query(api.support.getActiveMyBookingSupportCase, { matchroomId: f.ids.roomId })).resolves.toMatchObject({ ticketId: active.ticketId, canSubmit: false });
    const retry = await owner.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Retry must not create a duplicate." });
    expect(retry).toMatchObject({ ticketId: active.ticketId, alreadyExists: true });
  });

  test("opens at kickoff, stays open immediately before the deadline, and closes at the exact boundary", async () => {
    const f = await setup();
    const owner = f.t.withIdentity({ subject: "booking-support-player" });
    vi.setSystemTime(f.now + 60 * 60_000 + 48 * 60 * 60_000 - 1);
    await owner.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Immediately before the close boundary." });
    const late = await setup();
    vi.setSystemTime(late.now + 60 * 60_000 + 48 * 60 * 60_000);
    await expect(late.t.withIdentity({ subject: "booking-support-player" }).mutation(api.support.createBookingSupportCase, { matchroomId: late.ids.roomId, category: "other", details: "Too late." })).rejects.toThrow(/48 hours after the scheduled end/i);
    const beforeKickoff = await setup(1_000);
    const beforeKickoffOwner = beforeKickoff.t.withIdentity({ subject: "booking-support-player" });
    await expect(beforeKickoffOwner.query(api.support.getActiveMyBookingSupportCase, { matchroomId: beforeKickoff.ids.roomId })).resolves.toMatchObject({ canSubmit: false });
    await expect(beforeKickoffOwner.mutation(api.support.createBookingSupportCase, { matchroomId: beforeKickoff.ids.roomId, category: "other", details: "Too early." })).rejects.toThrow(/from the scheduled kickoff/i);
    const kickoff = await setup();
    await expect(kickoff.t.withIdentity({ subject: "booking-support-player" }).query(api.support.getActiveMyBookingSupportCase, { matchroomId: kickoff.ids.roomId })).resolves.toMatchObject({ canSubmit: true });
  });

  test("does not let another user open a participant's booking case", async () => {
    const f = await setup();
    await expect(f.t.withIdentity({ subject: "unrelated-player" }).mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "Attempt." })).rejects.toThrow(/confirmed booking participant/i);
  });

  test("executes a full pre-payout refund for the remaining captured contribution exactly once", async () => {
    const f = await setup();
    const player = f.t.withIdentity({ subject: "booking-support-player" });
    const result = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "equipment_failure", details: "The full attributed contribution is refundable." });
    betterAuthTest.register(f.t);
    const authUser = await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: "Synthetic Super Admin", email: "full-refund-admin@example.test", emailVerified: true, createdAt: f.now, updatedAt: f.now } } });
    const sessionToken = "synthetic-booking-support-full-refund-session";
    await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: String(authUser._id), token: sessionToken, expiresAt: f.now + 60_000, createdAt: f.now, updatedAt: f.now } } });
    await f.t.run(async (ctx) => {
      await ctx.db.insert("users", { authId: String(authUser._id), email: "full-refund-admin@example.test", fullName: "Synthetic Super Admin", username: "full_refund_admin", usernameLower: "full_refund_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: f.now, updatedAt: f.now });
      await ctx.db.patch(f.ids.roomId, { merchantSettlementAmount: 50 });
    });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "approve_refund", refundAmount: 50, reason: "Approve the full individually captured contribution." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "execute_refund", reason: "Execute the approved full refund." });
    const state = await f.t.run(async (ctx) => ({ ticket: await ctx.db.get(result.ticketId), intent: await ctx.db.get(f.ids.intentId), room: await ctx.db.get(f.ids.roomId), user: await ctx.db.get(f.ids.userId), refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect() }));
    expect(state.ticket).toMatchObject({ bookingCaseStatus: "refund_complete", bookingCaseRefundAmount: 50 });
    expect(state.intent?.bookingSupportRefundedAmount).toBe(50);
    expect(state.room?.merchantSettlementAmount).toBe(0);
    expect(state.user?.walletBalance).toBe(50);
    expect(state.refunds.filter((row) => row.type === "refund")).toHaveLength(1);
  });

  test("executes a single-step full post-payout refund from zero prior refunds", async () => {
    const f = await setup();
    const player = f.t.withIdentity({ subject: "booking-support-player" });
    const result = await player.mutation(api.support.createBookingSupportCase, {
      matchroomId: f.ids.roomId, category: "equipment_failure", details: "The full captured contribution is eligible for a post-payout refund.",
    });
    betterAuthTest.register(f.t);
    const authUser = await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: "Synthetic Post-Payout Admin", email: "post-payout-admin@example.test", emailVerified: true, createdAt: f.now, updatedAt: f.now } } });
    const sessionToken = "synthetic-booking-support-post-payout-session";
    await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: String(authUser._id), token: sessionToken, expiresAt: f.now + 60_000, createdAt: f.now, updatedAt: f.now } } });
    await f.t.run(async (ctx) => {
      await ctx.db.insert("users", { authId: String(authUser._id), email: "post-payout-admin@example.test", fullName: "Synthetic Post-Payout Admin", username: "post_payout_admin", usernameLower: "post_payout_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: f.now, updatedAt: f.now });
      await ctx.db.patch(f.ids.roomId, { merchantSettlementAmount: 50, venuePayoutStatus: "paid", venuePayoutAmount: 450, venuePayoutReference: `venue_payout:${String(f.ids.roomId)}` });
      await ctx.db.insert("walletTransactions", {
        userId: f.ids.venueOwnerId, type: "deposit", amount: 450, status: "completed", reference: `venue_payout:${String(f.ids.roomId)}`,
        metadata: { grossAmount: 500, platformShareAmount: 50, payoutRate: 0.9 }, createdAt: f.now,
      });
    });

    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "approve_refund", refundAmount: 50, reason: "Approve the complete contribution against the exact recorded payout." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "execute_refund", reason: "Execute the single-step full post-payout refund." });
    const completed = await f.t.run(async (ctx) => ({
      ticket: await ctx.db.get(result.ticketId), intent: await ctx.db.get(f.ids.intentId), room: await ctx.db.get(f.ids.roomId),
      player: await ctx.db.get(f.ids.userId), venue: await ctx.db.get(f.ids.venueOwnerId),
      playerLedger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(),
      venueLedger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.venueOwnerId)).collect(),
      unrelatedLedger: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.unrelatedUserId)).collect(),
      revenue: await ctx.db.query("matchhaiRevenueEvents").withIndex("by_matchroomId_and_eventType", (q) => q.eq("matchroomId", f.ids.roomId)).collect(),
    }));
    expect(completed.ticket).toMatchObject({ bookingCaseStatus: "refund_complete", bookingCaseRefundStatus: "complete", bookingCaseRefundAmount: 50 });
    expect(completed.intent?.bookingSupportRefundedAmount).toBe(50);
    expect(completed.room).toMatchObject({ status: "open", venuePayoutStatus: "paid", merchantSettlementAmount: 50, venuePayoutAmount: 450, venuePayoutReference: `venue_payout:${String(f.ids.roomId)}` });
    expect(completed.player?.walletBalance).toBe(50);
    expect(completed.venue?.walletBalance).toBe(405);
    expect(completed.playerLedger.filter((row) => row.type === "refund" && row.reference === `booking_support_refund:${String(result.ticketId)}`)).toHaveLength(1);
    expect(completed.unrelatedLedger.filter((row) => row.type === "refund")).toHaveLength(0);
    expect(completed.venueLedger.filter((row) => row.type === "deposit" && row.reference === `venue_payout:${String(f.ids.roomId)}`)).toMatchObject([{ amount: 450, metadata: expect.objectContaining({ grossAmount: 500, platformShareAmount: 50, payoutRate: 0.9 }) }]);
    expect(completed.venueLedger.filter((row) => row.type === "withdrawal" && row.reference === `venue_payout_recovery:${String(f.ids.roomId)}:booking_support:${String(result.ticketId)}`)).toMatchObject([{ amount: 45, metadata: expect.objectContaining({ originalPayoutReference: `venue_payout:${String(f.ids.roomId)}` }) }]);
    expect(completed.revenue.filter((event) => event.eventType === "commission_reversed").map((event) => event.amountMinor)).toEqual([-500]);
    expect(completed.revenue.filter((event) => event.eventType === "commission_recognized").map((event) => event.amountMinor)).toEqual([5000]);
    await expect(f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "execute_refund", reason: "Duplicate execution must be rejected." })).rejects.toThrow();
    const afterRetry = await f.t.run(async (ctx) => ({ player: await ctx.db.get(f.ids.userId), venue: await ctx.db.get(f.ids.venueOwnerId), refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(), recoveries: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.venueOwnerId)).collect() }));
    expect(afterRetry.player?.walletBalance).toBe(50);
    expect(afterRetry.venue?.walletBalance).toBe(405);
    expect(afterRetry.refunds.filter((row) => row.type === "refund")).toHaveLength(1);
    expect(afterRetry.recoveries.filter((row) => row.reference?.startsWith("venue_payout_recovery:"))).toHaveLength(1);
  });

  test("requires Super Admin approval and atomically records an eligible pre-payout partial refund", async () => {
    const f = await setup();
    const player = f.t.withIdentity({ subject: "booking-support-player" });
    const result = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "equipment_failure", details: "Equipment failure complaint." });
    betterAuthTest.register(f.t);
    const authUser = await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: "Synthetic Super Admin", email: "support-admin@example.test", emailVerified: true, createdAt: f.now, updatedAt: f.now } } });
    const sessionToken = "synthetic-booking-support-admin-session";
    await f.t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: String(authUser._id), token: sessionToken, expiresAt: f.now + 60_000, createdAt: f.now, updatedAt: f.now } } });
    const adminProfileId = await f.t.run(async (ctx) => {
      const adminProfileId = await ctx.db.insert("users", { authId: String(authUser._id), email: "support-admin@example.test", fullName: "Synthetic Super Admin", username: "support_admin", usernameLower: "support_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: f.now, updatedAt: f.now });
      await ctx.db.insert("supportTickets", { reference: "MH-ORDINARY-QUEUE", userId: f.ids.userId, issueSummary: "Ordinary support fixture", conversationExcerpt: [], status: "open", source: "help_support_chat", createdAt: f.now + 1, updatedAt: f.now + 1 });
      await ctx.db.patch(f.ids.roomId, { merchantSettlementAmount: 50 });
      return adminProfileId;
    });

    const bookingQueue = await f.t.query(api.admin.listSupportTicketsPage, { sessionToken, caseType: "booking_support", bookingCaseStatus: "submitted", status: "open", paginationOpts: { numItems: 50, cursor: null } });
    expect(bookingQueue.page.map((ticket) => ticket.id)).toContain(String(result.ticketId));
    expect(bookingQueue.page.map((ticket) => ticket.reference)).not.toContain("MH-ORDINARY-QUEUE");
    const ordinaryQueue = await f.t.query(api.admin.listSupportTicketsPage, { sessionToken, caseType: "ordinary", status: "open", paginationOpts: { numItems: 50, cursor: null } });
    expect(ordinaryQueue.page.map((ticket) => ticket.reference)).toContain("MH-ORDINARY-QUEUE");
    expect(ordinaryQueue.page.map((ticket) => ticket.id)).not.toContain(String(result.ticketId));

    await expect(f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken: "invalid-support-admin-session", ticketId: result.ticketId, action: "preservation_hold", reason: "Unauthorized hold attempt." })).rejects.toThrow();
    await expect(f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "preservation_hold", reason: "  " })).rejects.toThrow(/reason or case update/i);
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "preservation_hold", reason: "Preserve evidence for the documented review." });
    const held = await f.t.run((ctx) => ctx.db.get(result.ticketId as Id<"supportTickets">));
    expect(held?.bookingCasePreservationHold).toMatchObject({ active: true, placedAt: f.now, reason: "Preserve evidence for the documented review." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: result.ticketId, action: "preservation_release", reason: "The documented review has concluded." });
    const released = await f.t.run((ctx) => ctx.db.get(result.ticketId as Id<"supportTickets">));
    expect(released?.bookingCasePreservationHold).toMatchObject({ active: false, releasedAt: f.now, releaseReason: "The documented review has concluded." });
    const holdEvents = await f.t.run((ctx) => ctx.db.query("bookingSupportEvents").withIndex("by_ticketId_createdAt", (q) => q.eq("ticketId", result.ticketId)).collect());
    expect(holdEvents.filter((event) => event.eventType.startsWith("preservation_")).map((event) => event.eventType)).toEqual(["preservation_hold", "preservation_release"]);
    const auditRows = await f.t.run(async (ctx) => ({
      holds: await ctx.db.query("superAdminAuditLogs").withIndex("by_action_createdAt", (q) => q.eq("action", "booking_support_preservation_hold")).take(5),
      releases: await ctx.db.query("superAdminAuditLogs").withIndex("by_action_createdAt", (q) => q.eq("action", "booking_support_preservation_release")).take(5),
    }));
    expect(auditRows.holds).toContainEqual(expect.objectContaining({ superAdminUserId: adminProfileId, targetId: String(result.ticketId), reason: "Preserve evidence for the documented review.", status: "success", createdAt: f.now }));
    expect(auditRows.releases).toContainEqual(expect.objectContaining({ superAdminUserId: adminProfileId, targetId: String(result.ticketId), reason: "The documented review has concluded.", status: "success", createdAt: f.now }));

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
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.ids.roomId, { venuePayoutStatus: "paid", venuePayoutAmount: 450, venuePayoutReference: `venue_payout:${String(f.ids.roomId)}` });
      await ctx.db.insert("walletTransactions", {
        userId: f.ids.venueOwnerId, type: "deposit", amount: 450, status: "completed", reference: `venue_payout:${String(f.ids.roomId)}`,
        metadata: { grossAmount: 500, platformShareAmount: 50, payoutRate: 0.9 }, createdAt: f.now,
      });
    });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: postPayoutCase.ticketId, action: "approve_refund", refundAmount: 10, reason: "Approved pending the payout recovery check." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: postPayoutCase.ticketId, action: "execute_refund", reason: "Recover the venue share at the recorded payout rate." });
    const recovered = await f.t.run(async (ctx) => ({ ticket: await ctx.db.get(postPayoutCase.ticketId), user: await ctx.db.get(f.ids.userId), venue: await ctx.db.get(f.ids.venueOwnerId), room: await ctx.db.get(f.ids.roomId), refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(), debits: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.venueOwnerId)).collect(), revenue: await ctx.db.query("matchhaiRevenueEvents").withIndex("by_matchroomId_and_eventType", (q) => q.eq("matchroomId", f.ids.roomId).eq("eventType", "commission_reversed")).collect() }));
    expect(recovered.ticket).toMatchObject({ bookingCaseStatus: "refund_complete", bookingCaseRefundStatus: "complete" });
    expect(recovered.user?.walletBalance).toBe(30);
    expect(recovered.venue?.walletBalance).toBe(441);
    expect(recovered.room?.merchantSettlementAmount).toBe(30);
    expect(recovered.refunds.filter((row) => row.type === "refund")).toHaveLength(2);
    expect(recovered.debits.find((row) => row.reference === `venue_payout_recovery:${String(f.ids.roomId)}:booking_support:${String(postPayoutCase.ticketId)}`)?.amount).toBe(9);
    expect(recovered.revenue.map((event) => event.amountMinor)).toEqual([-100]);

    const fractionalCase = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "A fractional refund tests cumulative cent rounding." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: fractionalCase.ticketId, action: "approve_refund", refundAmount: 0.05, reason: "Approved five cents for allocation rounding verification." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: fractionalCase.ticketId, action: "execute_refund", reason: "Execute the fractional test refund." });
    const fractional = await f.t.run(async (ctx) => ({ venue: await ctx.db.get(f.ids.venueOwnerId), revenue: await ctx.db.query("matchhaiRevenueEvents").withIndex("by_matchroomId_and_eventType", (q) => q.eq("matchroomId", f.ids.roomId).eq("eventType", "commission_reversed")).collect(), refund: (await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", `booking_support_refund:${String(fractionalCase.ticketId)}`)).unique()) }));
    expect(fractional.refund?.metadata).toMatchObject({ financialTreatment: "post_payout_revenue_reversal", commissionReversalAmount: 0.01, venueRecoveryAmount: 0.04 });
    expect(fractional.venue?.walletBalance).toBe(440.96);
    expect(fractional.revenue.reduce((sum, event) => sum + event.amountMinor, 0)).toBe(-101);

    const insufficientCase = await player.mutation(api.support.createBookingSupportCase, { matchroomId: f.ids.roomId, category: "other", details: "A third independently reviewed issue." });
    await f.t.run((ctx) => ctx.db.patch(f.ids.venueOwnerId, { walletBalance: 5 }));
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: insufficientCase.ticketId, action: "approve_refund", refundAmount: 10, reason: "Approved subject to available venue recovery funds." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: insufficientCase.ticketId, action: "execute_refund", reason: "Venue balance is insufficient for the recorded payout share." });
    const reviewed = await f.t.run(async (ctx) => ({ ticket: await ctx.db.get(insufficientCase.ticketId), user: await ctx.db.get(f.ids.userId), venue: await ctx.db.get(f.ids.venueOwnerId), refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(), debits: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.venueOwnerId)).collect() }));
    expect(reviewed.ticket).toMatchObject({ bookingCaseStatus: "financial_review", bookingCaseRefundStatus: "financial_review" });
    expect(reviewed.user?.walletBalance).toBe(30.05);
    expect(reviewed.venue?.walletBalance).toBe(5);
    expect(reviewed.refunds.filter((row) => row.type === "refund")).toHaveLength(3);
    expect(reviewed.debits.filter((row) => row.reference?.startsWith("venue_payout_recovery:")).map((row) => row.amount)).toEqual([9, 0.04]);

    await f.t.run((ctx) => ctx.db.patch(f.ids.venueOwnerId, { walletBalance: 100 }));
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: insufficientCase.ticketId, action: "approve_refund", refundAmount: 19.95, reason: "Approve the full remaining attributed contribution after prior partial refunds." });
    await f.t.mutation(api.admin.updateBookingSupportCase, { sessionToken, ticketId: insufficientCase.ticketId, action: "execute_refund", reason: "Execute the remaining contribution against the verified payout." });
    const fullyRefunded = await f.t.run(async (ctx) => ({
      ticket: await ctx.db.get(insufficientCase.ticketId), intent: await ctx.db.get(f.ids.intentId),
      player: await ctx.db.get(f.ids.userId), venue: await ctx.db.get(f.ids.venueOwnerId),
      refunds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", f.ids.userId)).collect(),
      reversals: await ctx.db.query("matchhaiRevenueEvents").withIndex("by_matchroomId_and_eventType", (q) => q.eq("matchroomId", f.ids.roomId).eq("eventType", "commission_reversed")).collect(),
    }));
    expect(fullyRefunded.ticket).toMatchObject({ bookingCaseStatus: "refund_complete", bookingCaseRefundAmount: 19.95 });
    expect(fullyRefunded.intent?.bookingSupportRefundedAmount).toBe(50);
    expect(fullyRefunded.player?.walletBalance).toBe(50);
    expect(fullyRefunded.venue?.walletBalance).toBe(82.04);
    expect(fullyRefunded.refunds.filter((row) => row.type === "refund")).toHaveLength(4);
    expect(fullyRefunded.reversals.reduce((sum, event) => sum + event.amountMinor, 0)).toBe(-300);
    expect(50 + fullyRefunded.reversals.reduce((sum, event) => sum + event.amountMinor, 0) / 100).toBe(47);
  });
});
