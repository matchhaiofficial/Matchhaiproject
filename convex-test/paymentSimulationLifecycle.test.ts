import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const noNetwork = vi.fn(async () => { throw new Error("Synthetic lifecycle must not use transport"); });
afterEach(() => {
  try { expect(noNetwork).not.toHaveBeenCalled(); }
  finally { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

async function fixture(scenario: "success" | "failure" | "pending" | "expired" = "success") {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-27T10:00:00Z"));
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", CONVEX_DEPLOYMENT: "dev:synthetic-payments",
    MATCHHAI_PAYMENT_MOCK_ENABLED: "1", MATCHHAI_SYNTHETIC_PAYMENT_DATA: "1", MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
  noNetwork.mockClear();
  vi.stubGlobal("fetch", noNetwork);
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", { authId: "simulation_owner", email: "simulation@example.test", fullName: "Simulated Player",
    username: "simulation_owner", usernameLower: "simulation_owner", accountType: "player", isOnline: false,
    kycVerificationStatus: "verified", walletBalance: 12.34, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 }));
  const actor = t.withIdentity({ subject: "simulation_owner" });
  const intent = await actor.mutation(api.payments.createIntent, { purpose: { kind: "wallet_topup" }, amount: 10.01, currency: "PKR", requestKey: "quote" });
  const args = { intentId: intent.intentId, requestKey: "attempt", scenario };
  const start = () => actor.mutation(internal.payments.startMockSimulation, args);
  const state = () => t.run(async (ctx) => ({ attempts: await ctx.db.query("paymentTransactions").take(20),
    receipts: await ctx.db.query("paymentReceipts").take(20), events: await ctx.db.query("paymentEvents").take(30),
    ledger: await ctx.db.query("walletTransactions").take(20), user: await ctx.db.get(userId),
    jobs: await ctx.db.system.query("_scheduled_functions").take(30) }));
  const tick = async (milliseconds: number) => {
    await vi.advanceTimersByTimeAsync(milliseconds);
    await t.finishInProgressScheduledFunctions();
    await vi.advanceTimersByTimeAsync(0);
    await t.finishInProgressScheduledFunctions();
  };
  return { t, actor, userId, intent, args, start, state, tick };
}

describe("bounded synthetic lifecycle", () => {
  test.each(["start", "cancel"] as const)("%s refuses a foreign scheduled job pointer without affecting either job", async (operation) => {
    const f = await fixture();
    const first = await f.start();
    const secondIntent = await f.actor.mutation(api.payments.createIntent, { purpose: { kind: "wallet_topup" }, amount: 5, currency: "PKR", requestKey: "quote2" });
    const second = await f.actor.mutation(internal.payments.startMockSimulation, { intentId: secondIntent.intentId, requestKey: "attempt2", scenario: "success" });
    await f.t.run(async (ctx) => {
      const other = await ctx.db.get(second.attemptId);
      await ctx.db.patch(first.attemptId, { mockJobId: other!.mockJobId });
    });
    const before = await f.state();
    await expect(operation === "start" ? f.start() : f.actor.mutation(internal.payments.cancelMockSimulation, { intentId: f.intent.intentId })).rejects.toThrow("schedule identity");
    expect(await f.state()).toEqual(before);
  });

  test("eight starts coalesce and scheduled success applies one exact-cent credit", async () => {
    const f = await fixture();
    const starts = await Promise.all(Array.from({ length: 8 }, f.start));
    expect(new Set(starts.map((s) => s.attemptId)).size).toBe(1);
    let s = await f.state();
    expect(s.jobs).toHaveLength(1);
    expect(s.events.filter((e) => e.kind === "simulation_started")).toHaveLength(1);
    expect(s.receipts).toHaveLength(0);
    await f.tick(499);
    expect((await f.state()).user?.walletBalance).toBe(12.34);
    await f.tick(2);
    s = await f.state();
    expect(s.receipts).toHaveLength(1);
    expect(s.receipts[0].applicationState).toBe("applied");
    expect(s.ledger).toHaveLength(1);
    expect(s.user?.walletBalance).toBe(22.35);
    expect(s.events.filter((e) => e.kind === "receipt_applied")).toHaveLength(1);
    expect(await f.actor.query(api.payments.getStatus, { intentId: f.intent.intentId })).toMatchObject({ payment: { successful: true, simulation: true } });
    const before = await f.state();
    await f.start();
    expect(await f.state()).toEqual(before);
  });

  test.each(["failure", "expired"] as const)("%s terminates once without a receipt or wallet effect", async (scenario) => {
    const f = await fixture(scenario);
    await f.start();
    await f.tick(501);
    const s = await f.state();
    const expected = scenario === "failure" ? "failed" : "expired";
    expect(s.attempts[0].status).toBe(expected);
    expect(s.receipts).toHaveLength(0);
    expect(s.ledger).toHaveLength(0);
    expect(s.user?.walletBalance).toBe(12.34);
    expect(s.events.filter((e) => e.kind === "simulation_finished")).toHaveLength(1);
    await f.start();
    expect(await f.state()).toEqual(s);
  });

  test("pending uses one expiry job and duplicate completion cannot add polling jobs", async () => {
    const f = await fixture("pending");
    const a = await f.start();
    await f.tick(501);
    const before = await f.state();
    expect(before.attempts[0]).toMatchObject({ status: "pending", mockPhase: "expire" });
    expect(before.jobs).toHaveLength(2);
    await Promise.all(Array.from({ length: 8 }, () => f.t.mutation(internal.payments.runMockSimulation, { attemptId: a.attemptId, generation: 1, phase: "complete" })));
    expect(await f.state()).toEqual(before);
    await f.tick(9498);
    expect((await f.state()).attempts[0].status).toBe("pending");
    await f.tick(2);
    const s = await f.state();
    expect(s.attempts[0].status).toBe("expired");
    expect(s.receipts).toHaveLength(0);
    expect(s.jobs).toHaveLength(2);
  });

  test("owner cancellation before worker prevents credit and stale worker is inert", async () => {
    const f = await fixture();
    const a = await f.start();
    await f.actor.mutation(internal.payments.cancelMockSimulation, { intentId: f.intent.intentId });
    const before = await f.state();
    await f.actor.mutation(internal.payments.cancelMockSimulation, { intentId: f.intent.intentId });
    expect(await f.t.mutation(internal.payments.runMockSimulation, { attemptId: a.attemptId, generation: 1, phase: "complete" })).toBe("ignored");
    await f.tick(11000);
    expect(await f.state()).toEqual(before);
    expect(before.attempts[0].status).toBe("cancelled");
    expect(before.receipts).toHaveLength(0);
  });

  test("received or applied payment cannot be discarded by cancellation", async () => {
    const f = await fixture();
    const a = await f.start();
    await f.t.mutation(internal.payments.recordMockReceipt, { attemptId: a.attemptId });
    const before = await f.state();
    expect(await f.actor.mutation(internal.payments.cancelMockSimulation, { intentId: f.intent.intentId })).toMatchObject({ status: "paid" });
    expect(await f.state()).toEqual(before);
  });

  test.each(["scenario", "key", "anonymous", "foreign"] as const)("%s conflict cannot alter a running attempt", async (kind) => {
    const f = await fixture();
    await f.start();
    const before = await f.state();
    const actor = kind === "anonymous" ? f.t : kind === "foreign" ? f.t.withIdentity({ subject: "foreign" }) : f.actor;
    await expect(actor.mutation(internal.payments.startMockSimulation, { ...f.args,
      ...(kind === "scenario" ? { scenario: "failure" as const } : {}), ...(kind === "key" ? { requestKey: "other" } : {}) })).rejects.toThrow();
    expect(await f.state()).toEqual(before);
  });

  test("disabled worker writes nothing and explicit recovery retains original deadline", async () => {
    const f = await fixture();
    await f.start();
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    await f.tick(501);
    let s = await f.state();
    expect(s.attempts[0].status).toBe("pending");
    expect(s.receipts).toHaveLength(0);
    const deadline = s.attempts[0].mockDeadline;
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "1");
    await f.start();
    expect((await f.state()).attempts[0]).toMatchObject({ mockGeneration: 2, mockRecoveryCount: 1, mockDeadline: deadline });
    await f.tick(501);
    s = await f.state();
    expect(s.user?.walletBalance).toBe(22.35);
    expect(s.ledger).toHaveLength(1);
  });

  test("expired disabled attempt cannot acquire a fresh prompt deadline", async () => {
    const f = await fixture();
    await f.start();
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
    await f.tick(11000);
    vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "1");
    expect(await f.start()).toMatchObject({ status: "expired" });
    expect((await f.state()).receipts).toHaveLength(0);
  });

  test("stale generation and wrong phase cannot mutate or schedule", async () => {
    const f = await fixture();
    const a = await f.start();
    const before = await f.state();
    for (const args of [{ generation: 0, phase: "complete" as const }, { generation: 1, phase: "expire" as const }]) {
      expect(await f.t.mutation(internal.payments.runMockSimulation, { attemptId: a.attemptId, ...args })).toBe("ignored");
    }
    expect(await f.state()).toEqual(before);
  });

  test("failed application preserves received funds and recovery after deadline credits once", async () => {
    const f = await fixture();
    await f.start();
    await f.t.run((ctx) => ctx.db.patch(f.userId, { walletBalance: -1 }));
    await f.tick(501);
    let s = await f.state();
    expect(s.receipts).toHaveLength(1);
    expect(s.receipts[0].applicationState).toBe("pending");
    expect(s.attempts[0].status).toBe("paid");
    expect(s.jobs.some((j) => j.state.kind === "failed")).toBe(true);
    expect(s.ledger).toHaveLength(0);
    expect(await f.actor.query(api.payments.getStatus, { intentId: f.intent.intentId })).toMatchObject({ payment: { successful: false, applicationState: "pending" } });
    await f.tick(11000);
    await f.t.run((ctx) => ctx.db.patch(f.userId, { walletBalance: 12.34 }));
    await f.start();
    await f.tick(1);
    s = await f.state();
    expect(s.receipts[0].applicationState).toBe("applied");
    expect(s.user?.walletBalance).toBe(22.35);
    expect(s.ledger).toHaveLength(1);
  });

  test("two recoveries bound repeatedly disabled worker scheduling", async () => {
    const f = await fixture();
    await f.start();
    for (let i = 0; i < 3; i++) {
      vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "0");
      await f.tick(501);
      vi.stubEnv("MATCHHAI_PAYMENT_MOCK_ENABLED", "1");
      if (i < 2) await f.start();
    }
    const before = await f.state();
    await expect(f.start()).rejects.toThrow("recovery budget");
    expect(await f.state()).toEqual(before);
    expect(before.attempts[0]).toMatchObject({ mockGeneration: 3, mockRecoveryCount: 2 });
    expect(before.jobs).toHaveLength(3);
    expect(before.receipts).toHaveLength(0);
  });

  test("KYC revocation after scheduling does not erase the received synthetic liability", async () => {
    const f = await fixture();
    await f.start();
    await f.t.run((ctx) => ctx.db.patch(f.userId, { kycVerificationStatus: "rejected" }));
    await f.tick(501);
    const s = await f.state();
    expect(s.user?.walletBalance).toBe(22.35);
    expect(s.ledger).toHaveLength(1);
    expect(s.receipts[0].applicationState).toBe("applied");
  });

  test("KYC revocation before initiation cannot schedule an attempt", async () => {
    const f = await fixture();
    await f.t.run((ctx) => ctx.db.patch(f.userId, { kycVerificationStatus: "rejected" }));
    const before = await f.state();
    await expect(f.start()).rejects.toThrow();
    expect(await f.state()).toEqual(before);
  });
});
