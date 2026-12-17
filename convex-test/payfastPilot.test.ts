import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  for (const [key, value] of Object.entries({
    MATCHHAI_ENV: "production", PAYFAST_ENV: "production",
    CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud",
    CONVEX_SITE_URL: "https://graceful-ant-859.convex.site",
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1", PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
    PAYFAST_PRODUCTION_ENABLED: "1", PAYFAST_PRODUCTION_PILOT_ENABLED: "1",
    PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1", PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1",
    PAYFAST_PRODUCTION_IPN_ENABLED: "1", PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "0",
  })) vi.stubEnv(key, value);
  const t = convexTest(schema, modules);
  const { payerId, venueId, otherVenueId, demoPayerId, walletHistoryPayerId, suspendedPayerId } = await t.run(async (ctx) => {
    const owner = await ctx.db.insert("users", { authId: "pilot-owner", email: "owner@example.test", fullName: "Venue Owner",
      username: "venueowner", usernameLower: "venueowner", accountType: "zone", isOnline: false, createdAt: 1, updatedAt: 1 });
    const player = (suffix: string, extras: Record<string, unknown> = {}) => ({ authId: `pilot-${suffix}`,
      email: `${suffix}@example.test`, fullName: "Pilot Player", username: suffix, usernameLower: suffix,
      accountType: "player" as const, isOnline: false, walletBalance: 0, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
      ...extras });
    const payerId = await ctx.db.insert("users", player("payer"));
    const demoPayerId = await ctx.db.insert("users", player("demo", { isDemo: true }));
    const walletHistoryPayerId = await ctx.db.insert("users", player("history"));
    const suspendedPayerId = await ctx.db.insert("users", player("suspended", { accountStatus: "suspended" }));
    await ctx.db.insert("walletTransactions", { userId: walletHistoryPayerId, type: "deposit", amount: 0,
      status: "completed", reference: "historical-synthetic", createdAt: 2 });
    const venue = (name: string) => ({ ownerUid: owner, name, status: "active" as const,
      games: ["cs2"], branches: [], createdAt: 1, updatedAt: 1 });
    const venueId = await ctx.db.insert("zones", venue("Approved Pilot Venue"));
    const otherVenueId = await ctx.db.insert("zones", venue("Unlisted Pilot Venue"));
    return { payerId, venueId, otherVenueId, demoPayerId, walletHistoryPayerId, suspendedPayerId };
  });
  const reserve = (args: { requestKey: string; providerAttemptId: string; payerUserId?: typeof payerId;
    venueId?: typeof venueId; amountMinor: number }) => t.mutation(internal.payfastPilot.reserveProductionPilotAttempt, {
      payerUserId: args.payerUserId ?? payerId, venueId: args.venueId ?? venueId, ...args,
    });
  return { t, payerId, venueId, otherVenueId, demoPayerId, walletHistoryPayerId, suspendedPayerId, reserve };
}

describe("PayFast controlled-pilot safeguards", () => {
  test("records more than five attempts and PKR 500 gross while retaining the operational kill switch", async () => {
    const { reserve, t } = await fixture();
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: true });
    const results = await Promise.allSettled(Array.from({ length: 6 }, (_, index) => reserve({
      requestKey: `pilot-request-${String(index).padStart(2, "0")}`,
      providerAttemptId: `basket-${index}`, amountMinor: 10_000,
    })));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(0);
    const budget = await t.run((ctx) => ctx.db.query("payfastPilotBudgets").collect());
    const attempts = await t.run((ctx) => ctx.db.query("payfastPilotAttempts").collect());
    expect(budget).toHaveLength(1);
    expect(budget[0]).toMatchObject({ attemptsReserved: 6, grossReservedMinor: 60_000, initiationEnabled: true });
    expect(attempts).toHaveLength(6);
  });

  test("uses immutable idempotency without an extra per-attempt pilot ceiling", async () => {
    const { reserve, t } = await fixture();
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: true });
    const args = { requestKey: "pilot-request-idempotent", providerAttemptId: "basket-idempotent", amountMinor: 2_500 };
    const first = await reserve(args);
    const retry = await reserve(args);
    expect(first.attemptId).toBe(retry.attemptId);
    expect(retry.reused).toBe(true);
    await expect(reserve({ ...args, amountMinor: 2_600 })).rejects.toThrow(/reused with different/);
    const larger = await reserve({ ...args, requestKey: "pilot-request-no-extra-cap", providerAttemptId: "basket-no-extra-cap",
      amountMinor: 10_001 });
    expect(larger.reused).toBe(false);
    const budget = await t.run((ctx) => ctx.db.query("payfastPilotBudgets").collect());
    expect(budget[0]).toMatchObject({ attemptsReserved: 2, grossReservedMinor: 12_501 });
  });

  test("keeps account and active venue checks without payer history or venue allowlists", async () => {
    const { reserve, demoPayerId, walletHistoryPayerId, suspendedPayerId, otherVenueId, t } = await fixture();
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: true });
    await expect(reserve({ requestKey: "pilot-demo-account-01", providerAttemptId: "demo-basket",
      payerUserId: demoPayerId, amountMinor: 100 })).rejects.toThrow(/active, non-demo player/);
    await expect(reserve({ requestKey: "pilot-suspended-account-01", providerAttemptId: "suspended-basket",
      payerUserId: suspendedPayerId, amountMinor: 100 })).rejects.toThrow(/active, non-demo player/);
    const historicalAccount = await reserve({ requestKey: "pilot-wallet-history-01", providerAttemptId: "history-basket",
      payerUserId: walletHistoryPayerId, amountMinor: 100 });
    expect(historicalAccount.reused).toBe(false);
    const unlistedVenue = await reserve({ requestKey: "pilot-unlisted-venue-01", providerAttemptId: "other-basket",
      venueId: otherVenueId, amountMinor: 100 });
    expect(unlistedVenue.reused).toBe(false);
    const budget = await t.run((ctx) => ctx.db.query("payfastPilotBudgets").collect());
    expect(budget).toHaveLength(1);
    expect(budget[0]).toMatchObject({ attemptsReserved: 2, grossReservedMinor: 200 });
  });

  test("off-by-default and kill switch stop initiation while callbacks remain recoverable", async () => {
    const { reserve, t } = await fixture();
    await expect(reserve({ requestKey: "pilot-gate-off-by-default", providerAttemptId: "off-basket", amountMinor: 100 }))
      .rejects.toThrow(/initiation kill switch is off/);
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: true });
    const reservation = await reserve({ requestKey: "pilot-kill-switch-callback", providerAttemptId: "callback-basket", amountMinor: 100 });
    await t.mutation(internal.payfastPilot.recordProductionPilotOutcome, { providerAttemptId: "callback-basket", state: "submitted" });
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: false });
    await expect(reserve({ requestKey: "pilot-after-kill-switch", providerAttemptId: "after-switch", amountMinor: 100 }))
      .rejects.toThrow(/kill switch is off/);
    const callback = await t.mutation(internal.payfastPilot.recordProductionPilotOutcome, {
      providerAttemptId: "callback-basket", state: "paid",
    });
    expect(callback).toEqual({ recorded: true, state: "paid" });
    expect(reservation.attemptId).toBeTruthy();
  });

  test("conflicting terminal outcomes move the attempt to review and consume no new budget", async () => {
    const { reserve, t } = await fixture();
    await t.mutation(internal.payfastPilot.setProductionPilotInitiationEnabled, { enabled: true });
    await reserve({ requestKey: "pilot-conflict-terminal-01", providerAttemptId: "conflict-basket", amountMinor: 100 });
    await t.mutation(internal.payfastPilot.recordProductionPilotOutcome, { providerAttemptId: "conflict-basket", state: "failed" });
    const conflict = await t.mutation(internal.payfastPilot.recordProductionPilotOutcome, {
      providerAttemptId: "conflict-basket", state: "paid",
    });
    expect(conflict).toEqual({ recorded: false, state: "needs_review" });
    const [attempt] = await t.run((ctx) => ctx.db.query("payfastPilotAttempts").collect());
    const [budget] = await t.run((ctx) => ctx.db.query("payfastPilotBudgets").collect());
    expect(attempt.state).toBe("needs_review");
    expect(budget).toMatchObject({ attemptsReserved: 1, grossReservedMinor: 100 });
  });
});
