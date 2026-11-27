import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  const owner = await t.run(async ctx => {
    const id = await ctx.db.insert("users", { authId: "pending-zone", email: "pending@example.test", fullName: "Pending owner",
      username: "pending-zone", usernameLower: "pending-zone", accountType: "zone", isOnline: false, walletBalance: 100,
      walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("zones", { ownerUid: id, name: "Pending zone", status: "active", games: ["tekken8"],
      branches: [{ id: "b1", name: "Main" }, { id: "b2", name: "Second" }], createdAt: 1, updatedAt: 1 });
    return id;
  });
  return { t, owner, actor: t.withIdentity({ subject: "pending-zone" }) };
}
function room(owner: string, status: "pending" | "paid" | undefined, resolved = true, branchId = "b1") {
  return { zoneOwnerUid: owner, branchId, hostUid: "synthetic-host", hostName: "Synthetic host", title: "Synthetic pending payout",
    game: "tekken8", status: "completed" as const, maxPlayers: 2, currentPlayers: 2, players: [], playerUids: [], slotsA: [], slotsB: [], pricing: { perPlayer: 10, currency: "PKR" },
    venuePayoutStatus: status, venuePayoutAmount: 18, venuePayoutEligibleAt: 1000,
    resultVerification: resolved ? { status: "resolved" as const, team1Captain: "a", team2Captain: "b", resolvedAt: 1 } : undefined,
    createdAt: 1, updatedAt: 1 };
}

test("venue summary sums actual cent amounts exactly without mutating financial state", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (const amount of [0.1, 0.2]) {
      await ctx.db.insert("matchrooms", { ...room(owner, "pending"), venuePayoutAmount: amount });
      for (const [type, status, source] of [
        ["deposit", "completed", "matchroom_completion_payout"],
        ["withdrawal", "completed", "zone_admin_withdrawal_request"],
        ["withdrawal", "pending", "zone_admin_withdrawal_request"],
      ] as const) await ctx.db.insert("walletTransactions", { userId: owner, type, status, amount, metadata: { source, branchId: "b1" }, createdAt: Date.now() });
    }
  });
  const before = await t.run(ctx => ctx.db.get(owner));
  expect(await actor.query(api.zoneWallet.getSummary, {})).toMatchObject({ availableBalance: 100, pendingEarnings: 0.3, pendingBalance: 0.3,
    totalEarned: 0.3, totalWithdrawn: 0.3, todayEarned: 0.3, weekEarned: 0.3, monthEarned: 0.3 });
  expect(await t.run(ctx => ctx.db.get(owner))).toEqual(before);
});

test.each([NaN, Infinity, -Infinity, -1, 0.001, Number.MAX_SAFE_INTEGER])("invalid historical payout amount %s requires review without writes", async amount => {
  const { t, actor, owner } = await fixture();
  const id = await t.run(ctx => ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", status: "completed", amount,
    metadata: { source: "matchroom_completion_payout" }, createdAt: Date.now() }));
  const before = await t.run(ctx => ctx.db.get(id));
  await expect(actor.query(api.zoneWallet.getSummary, {})).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.get(id))).toEqual(before);
});

test.each([NaN, Infinity, -1, 0.001, Number.MAX_SAFE_INTEGER])("invalid available balance %s requires review", async walletBalance => {
  const { t, actor, owner } = await fixture();
  await t.run(ctx => ctx.db.patch(owner, { walletBalance }));
  await expect(actor.query(api.zoneWallet.getSummary, {})).rejects.toThrow();
  expect((await t.run(ctx => ctx.db.get(owner)))?.walletBalance).toBe(walletBalance);
});

test("aggregate safe-cent overflow rejects even when individual rows are valid", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (let i = 0; i < 4; i++) await ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", status: "completed",
      amount: 30000000000000, metadata: { source: "matchroom_completion_payout" }, createdAt: Date.now() });
  });
  await expect(actor.query(api.zoneWallet.getSummary, {})).rejects.toThrow();
});

test("the next clearing time matches the existing resolvedAt-based legacy eligibility", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(ctx => ctx.db.insert("matchrooms", { ...room(owner, undefined), venuePayoutEligibleAt: undefined,
    resultVerification: { status: "resolved", team1Captain: "a", team2Captain: "b", resolvedAt: 123 } }));
  expect(await actor.query(api.zoneWallet.getSummary, {})).toMatchObject({ pendingEarningCount: 1, pendingEarnings: 18,
    nextPayoutEligibleAt: 123 + 24 * 60 * 60 * 1000 });
});


test("a safe integer sum that cannot round-trip exact numeric cents requires review", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (const amount of [90071992547409.89, 0.01]) await ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", status: "completed",
      amount, metadata: { source: "matchroom_completion_payout" }, createdAt: Date.now() });
  });
  await expect(actor.query(api.zoneWallet.getSummary, {})).rejects.toThrow("preserve exact cents");
});

test("zero balances and zero-valued compatible historical rows remain readable", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    await ctx.db.patch(owner, { walletBalance: 0 });
    await ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", status: "completed", amount: 0,
      metadata: { source: "matchroom_completion_payout" }, createdAt: Date.now() });
  });
  expect(await actor.query(api.zoneWallet.getSummary, {})).toMatchObject({ availableBalance: 0, totalEarned: 0, transactionCount: 1 });
});

test("selected branch totals exclude other branches and unrelated ledger categories", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (const [amount, branchId, source] of [[0.29, "b1", "matchroom_completion_payout"], [10, "b2", "matchroom_completion_payout"],
      [0.001, "b1", "unrelated-category"]] as const) await ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", status: "completed", amount,
        metadata: { source, branchId }, createdAt: Date.now() });
  });
  expect(await actor.query(api.zoneWallet.getSummary, { branchId: "b1" })).toMatchObject({ totalEarned: 0.29, transactionCount: 1 });
  expect(await actor.query(api.zoneWallet.getSummary, {})).toMatchObject({ totalEarned: 10.29, transactionCount: 3 });
});
