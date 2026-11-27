import { convexTest } from "convex-test";
import type { FunctionReturnType } from "convex/server";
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

type Page = FunctionReturnType<typeof api.zoneWallet.listCompleteTransactionsPage>;
const txn = (userId: any, createdAt: number, branchId = "b1") => ({ userId, createdAt, amount: 0.29, type: "deposit" as const,
  status: "completed" as const, metadata: { source: "matchroom_completion_payout", branchId } });

test("branch paging traverses over500 unrelated records to find an older payout without partial-history claims", async () => {
  const { t, actor, owner } = await fixture();
  const expected = await t.run(async ctx => {
    const old = await ctx.db.insert("walletTransactions", txn(owner, 1));
    for (let i = 0; i < 505; i++) await ctx.db.insert("walletTransactions", txn(owner, i + 2, "b2"));
    return old;
  });
  let cursor: string | null = null;
  const seen: string[] = [];
  let done = false;
  for (let i = 0; i < 140; i++) {
    const result: Page = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { branchId: "b1", paginationOpts: { numItems: 20, cursor } });
    if (i === 0) { expect(result.page).toEqual([]); expect(result.isDone).toBe(false); }
    seen.push(...result.page.map(row => row._id));
    if (result.isDone) { done = true; break; }
    expect(result.continueCursor).not.toBe(cursor); cursor = result.continueCursor;
  }
  expect(done).toBe(true); expect(seen).toEqual([expected]);
});

test("hard read overrides retain native split metadata and stitch pinned ranges", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 8; i++) await ctx.db.insert("walletTransactions", txn(owner, i)); });
  const first = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 50, cursor: null, maximumRowsRead: 1000, maximumBytesRead: 1000000000 } });
  expect(first.page).toHaveLength(4); expect(first.pageStatus).toBe("SplitRequired"); expect(first.splitCursor).toBeTruthy();
  const left = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: null, endCursor: first.splitCursor } });
  const right = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: first.splitCursor!, endCursor: first.continueCursor } });
  expect(left.pageStatus).not.toBe("SplitRequired"); expect(right.pageStatus).not.toBe("SplitRequired");
  expect([...left.page, ...right.page].map(row => row._id)).toEqual(first.page.map(row => row._id));
});

test("equal timestamps and mixed branch categories traverse without omissions or duplicate IDs", async () => {
  const { t, actor, owner } = await fixture();
  const expected = await t.run(async ctx => {
    const result = [];
    for (let i = 0; i < 21; i++) result.push(await ctx.db.insert("walletTransactions", txn(owner, 100)));
    await ctx.db.insert("walletTransactions", { ...txn(owner, 100), type: "refund" });
    return result;
  });
  const seen: string[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 10; i++) {
    const result: Page = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { branchId: "b1", paginationOpts: { numItems: 20, cursor } });
    seen.push(...result.page.map(row => row._id)); if (result.isDone) break; cursor = result.continueCursor;
  }
  expect(seen).toHaveLength(21); expect(new Set(seen)).toEqual(new Set(expected));
});

test("legacy room, confirmed-branch and request allocation links retain branch history without raw fields", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (const mode of ["room", "confirmed", "request"]) {
      const roomId = await ctx.db.insert("matchrooms", { ...room(owner, "paid"), branchId: mode === "room" ? "b1" : undefined,
        confirmedBranchId: mode === "confirmed" ? "b1" : undefined });
      if (mode === "request") await ctx.db.insert("bookingRequests", { userId: owner, gameKey: "tekken8", status: "accepted", playerCount: 1,
        matchroomId: roomId, allocatedBranchId: "b1", createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("walletTransactions", { ...txn(owner, 10), metadata: { source: "matchroom_completion_payout", matchroomId: roomId,
        authToken: "synthetic-secret", accountNumberFull: "synthetic-bank", rawPayload: { secret: "synthetic-private" } } });
    }
  });
  const result = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { branchId: "b1", paginationOpts: { numItems: 20, cursor: null } });
  expect(result.page).toHaveLength(3); expect(result.page.every(row => row.branchId === "b1" && row.branchName === "Main")).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/synthetic-secret|synthetic-bank|synthetic-private|rawPayload|accountNumberFull/);
});

test("large source documents split into bounded child pages that can finish", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 4; i++) await ctx.db.insert("walletTransactions", { ...txn(owner, i),
    metadata: { source: "matchroom_completion_payout", branchId: "b1", rawPayload: "x".repeat(700000) } }); });
  const first = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: null } });
  expect(first.page.length).toBeLessThanOrEqual(3); expect(first.pageStatus).toBe("SplitRequired");
  const left = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: null, endCursor: first.splitCursor } });
  const right = await actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: first.splitCursor!, endCursor: first.continueCursor } });
  expect(left.pageStatus).not.toBe("SplitRequired"); expect(right.pageStatus).not.toBe("SplitRequired");
  expect([...left.page, ...right.page].map(row => row._id)).toEqual(first.page.map(row => row._id));
  expect(JSON.stringify(first)).not.toContain("rawPayload");
});

test("legacy numeric branch cursors remain compatible", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 3; i++) await ctx.db.insert("walletTransactions", txn(owner, i)); });
  const first = await actor.query(api.zoneWallet.listTransactionsPage, { branchId: "b1", paginationOpts: { numItems: 1, cursor: null } });
  expect(first.continueCursor).toBe("1");
  const second = await actor.query(api.zoneWallet.listTransactionsPage, { branchId: "b1", paginationOpts: { numItems: 1, cursor: first.continueCursor } });
  expect(second.page[0]._id).not.toBe(first.page[0]._id); expect(second.continueCursor).toBe("2");
});

test("authentication, branch validation and owner isolation apply before history reads", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    const other = await ctx.db.insert("users", { authId: "other-history", email: "other@example.test", fullName: "Other", username: "other-history",
      usernameLower: "other-history", accountType: "player", isOnline: false, createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("walletTransactions", txn(other, 1));
  });
  const args = { paginationOpts: { numItems: 20, cursor: null } };
  expect((await actor.query(api.zoneWallet.listCompleteTransactionsPage, args)).page).toEqual([]);
  await expect(t.query(api.zoneWallet.listCompleteTransactionsPage, args)).rejects.toThrow();
  await expect(actor.query(api.zoneWallet.listCompleteTransactionsPage, { ...args, branchId: "foreign-branch" })).rejects.toThrow("Branch not found");
  expect(await t.withIdentity({ subject: "other-history" }).query(api.zoneWallet.listCompleteTransactionsPage, args)).toMatchObject({ page: [], isDone: true });
  expect((await t.run(ctx => ctx.db.get(owner)))?.walletBalance).toBe(100);
});

test.each([0, 51, 0.1, NaN, Infinity])("invalid page size %s rejects", async numItems => {
  const { actor } = await fixture();
  await expect(actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems, cursor: null } })).rejects.toThrow("Invalid venue history page size");
});

test.each(["amount", "time"] as const)("historical %s anomaly refuses a fabricated display without writes", async field => {
  const { t, actor, owner } = await fixture();
  const id = await t.run(ctx => ctx.db.insert("walletTransactions", { ...txn(owner, field === "time" ? NaN : 1), amount: field === "amount" ? 0.001 : 1 }));
  const before = await t.run(ctx => ctx.db.get(id));
  await expect(actor.query(api.zoneWallet.listCompleteTransactionsPage, { paginationOpts: { numItems: 20, cursor: null } })).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.get(id))).toEqual(before);
});
