import { convexTest } from "convex-test";
import type { FunctionReturnType } from "convex/server";
import { beforeAll, describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  const [owner, other] = await t.run(async ctx => Promise.all(["history-owner", "history-other"].map(authId => ctx.db.insert("users", {
    authId, email: `${authId}@example.test`, fullName: authId, username: authId, usernameLower: authId,
    accountType: "player", isOnline: false, walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
  }))));
  return { t, owner, other, actor: t.withIdentity({ subject: "history-owner" }) };
}
const payment = (userId: any, orderRefNum: string, createdAt: number) => ({ userId, orderRefNum, createdAt, updatedAt: createdAt,
  provider: "easypaisa" as const, kind: "wallet_topup" as const, status: "paid" as const, amount: 10, currency: "PKR" });
const wallet = (userId: any, createdAt: number, reference?: string) => ({ userId, createdAt, reference,
  type: "deposit" as const, status: "completed" as const, amount: 10 });

describe("complete traversal of over 500 records per source with timestamp ties", () => {
  let state: Awaited<ReturnType<typeof fixture>>;
  let ids: string[];
  const seen: string[] = [];
  let cursor: string | null = null;
  let firstPage: FunctionReturnType<typeof api.wallet.listCompleteHistoryPage>;
  beforeAll(async () => {
    state = await fixture();
    ids = await state.t.run(async ctx => {
      const result: string[] = [];
      for (let i = 0; i < 505; i++) {
        result.push(`wallet:${await ctx.db.insert("walletTransactions", wallet(state.owner, 100))}`);
        result.push(`payment:${await ctx.db.insert("paymentTransactions", payment(state.owner, `history-${i}`, 100))}`);
      }
      await ctx.db.insert("walletTransactions", wallet(state.other, 101));
      await ctx.db.insert("paymentTransactions", { ...payment(state.owner, "mock-hidden", 102), provider: "mock" });
      return result;
    });
    firstPage = await state.actor.query(api.wallet.listCompleteHistoryPage, { userId: state.owner, cursor, limit: 50 });
    seen.push(...firstPage.page.map(row => row.id));
    cursor = firstPage.continueCursor;
  });
  test("starts traversal with one bounded page", async () => {
    expect(firstPage.page.length).toBeGreaterThan(0);
    expect(firstPage.page.length).toBeLessThanOrEqual(6);
    expect(new Set(seen).size).toBe(seen.length);
    expect(firstPage.isDone).toBe(false);
    expect(firstPage.continueCursor).not.toBeNull();
  });
  test.each([60, 120, 180, 252, 504, 756, 1010])("traverses through record %s without duplicates or omissions", async target => {
    while (seen.length < target) {
      const result = await state.actor.query(api.wallet.listCompleteHistoryPage, { userId: state.owner, cursor, limit: 50 });
      expect(result.page.length).toBeLessThanOrEqual(6);
      seen.push(...result.page.map(row => row.id));
      if (result.isDone) { expect(result.continueCursor).toBeNull(); break; }
      expect(result.continueCursor).not.toBe(cursor);
      cursor = result.continueCursor;
    }
    expect(seen.length).toBeGreaterThanOrEqual(target);
    expect(new Set(seen).size).toBe(seen.length);
    if (target === 1010) { expect(seen).toHaveLength(1010); expect(new Set(seen)).toEqual(new Set(ids)); }
  });
});

test("linked payment enrichment and suppression work across distant pages with owner/provider isolation", async () => {
  const { t, actor, owner, other } = await fixture();
  const [ledgerId, attemptId] = await t.run(async ctx => {
    const ledger = await ctx.db.insert("walletTransactions", wallet(owner, 200, "easypaisa:linked"));
    const attempt = await ctx.db.insert("paymentTransactions", { ...payment(owner, "linked", 1), providerReference: "safe-reference", lastError: "secret-error", authToken: "secret-token" });
    await ctx.db.insert("paymentTransactions", { ...payment(other, "linked", 300), providerReference: "foreign-reference" });
    await ctx.db.insert("walletTransactions", wallet(other, 300, "easypaisa:standalone"));
    await ctx.db.insert("paymentTransactions", payment(owner, "standalone", 150));
    for (let i = 0; i < 12; i++) await ctx.db.insert("walletTransactions", wallet(owner, 100 + i));
    return [ledger, attempt];
  });
  const rows: any[] = [];
  let cursor: string | null = null;
  do {
    const result: FunctionReturnType<typeof api.wallet.listCompleteHistoryPage> = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, cursor, limit: 2 });
    rows.push(...result.page); cursor = result.continueCursor;
  } while (cursor);
  expect(rows).toHaveLength(14);
  expect(rows[0]).toMatchObject({ id: `wallet:${ledgerId}`, support: { paymentTransactionId: attemptId, providerReference: "safe-reference", lastError: "payment_sync_issue" } });
  expect(rows.some(row => row.id === `payment:${attemptId}`)).toBe(false);
  expect(rows.some(row => row.reference === "standalone")).toBe(true);
  expect(JSON.stringify(rows)).not.toMatch(/secret-|foreign-reference/);
});

test("sparse filters produce an advancing empty page and eventually find older matching rows", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    await ctx.db.insert("walletTransactions", { ...wallet(owner, 1), type: "refund", amount: 600 });
    for (let i = 0; i < 13; i++) await ctx.db.insert("walletTransactions", wallet(owner, 10 + i));
  });
  const filters = { type: "refund", status: "successful", amountRange: "500_2000" };
  const first = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, filters });
  expect(first.page).toEqual([]); expect(first.isDone).toBe(false);
  let cursor = first.continueCursor;
  const rows: any[] = [];
  for (let i = 0; cursor && i < 5; i++) {
    const result: FunctionReturnType<typeof api.wallet.listCompleteHistoryPage> = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, filters, cursor });
    rows.push(...result.page); cursor = result.continueCursor;
  }
  expect(cursor).toBeNull(); expect(rows).toHaveLength(1); expect(rows[0].kind).toBe("refund");
});

test("cursors reject malformed keys, other owners and changed filters; authentication is mandatory", async () => {
  const { t, actor, owner, other } = await fixture();
  await t.run(async ctx => { for (let i = 0; i < 8; i++) await ctx.db.insert("walletTransactions", wallet(owner, i)); });
  const first = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner });
  const saved = JSON.parse(first.continueCursor!);
  for (const cursor of ["2", "{}", "x".repeat(2049), JSON.stringify({ ...saved, owner: other }),
    JSON.stringify({ ...saved, key: "[]" }), JSON.stringify({ ...saved, key: '[1,2,"not-an-id"]' })]) {
    await expect(actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, cursor })).rejects.toThrow("Invalid history cursor");
  }
  await expect(actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, cursor: first.continueCursor, filters: { type: "refund" } })).rejects.toThrow("Invalid history cursor");
  await expect(actor.query(api.wallet.listCompleteHistoryPage, { userId: other })).rejects.toThrow();
  await expect(t.query(api.wallet.listCompleteHistoryPage, { userId: owner })).rejects.toThrow();
});

test.each([0, -1, 51, 0.5, NaN, Infinity])("invalid page size %s rejects without writes", async limit => {
  const { t, actor, owner } = await fixture();
  const before = await t.run(ctx => ctx.db.get(owner));
  await expect(actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, limit })).rejects.toThrow("Invalid history page size");
  expect(await t.run(ctx => ctx.db.get(owner))).toEqual(before);
});

test("large legacy payloads yield short pages without exposing raw payloads", async () => {
  const { t, actor, owner } = await fixture();
  await t.run(async ctx => {
    for (let i = 0; i < 8; i++) await ctx.db.insert("paymentTransactions", { ...payment(owner, `large-${i}`, i), providerPayload: { raw: "x".repeat(700000) } });
  });
  const first = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner });
  expect(first.page).toHaveLength(2); expect(first.isDone).toBe(false);
  expect(JSON.stringify(first)).not.toContain("raw");
  const second = await actor.query(api.wallet.listCompleteHistoryPage, { userId: owner, cursor: first.continueCursor });
  expect(second.page[0].id).not.toBe(first.page[0].id);
});
