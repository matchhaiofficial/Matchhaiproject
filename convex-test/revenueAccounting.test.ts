import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { cumulativeCommissionReversal } from "../convex/revenueAccounting";

afterEach(() => vi.unstubAllEnvs());

describe("cumulative revenue refund allocation", () => {
  test("allocates cumulative rounding deltas deterministically across partial refunds", () => {
    const first = cumulativeCommissionReversal({ grossAmount: 101, commissionAmount: 10.1, refundedBefore: 0, refundNow: 1 });
    const second = cumulativeCommissionReversal({ grossAmount: 101, commissionAmount: 10.1, refundedBefore: 1, refundNow: 1 });
    const full = cumulativeCommissionReversal({ grossAmount: 101, commissionAmount: 10.1, refundedBefore: 2, refundNow: 99 });
    expect(first.commissionReversal + second.commissionReversal + full.commissionReversal).toBe(10.1);
    expect(Math.round((first.venueRecovery + second.venueRecovery + full.venueRecovery) * 100)).toBe(9090);
    expect(full.cumulativeCommissionReversed).toBe(10.1);
  });

  test("rejects a refund beyond the original room gross", () => {
    expect(() => cumulativeCommissionReversal({ grossAmount: 100, commissionAmount: 10, refundedBefore: 99, refundNow: 2 })).toThrow(/original room gross/i);
  });

  test("recognizes venue payout commission in the same wallet transaction", async () => {
    vi.stubEnv("MATCHHAI_ENV", "test");
    const t = convexTest(schema, modules);
    const { ownerId, roomId } = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", { authId: "revenue-owner", email: "revenue@example.test", fullName: "Revenue Owner", username: "revenue_owner", usernameLower: "revenue_owner", accountType: "zone", isOnline: false, walletBalance: 0, walletHeldBalance: 0, createdAt: Date.now(), updatedAt: Date.now() });
      const roomId = await ctx.db.insert("matchrooms", { hostUid: String(ownerId), hostName: "Owner", game: "cs2", title: "Revenue event", status: "completed", maxPlayers: 1, currentPlayers: 1, players: [], playerUids: [], slotsA: [], slotsB: [], pricing: { perPlayer: 101, currency: "PKR" }, createdAt: Date.now(), updatedAt: Date.now() });
      return { ownerId, roomId };
    });
    await t.mutation(internal.wallet.addFunds, { userId: ownerId, amount: 90.9, reference: `venue_payout:${String(roomId)}`, metadata: { source: "matchroom_completion_payout", matchroomId: String(roomId), grossAmount: 101, platformShareAmount: 10.1, payoutRate: 0.9 } });
    const events = await t.run((ctx) => ctx.db.query("matchhaiRevenueEvents").withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", `commission_recognized:venue_payout:${String(roomId)}`)).collect());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: "commission_recognized", amountMinor: 1010, currency: "PKR", matchroomId: roomId });
  });
});
