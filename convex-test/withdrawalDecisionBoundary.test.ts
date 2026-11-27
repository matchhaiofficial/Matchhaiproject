import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { describe, expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: {
    model: "user", data: { name: "Synthetic Admin", email: "decision-admin@example.test", emailVerified: true, createdAt: 1, updatedAt: 1 },
  } });
  const sessionToken = "synthetic-decision-session";
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: String(authUser._id), token: sessionToken, expiresAt: Date.now() + 60000, createdAt: 1, updatedAt: 1,
  } } });
  const { ownerId, withdrawalId } = await t.run(async (ctx) => {
    await ctx.db.insert("users", { authId: String(authUser._id), email: "decision-admin@example.test", fullName: "Synthetic Admin",
      username: "decision_admin", usernameLower: "decision_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1 });
    const ownerId = await ctx.db.insert("users", { authId: "decision-owner", email: "decision-owner@example.test", fullName: "Synthetic Owner",
      username: "decision_owner", usernameLower: "decision_owner", accountType: "zone", isOnline: false, walletBalance: 0.1, createdAt: 1, updatedAt: 1 });
    const withdrawalId = await ctx.db.insert("walletTransactions", { userId: ownerId, type: "withdrawal", amount: 0.2, status: "pending",
      reference: "synthetic-reserved-withdrawal", metadata: { source: "zone_admin_withdrawal_request", fundsReservedAt: 1 }, createdAt: 1 });
    return { ownerId, withdrawalId };
  });
  const decide = (decision: "reject" | "approve" = "reject") => decision === "reject"
    ? t.mutation(api.admin.rejectZoneWithdrawal, { sessionToken, withdrawalId, reason: "Synthetic review decision" })
    : t.mutation(api.admin.approveZoneWithdrawal, { sessionToken, withdrawalId });
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(ownerId), withdrawal: await ctx.db.get(withdrawalId),
    notifications: await ctx.db.query("notifications").take(20), audit: await ctx.db.query("superAdminAuditLogs").take(20) }));
  return { t, ownerId, withdrawalId, sessionToken, decide, state };
}

describe("administrative withdrawal decision integrity", () => {
  test("reserved rejection returns exact cents once", async () => {
    const { decide, state } = await fixture();
    await decide();
    const first = await state();
    expect(first.user?.walletBalance).toBe(0.3);
    expect(first.withdrawal).toMatchObject({ status: "failed", metadata: { fundsReservationStatus: "released" } });
    await decide();
    const retry = await state();
    expect(retry.user).toEqual(first.user);
    expect(retry.withdrawal).toEqual(first.withdrawal);
  });

  test.each((["reject", "approve"] as const).flatMap((decision) =>
    ["negative", "nan", "fractional", "currency", "released", "captured", "invalid_timestamp", "invalid_balance"].map((anomaly) => [decision, anomaly] as const)
  ))("%s refuses %s atomically", async (decision, anomaly) => {
      const { t, ownerId, withdrawalId, decide, state } = await fixture();
      await t.run(async (ctx) => {
        const row = await ctx.db.get(withdrawalId);
        if (!row) throw new Error("Missing synthetic withdrawal");
        if (anomaly === "negative") await ctx.db.patch(withdrawalId, { amount: -1 });
        if (anomaly === "nan") await ctx.db.patch(withdrawalId, { amount: NaN });
        if (anomaly === "fractional") await ctx.db.patch(withdrawalId, { amount: 0.001 });
        if (anomaly === "currency") await ctx.db.patch(withdrawalId, { metadata: { ...row.metadata, currency: "USD" } });
        if (anomaly === "released" || anomaly === "captured") await ctx.db.patch(withdrawalId, { metadata: { ...row.metadata, fundsReservationStatus: anomaly } });
        if (anomaly === "invalid_timestamp") await ctx.db.patch(withdrawalId, { metadata: { ...row.metadata, fundsReservedAt: -1 } });
        if (anomaly === "invalid_balance") await ctx.db.patch(ownerId, { walletBalance: 0.001 });
      });
      const before = await state();
      await expect(decide(decision), anomaly).rejects.toThrow();
      expect(await state(), anomaly).toEqual(before);
  });

  test("legacy unreserved rejection never credits a reservation", async () => {
    const { t, withdrawalId, decide, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(withdrawalId, { metadata: { source: "zone_admin_withdrawal_request" } }));
    const before = await state();
    await decide();
    expect((await state()).user).toEqual(before.user);
    expect((await state()).withdrawal?.metadata.fundsReservationStatus).toBe("not_reserved");
  });

  test.each([true, false])("approval debits only an unreserved historical request (reserved=%s)", async (reserved) => {
    const { t, ownerId, withdrawalId, decide, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(ownerId, { walletBalance: 0.3 });
      if (!reserved) await ctx.db.patch(withdrawalId, { metadata: { source: "zone_admin_withdrawal_request" } });
    });
    await decide("approve");
    const first = await state();
    expect(first.user?.walletBalance).toBe(reserved ? 0.3 : 0.1);
    expect(first.withdrawal).toMatchObject({ status: "completed", metadata: { fundsReservationStatus: "captured" } });
    await decide("approve");
    await decide("reject");
    const after = await state();
    expect(after.user).toEqual(first.user);
    expect(after.withdrawal).toEqual(first.withdrawal);
  });

  test("concurrent opposite decisions resolve the reservation once", async () => {
    const { decide, state } = await fixture();
    await Promise.all([decide("reject"), decide("approve"), decide("reject"), decide("approve")]);
    const after = await state();
    expect(["failed", "completed"]).toContain(after.withdrawal?.status);
    expect(after.user?.walletBalance).toBe(after.withdrawal?.status === "failed" ? 0.3 : 0.1);
    expect(after.withdrawal?.metadata.fundsReservationStatus).toBe(after.withdrawal?.status === "failed" ? "released" : "captured");
  });

  test.each([0, NaN, Infinity, "1"])("malformed historical reservation marker %s cannot release funds", async (fundsReservedAt) => {
    const { t, withdrawalId, decide, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(withdrawalId, { metadata: { source: "zone_admin_withdrawal_request", fundsReservedAt } }));
    const before = await state();
    await expect(decide()).rejects.toThrow(/reservation|review/i);
    expect(await state()).toEqual(before);
  });

  test("safe individual amounts cannot overflow the resulting balance", async () => {
    const { t, ownerId, withdrawalId, decide, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(ownerId, { walletBalance: 80000000000000 });
      await ctx.db.patch(withdrawalId, { amount: 80000000000000 });
    });
    const before = await state();
    await expect(decide()).rejects.toThrow(/balance|range/i);
    expect(await state()).toEqual(before);
  });

  test("invalid admin session cannot resolve a reservation", async () => {
    const { t, withdrawalId, state } = await fixture();
    const before = await state();
    await expect(t.mutation(api.admin.rejectZoneWithdrawal, { withdrawalId, sessionToken: "invalid-synthetic-session", reason: "Synthetic rejection" })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each([undefined, null, "PKR"])("historical currency %s and missing reservation status preserve exact release", async (currency) => {
    const { t, withdrawalId, decide, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(withdrawalId, { metadata: { source: "zone_admin_withdrawal_request", fundsReservedAt: 1,
      ...(currency === undefined ? {} : { currency }) } }));
    await decide();
    expect((await state()).user?.walletBalance).toBe(0.3);
  });

  test.each(["reject", "approve"] as const)("%s leaves orphan requests pending for review", async (decision) => {
    const { t, ownerId, decide, state } = await fixture();
    await t.run((ctx) => ctx.db.delete(ownerId));
    const before = await state();
    await expect(decide(decision)).rejects.toThrow(/owner/i);
    expect(await state()).toEqual(before);
  });

  test("reservation status without a timestamp cannot authorize a balance effect", async () => {
    const { t, withdrawalId, decide, state } = await fixture();
    await t.run((ctx) => ctx.db.patch(withdrawalId, { metadata: { source: "zone_admin_withdrawal_request", fundsReservationStatus: "reserved" } }));
    const before = await state();
    await expect(decide()).rejects.toThrow(/reservation|review/i);
    expect(await state()).toEqual(before);
  });
});


test.each(["reject", "approve"] as const)("admin %s refuses an inexact numeric result without changing withdrawal, notifications or audit", async decision => {
  const { t, ownerId, withdrawalId, decide, state } = await fixture();
  await t.run(async ctx => {
    await ctx.db.patch(ownerId, { walletBalance: decision === "reject" ? 90071992547409.89 : 90071992547409.9 });
    await ctx.db.patch(withdrawalId, { amount: 0.01, metadata: { source: "zone_admin_withdrawal_request", ...(decision === "reject" ? { fundsReservedAt: 1 } : {}) } });
  });
  const before = await state();
  await expect(decide(decision)).rejects.toThrow("preserve exact cents");
  expect(await state()).toEqual(before);
});
