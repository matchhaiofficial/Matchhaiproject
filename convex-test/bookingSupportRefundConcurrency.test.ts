import { convexTest } from "convex-test";
import { describe, expect, test, vi, afterEach } from "vitest";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { refundFundsInTransaction } from "../convex/wallet";

afterEach(() => vi.unstubAllEnvs());

describe("Booking Support refund remainder", () => {
  test("concurrent manual refunds cannot exceed the original captured contribution", async () => {
    vi.stubEnv("MATCHHAI_ENV", "test");
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => {
      const user = await ctx.db.insert("users", {
        authId: "booking-refund-user", email: "booking-refund-user@example.test", fullName: "Refund User",
        username: "booking_refund_user", usernameLower: "booking_refund_user", accountType: "player", isOnline: false,
        walletBalance: 0, walletHeldBalance: 0, createdAt: Date.now(), updatedAt: Date.now(),
      });
      await ctx.db.insert("walletTransactions", {
        userId: user, type: "hold_capture", amount: 1000, status: "completed",
        reference: "capture:booking_intent:refund-test", metadata: { originalHoldReference: "hold:refund-test" }, createdAt: Date.now(),
      });
      return user;
    });
    const refund = (amount: number, reference: string) => t.run((ctx) => refundFundsInTransaction(ctx, {
      userId: userId as Id<"users">, amount, reference,
      metadata: { source: "booking_support_manual_refund", originalHoldReference: "hold:refund-test", originalCaptureReference: "capture:booking_intent:refund-test", currency: "PKR" },
    }));
    const results = await Promise.allSettled([refund(700, "support-case:700"), refund(600, "support-case:600")]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const state = await t.run(async (ctx) => ({
      user: await ctx.db.get(userId),
      refunds: await ctx.db.query("walletTransactions").withIndex("by_userId_and_createdAt", (q) => q.eq("userId", userId)).collect(),
    }));
    const refundRows = state.refunds.filter((row) => row.type === "refund");
    expect(refundRows).toHaveLength(1);
    expect([600, 700]).toContain(refundRows[0].amount);
    expect(refundRows.reduce((sum, row) => sum + row.amount, 0)).toBeLessThanOrEqual(1000);
    expect(state.user?.walletBalance).toBe(refundRows[0].amount);
  });
});
