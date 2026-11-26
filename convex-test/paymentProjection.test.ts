import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const PRIVATE_MARKER = "synthetic-private-value-do-not-project";

async function fixture() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "projection-owner", email: "projection@example.test", fullName: "Synthetic Player",
    username: "projection_owner", usernameLower: "projection_owner", accountType: "player",
    isOnline: false, createdAt: 1, updatedAt: 1,
  }));
  const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
    provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 100, currency: "PKR",
    orderRefNum: "synthetic-projection-order", checkoutToken: PRIVATE_MARKER, authToken: PRIVATE_MARKER,
    appReturnUrl: "matchhai://wallet", providerStatus: PRIVATE_MARKER, providerDescription: PRIVATE_MARKER,
    lastError: PRIVATE_MARKER, providerPayload: {
      authorization: PRIVATE_MARKER,
      rest: { initiate: { actionRequired: PRIVATE_MARKER, request: { transactionType: PRIVATE_MARKER } } },
      teamChallengeHold: { status: PRIVATE_MARKER },
    }, createdAt: 1, updatedAt: 1,
  }));
  return { t, userId, paymentId, actor: t.withIdentity({ subject: "projection-owner" }) };
}

describe("customer payment projections", () => {
  test.each(["transactions", "history", "page"])("%s explicitly identifies simulated wallet credit", async (surface) => {
    const { t, userId, actor } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", { userId, type: "deposit", amount: 1, status: "completed",
      reference: "synthetic-visible-credit", createdAt: 2, metadata: { provider: "mock", environment: "synthetic", verification: "synthetic", rawPayload: PRIVATE_MARKER } }));
    const rows = surface === "transactions" ? await actor.query(api.wallet.listTransactions, { userId })
      : surface === "history" ? await actor.query(api.wallet.listHistory, { userId })
      : (await actor.query(api.wallet.listHistoryPage, { userId })).page;
    const row = rows.find((entry) => entry.reference === "synthetic-visible-credit");
    expect(row).toMatchObject(surface === "transactions"
      ? { metadata: { provider: "mock", environment: "synthetic", verification: "synthetic" } }
      : { provider: "mock", title: "Simulated wallet top-up", subtitle: "Test funds" });
    expect(JSON.stringify(row)).not.toContain(PRIVATE_MARKER);
  });

  test("wallet transaction DTO omits arbitrary metadata and full banking details", async () => {
    const { t, userId, actor } = await fixture();
    await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId, type: "withdrawal", amount: 10, status: "pending", reference: "synthetic-withdrawal", createdAt: 1,
      metadata: { source: "zone_admin_withdrawal_request", bankName: "Synthetic Bank", accountNumberMasked: "****1234",
        accountNumberFull: PRIVATE_MARKER, authToken: PRIVATE_MARKER, rawPayload: { private: PRIVATE_MARKER }, matchroomId: "synthetic-room" },
    }));
    const rows = await actor.query(api.wallet.listTransactions, { userId });
    expect(rows[0]).toMatchObject({ amount: 10, metadata: { bankName: "Synthetic Bank", accountNumberMasked: "****1234" } });
    expect(JSON.stringify(rows)).not.toContain(PRIVATE_MARKER);
    expect(rows[0].metadata).not.toHaveProperty("authToken");
    expect(rows[0].metadata).not.toHaveProperty("rawPayload");
  });

  test.each([true, false])("both wallet history endpoints omit raw context (linked wallet row: %s)", async (linked) => {
    const { t, userId, paymentId, actor } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(paymentId, { paymentMethod: PRIVATE_MARKER, providerPayload: { checkoutContext: { checkoutPhoneMasked: PRIVATE_MARKER, phoneSource: PRIVATE_MARKER } } });
      if (linked) await ctx.db.insert("walletTransactions", {
        userId, type: "deposit", amount: 100, status: "completed", reference: "easypaisa:synthetic-projection-order", createdAt: 1,
        metadata: { provider: PRIVATE_MARKER, sourceLabel: PRIVATE_MARKER, paymentMethod: PRIVATE_MARKER },
      });
    });
    const history = await actor.query(api.wallet.listHistory, { userId });
    const page = await actor.query(api.wallet.listHistoryPage, { userId });
    expect(JSON.stringify(history)).not.toContain(PRIVATE_MARKER);
    expect(JSON.stringify(page)).not.toContain(PRIVATE_MARKER);
    expect(history[0].support).toMatchObject({ orderRefNum: "synthetic-projection-order", lastError: "payment_sync_issue", checkoutPhoneMasked: null, phoneSource: null });
  });

  test("valid masked phone and checkout source remain available in history", async () => {
    const { t, userId, paymentId, actor } = await fixture();
    await t.run((ctx) => ctx.db.patch(paymentId, { paymentMethod: "MA", lastError: undefined,
      providerPayload: { checkoutContext: { checkoutPhoneMasked: "92********12", phoneSource: "checkout_override" } },
    }));
    const history = await actor.query(api.wallet.listHistory, { userId });
    expect(history[0].support).toMatchObject({ paymentMethod: "MA", checkoutPhoneMasked: "92********12", phoneSource: "checkout_override", lastError: null });
  });

  test("legacy array history refuses oversized history instead of silently returning a partial ledger", async () => {
    const { t, userId, actor } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 501; i++) await ctx.db.insert("walletTransactions", {
        userId, type: "deposit", amount: 1, status: "completed", reference: `synthetic-history-${i}`, createdAt: i,
      });
    });
    await expect(actor.query(api.wallet.listHistory, { userId })).rejects.toThrow(/page/i);
    const page = await actor.query(api.wallet.listHistoryPage, { userId });
    expect(page.truncated).toBe(true);
    expect(page.page).toHaveLength(20);
    expect(await t.run((ctx) => ctx.db.get(userId))).not.toHaveProperty("walletBalance");
  });

  test("history returns only customer fields and preserves safe financial identity", async () => {
    const { actor, paymentId } = await fixture();
    const rows = await actor.query(api.easypaisa.listMyTransactions, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ _id: paymentId, provider: "easypaisa", kind: "wallet_topup", status: "pending", amount: 100, currency: "PKR", orderRefNum: "synthetic-projection-order" });
    expect(Object.keys(rows[0]).sort()).toEqual([
      "_id", "_creationTime", "provider", "kind", "status", "amount", "currency", "orderRefNum",
      "bookingIntentId", "providerReference", "paymentMethod", "expiresAt", "processedAt", "createdAt", "updatedAt",
    ].sort());
    expect(JSON.stringify(rows)).not.toContain(PRIVATE_MARKER);
  });

  test("status does not project raw provider text or arbitrary instruction values", async () => {
    const { actor, userId } = await fixture();
    const result = await actor.query(api.easypaisa.getCheckoutStatus, { userId, orderRefNum: "synthetic-projection-order" });
    expect(result).toMatchObject({ amount: 100, currency: "PKR", status: "pending", hasSyncIssue: true });
    expect(JSON.stringify(result)).not.toContain(PRIVATE_MARKER);
  });

  test("unauthenticated history and cross-user status access remain denied", async () => {
    const { t, userId } = await fixture();
    await expect(t.query(api.easypaisa.listMyTransactions, {})).rejects.toThrow();
    await expect(t.withIdentity({ subject: "outsider" }).query(api.easypaisa.getCheckoutStatus, { userId, orderRefNum: "synthetic-projection-order" })).rejects.toThrow();
  });

  test("legacy allowlisted authorization instructions remain usable", async () => {
    const { t, actor, userId, paymentId } = await fixture();
    await t.run((ctx) => ctx.db.patch(paymentId, {
      providerPayload: { rest: { initiate: { actionRequired: "approve_in_easypaisa", request: { transactionType: "MA" } } } },
    }));
    const result = await actor.query(api.easypaisa.getCheckoutStatus, { userId, orderRefNum: "synthetic-projection-order" });
    expect(result).toMatchObject({ actionRequired: "approve_in_easypaisa", transactionType: "MA" });
  });

  test.each(["held", "wallet_credit_only"])("retains the legitimate team hold outcome %s", async (status) => {
    const { t, actor, userId, paymentId } = await fixture();
    await t.run((ctx) => ctx.db.patch(paymentId, { providerPayload: { teamChallengeHold: { status } } }));
    const result = await actor.query(api.easypaisa.getCheckoutStatus, { userId, orderRefNum: "synthetic-projection-order" });
    expect(result?.teamChallengeHoldStatus).toBe(status);
  });
});
