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
