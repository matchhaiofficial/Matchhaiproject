import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "legacy-evidence-owner", email: "evidence@example.test", fullName: "Synthetic Player", username: "evidence_player", usernameLower: "evidence_player",
    accountType: "player", isOnline: false, walletBalance: 0, createdAt: 1, updatedAt: 1,
  }));
  const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
    provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 100, currency: "PKR", orderRefNum: "synthetic-evidence-order",
    checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1,
  }));
  const response = { responseCode: "0000", responseDesc: "SUCCESS", transactionStatus: "SUCCESS", transactionId: "synthetic-evidence-receipt", orderRefNumber: "synthetic-evidence-order", amount: 100, currency: "PKR" };
  const update = (body: Record<string, unknown> = response) => ({
    orderRefNum: "synthetic-evidence-order", source: "inquiry" as const,
    snapshot: { ...response, rawPayload: { rest: { inquiry: { httpStatus: 200, ok: true, response: body } } } },
  });
  const financialState = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), ledger: await ctx.db.query("walletTransactions").take(20) }));
  return { t, userId, paymentId, response, update, financialState };
}

describe("legacy provider evidence boundaries", () => {
  test.each(["amount", "currency", "orderRefNumber", "transactionId", "transactionStatus"])("expected snapshot fields cannot replace missing response %s", async (field) => {
    const { t, response, update, financialState, paymentId } = await fixture();
    const body: Record<string, unknown> = { ...response };
    delete body[field];
    const before = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update(body));
    expect(await financialState()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.get(paymentId))).toMatchObject({ status: "pending" });
  });

  test("nested request or inbound callback facts cannot stand in for the inquiry response", async () => {
    const { t, response, update, financialState } = await fixture();
    const before = await financialState();
    const args = update({ transactionStatus: "SUCCESS", responseCode: "0000" });
    args.snapshot.rawPayload = { rest: { inquiry: { httpStatus: 200, ok: true, response: { transactionStatus: "SUCCESS", responseCode: "0000", request: response, callback: response } } } };
    await t.mutation(internal.easypaisa.applyProviderUpdate, args);
    expect(await financialState()).toEqual(before);
  });

  test.each([{ amount: 99 }, { amount: 100.001 }, { currency: "USD" }, { orderRefNumber: "different-order" }, { transactionStatus: "PENDING" }])("contradictory response facts cannot be overridden by expected snapshot: %j", async (change) => {
    const { t, response, update, financialState } = await fixture();
    const before = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update({ ...response, ...change }));
    expect(await financialState()).toEqual(before);
  });

  test("unsuccessful HTTP response cannot authorize credit", async () => {
    const { t, update, financialState } = await fixture();
    const args = update();
    args.snapshot.rawPayload.rest.inquiry.httpStatus = 500;
    args.snapshot.rawPayload.rest.inquiry.ok = false;
    const before = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, args);
    expect(await financialState()).toEqual(before);
  });

  test("complete synthetic inquiry facts credit once on exact replay", async () => {
    const { t, update, financialState } = await fixture();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update());
    const first = await financialState();
    expect(first.user?.walletBalance).toBe(100);
    expect(first.ledger).toHaveLength(1);
    await t.mutation(internal.easypaisa.applyProviderUpdate, update());
    expect(await financialState()).toEqual(first);
  });

  test("one provider receipt cannot credit two different orders", async () => {
    const { t, paymentId, response, update, financialState } = await fixture();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update());
    await t.run(async (ctx) => {
      const original = await ctx.db.get(paymentId);
      if (!original) throw new Error("Missing synthetic payment");
      const { _id, _creationTime, processedAt, providerReference, providerPayload, ...copy } = original;
      await ctx.db.insert("paymentTransactions", { ...copy, status: "pending", orderRefNum: "synthetic-second-order", checkoutToken: "synthetic-second-token" });
    });
    const first = await financialState();
    const second = update({ ...response, orderRefNumber: "synthetic-second-order" });
    second.orderRefNum = "synthetic-second-order";
    second.snapshot.orderRefNumber = "synthetic-second-order";
    await t.mutation(internal.easypaisa.applyProviderUpdate, second);
    expect(await financialState()).toEqual(first);
  });

  test("a paid order cannot silently replace its original receipt identity", async () => {
    const { t, paymentId, response, update, financialState } = await fixture();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update());
    const first = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update({ ...response, transactionId: "different-receipt" }));
    expect(await financialState()).toEqual(first);
    expect(await t.run((ctx) => ctx.db.get(paymentId))).toMatchObject({ providerReference: "synthetic-evidence-receipt" });
  });

  test.each(["initiate", "ipn", "hosted_finalize"] as const)("%s status is a hint and cannot replace an inquiry", async (source) => {
    const { t, update, financialState } = await fixture();
    const before = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, { ...update(), source });
    expect(await financialState()).toEqual(before);
  });

  test("concurrent cross-owner claims for one receipt produce one credit", async () => {
    const { t, paymentId, response, update } = await fixture();
    await t.run(async (ctx) => {
      const row = await ctx.db.get(paymentId);
      if (!row) throw new Error("Missing synthetic payment");
      const user = await ctx.db.get(row.userId);
      if (!user) throw new Error("Missing synthetic owner");
      const { _id: userId, _creationTime: userTime, ...profile } = user;
      const otherId = await ctx.db.insert("users", { ...profile, authId: "other-evidence-owner", username: "other_evidence", usernameLower: "other_evidence" });
      const { _id, _creationTime, ...copy } = row;
      await ctx.db.insert("paymentTransactions", { ...copy, userId: otherId, orderRefNum: "concurrent-second-order", checkoutToken: "synthetic-other-token" });
    });
    const second = update({ ...response, orderRefNumber: "concurrent-second-order" });
    second.orderRefNum = "concurrent-second-order";
    second.snapshot.orderRefNumber = "concurrent-second-order";
    await Promise.all([t.mutation(internal.easypaisa.applyProviderUpdate, update()), t.mutation(internal.easypaisa.applyProviderUpdate, second)]);
    const state = await t.run(async (ctx) => ({ users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(10) }));
    expect(state.users.reduce((sum, user) => sum + (user.walletBalance || 0), 0)).toBe(100);
    expect(state.ledger).toHaveLength(1);
  });

  test("later missing evidence preserves previously paid history and balance", async () => {
    const { t, update, paymentId, financialState } = await fixture();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update());
    const paid = await financialState();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update({ transactionStatus: "SUCCESS" }));
    expect(await financialState()).toEqual(paid);
    expect(await t.run((ctx) => ctx.db.get(paymentId))).toMatchObject({ status: "paid", providerReference: "synthetic-evidence-receipt" });
  });
});
