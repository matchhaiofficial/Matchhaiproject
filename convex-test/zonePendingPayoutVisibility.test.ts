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

test.each(["pending", undefined] as const)("old %s payout remains visible behind paid and unresolved history", async status => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    await ctx.db.insert("matchrooms", room(owner, status));
    for (let i = 0; i < 201; i++) {
      await ctx.db.insert("matchrooms", room(owner, "paid"));
      await ctx.db.insert("matchrooms", room(owner, "pending", false));
      await ctx.db.insert("matchrooms", room("foreign-zone", "pending"));
    }
  });
  const summary = await actor.query(api.zoneWallet.getSummary, {});
  expect(summary).toMatchObject({ pendingEarningCount: 1, pendingEarnings: 18, nextPayoutEligibleAt: 1000, availableBalance: 100 });
});

test("overflow refuses a partial pending-liability total", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 201; i++) await ctx.db.insert("matchrooms", room(owner, i % 2 ? "pending" : undefined)); });
  await expect(actor.query(api.zoneWallet.getSummary, {})).rejects.toThrow("Pending venue payout history exceeds the review limit");
});

test("exact-boundary totals preserve pending plus legacy entries and branch scopes", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 200; i++) await ctx.db.insert("matchrooms", room(owner, i % 2 ? "pending" : undefined, true, i % 2 ? "b1" : "b2")); });
  expect(await actor.query(api.zoneWallet.getSummary, {})).toMatchObject({ pendingEarningCount: 200, pendingEarnings: 3600 });
  expect(await actor.query(api.zoneWallet.getSummary, { branchId: "b1" })).toMatchObject({ pendingEarningCount: 100, pendingEarnings: 1800 });
  expect(await actor.query(api.zoneWallet.getSummary, { branchId: "b2" })).toMatchObject({ pendingEarningCount: 100, pendingEarnings: 1800 });
  await expect(actor.query(api.zoneWallet.getSummary, { branchId: "foreign-branch" })).rejects.toThrow("Branch not found");
});

test("no payout candidate changes a wallet, ledger, room or entitlement during a summary read", async () => {
  const { t, actor, owner } = await fixture();
  const roomId = await t.run(ctx => ctx.db.insert("matchrooms", room(owner, "pending")));
  const snapshot = () => t.run(async ctx => ({ user: await ctx.db.get(owner), room: await ctx.db.get(roomId), ledger: await ctx.db.query("walletTransactions").take(10) }));
  const before = await snapshot();
  await actor.query(api.zoneWallet.getSummary, {});
  expect(await snapshot()).toEqual(before);
  await expect(t.query(api.zoneWallet.getSummary, {})).rejects.toThrow();
});
