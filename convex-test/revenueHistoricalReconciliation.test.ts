import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.useRealTimers());

describe("bounded historical revenue reconciliation", () => {
  test("previews exact evidence, records idempotently on the payout date, and persists ambiguous references for review", async () => {
    vi.useFakeTimers();
    const payoutCreatedAt = Date.parse("2024-03-12T09:30:00Z");
    vi.setSystemTime(Date.parse("2026-12-05T12:00:00Z"));
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", { authId: "historical-revenue-owner", email: "historical-owner@example.test", fullName: "Historical Venue", username: "historical_owner", usernameLower: "historical_owner", accountType: "zone", isOnline: false, walletBalance: 0, walletHeldBalance: 0, createdAt: payoutCreatedAt, updatedAt: payoutCreatedAt });
      const roomId = await ctx.db.insert("matchrooms", { hostUid: String(ownerId), hostName: "Historical Venue", game: "cs2", title: "Historical revenue reconciliation", status: "completed", maxPlayers: 1, currentPlayers: 1, players: [], playerUids: [], slotsA: [], slotsB: [], locationMode: "zone", zoneOwnerUid: String(ownerId), pricing: { perPlayer: 500, currency: "PKR" }, venuePayoutStatus: "paid", venuePayoutAmount: 450, venuePayoutReference: "venue_payout:historical-exact", createdAt: payoutCreatedAt - 60_000, updatedAt: payoutCreatedAt });
      const payoutId = await ctx.db.insert("walletTransactions", { userId: ownerId, type: "deposit", amount: 450, status: "completed", reference: "venue_payout:historical-exact", metadata: { source: "matchroom_completion_payout", matchroomId: String(roomId), grossAmount: 500, platformShareAmount: 50, payoutRate: 0.9 }, createdAt: payoutCreatedAt });
      return { ownerId, roomId, payoutId };
    });

    const preview = await t.query(internal.revenueReconciliation.previewHistoricalRevenuePayouts, { payoutReferences: ["venue_payout:historical-exact", "missing:payout-reference"] });
    expect(preview).toMatchObject([
      { status: "eligible", payoutReference: "venue_payout:historical-exact", walletTransactionId: ids.payoutId, matchroomId: ids.roomId, commissionMinor: 5000, payoutCreatedAt },
      { status: "review_required", payoutReference: "missing:payout-reference" },
    ]);
    const reconciled = await t.mutation(internal.revenueReconciliation.reconcileHistoricalRevenuePayouts, { payoutReferences: ["venue_payout:historical-exact", "missing:payout-reference"] });
    expect(reconciled.map((result) => result.status)).toEqual(["eligible", "review_required"]);
    const snapshot = await t.run(async (ctx) => ({
      events: await ctx.db.query("matchhaiRevenueEvents").withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", "commission_recognized:venue_payout:historical-exact")).take(2),
      daily: await ctx.db.query("matchhaiRevenueDailyTotals").withIndex("by_dayStartAt", (q) => q.eq("dayStartAt", Math.floor(payoutCreatedAt / 86_400_000) * 86_400_000)).take(2),
      reviews: await ctx.db.query("matchhaiRevenueReconciliationReviews").withIndex("by_payoutReference", (q) => q.eq("payoutReference", "missing:payout-reference")).take(2),
      payout: await ctx.db.get(ids.payoutId as Id<"walletTransactions">), venue: await ctx.db.get(ids.ownerId),
    }));
    expect(snapshot.events).toHaveLength(1);
    expect(snapshot.events[0]).toMatchObject({ amountMinor: 5000, createdAt: payoutCreatedAt, walletTransactionId: ids.payoutId, originalPayoutReference: "venue_payout:historical-exact" });
    expect(snapshot.daily).toMatchObject([{ dayStartAt: Math.floor(payoutCreatedAt / 86_400_000) * 86_400_000, commissionRecognizedMinor: 5000, eventCount: 1 }]);
    expect(snapshot.reviews).toMatchObject([{ status: "open", reason: "No original wallet transaction matches this payout reference." }]);
    expect(snapshot.payout?.amount).toBe(450);
    expect(snapshot.venue?.walletBalance).toBe(0);

    const retried = await t.mutation(internal.revenueReconciliation.reconcileHistoricalRevenuePayouts, { payoutReferences: ["venue_payout:historical-exact"] });
    expect(retried).toMatchObject([{ status: "already_recorded", recorded: false }]);
    expect(await t.run((ctx) => ctx.db.query("matchhaiRevenueEvents").withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", "commission_recognized:venue_payout:historical-exact")).take(2))).toHaveLength(1);
    await expect(t.mutation(internal.revenueReconciliation.reconcileHistoricalRevenuePayouts, { payoutReferences: Array.from({ length: 51 }, (_, index) => `synthetic:${index}`) })).rejects.toThrow(/limited to 50/i);
    vi.useRealTimers();
  });
});
