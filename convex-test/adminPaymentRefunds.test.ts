import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

test("refund admin page is bounded, linked to both ledger rows, audited, and role protected", async () => {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: {
    model: "user", data: { name: "Synthetic Refund Admin", email: "synthetic-refund-admin@example.test", emailVerified: true, createdAt: 1, updatedAt: 1 },
  } });
  const authId = String(authUser._id);
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: authId, token: "synthetic-refund-admin-session", expiresAt: Date.now() + 60_000, createdAt: 1, updatedAt: 1,
  } } });
  const ownerId = await t.run(async (ctx) => {
    const owner = await ctx.db.insert("users", {
      authId, email: "synthetic-refund-admin@example.test", fullName: "Synthetic Refund Admin", username: "synthetic_refund_admin",
      usernameLower: "synthetic_refund_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const originalId = await ctx.db.insert("walletTransactions", {
      userId: owner, type: "hold_capture", amount: 50, status: "completed", reference: "synthetic-original-capture",
      metadata: { currency: "PKR", provider: "payfast", environment: "sandbox" }, createdAt: 1,
    });
    const refundId = await ctx.db.insert("walletTransactions", {
      userId: owner, type: "refund", amount: 10, status: "completed", reference: "synthetic-refund-01",
      metadata: { currency: "PKR", originalCaptureReference: "synthetic-original-capture" }, createdAt: 2,
    });
    await ctx.db.insert("paymentRefunds", {
      refundKey: "synthetic-refund-01", kind: "internal_wallet", status: "completed", userId: owner,
      currency: "PKR", amountMinor: 1000, originalWalletTransactionId: originalId, refundWalletTransactionId: refundId,
      provider: "payfast", environment: "sandbox", reason: "Synthetic authorized refund fixture", createdAt: 2, updatedAt: 2, completedAt: 2,
    });
    return owner;
  });

  const result = await t.mutation(api.admin.listPaymentRefundsPage, {
    sessionToken: "synthetic-refund-admin-session", paginationOpts: { numItems: 100, cursor: null },
  });
  expect(result.page).toHaveLength(1);
  expect(result.page[0]).toMatchObject({
    userId: ownerId, ownerDisplayName: "Synthetic Refund Admin", kind: "internal_wallet", status: "completed",
    amountMinor: 1000, provider: "payfast", environment: "sandbox", originalType: "hold_capture",
    originalReference: "synthetic-original-capture", refundWalletTransactionId: expect.any(String),
  });
  expect(result.page[0].reason).toBe("Synthetic authorized refund fixture");
  expect(result.isDone).toBe(true);
  const audits = await t.run((ctx) => ctx.db.query("superAdminAuditLogs").take(10));
  expect(audits).toHaveLength(1);
  expect(audits[0]).toMatchObject({ action: "view_payment_refunds", module: "payments", status: "success", metadataSafe: { status: "all", count: 1 } });

  await expect(t.mutation(api.admin.listPaymentRefundsPage, {
    sessionToken: "invalid-session", paginationOpts: { numItems: 10, cursor: null },
  })).rejects.toThrow(/unauthenticated/i);
});

test("PayFast admin reconciliation projection joins attempt, verified receipt, callback and ledger safely", async () => {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: {
    model: "user", data: { name: "Synthetic PayFast Admin", email: "synthetic-payfast-admin@example.test", emailVerified: true, createdAt: 1, updatedAt: 1 },
  } });
  const authId = String(authUser._id);
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: authId, token: "synthetic-payfast-admin-session", expiresAt: Date.now() + 60_000, createdAt: 1, updatedAt: 1,
  } } });
  const ownerId = await t.run(async (ctx) => {
    const owner = await ctx.db.insert("users", {
      authId, email: "synthetic-payfast-admin@example.test", fullName: "Synthetic PayFast Admin", username: "synthetic_payfast_admin",
      usernameLower: "synthetic_payfast_admin", accountType: "player", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const intentId = await ctx.db.insert("paymentIntents", { userId: owner, environment: "sandbox", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 5000 }, state: "created", requestKey: "synthetic-payfast-admin-key",
      requestIdentity: "synthetic-payfast-admin-identity", createdAt: 1, updatedAt: 1 });
    const attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId, payfastMerchantId: "102",
      receiptId: undefined, environment: "sandbox", amountMinor: 5000, kind: "wallet_topup", status: "paid", userId: owner,
      amount: 50, currency: "PKR", orderRefNum: `PF${String(intentId)}`, payfastTokenRequestState: "issued", providerReference: "synthetic-provider-tx",
      createdAt: 2, updatedAt: 3 });
    const tokenEventId = await ctx.db.insert("paymentEvents", { intentId, attemptId, actorKind: "payfast_adapter", kind: "payfast_token_issued", environment: "sandbox", createdAt: 2 });
    const inboxId = await ctx.db.insert("payfastIpnInbox", { attemptId, intentId, userId: owner, basketId: `PF${String(intentId)}`, environment: "sandbox",
      state: "verified", transactionId: "synthetic-provider-tx", requestId: "synthetic-request", lastRequestId: "synthetic-request", errorCode: "000",
      currency: "PKR", reportedAmount: "50.00", validationHash: "synthetic-hash", amountBinding: "common_hash_only", amountMatchesQuote: true,
      issueCodes: [], fingerprint: "synthetic-fingerprint", deliveryCount: 1, conflictCount: 0, firstReceivedAt: 3, lastReceivedAt: 3 });
    const receiptId = await ctx.db.insert("paymentReceipts", { intentId, attemptId, userId: owner, provider: "payfast", environment: "sandbox",
      scope: "payfast_ipn_sandbox_v1", reference: `PF${String(intentId)}`, verification: "payfast_ipn", outcome: "paid", merchantId: "102",
      basketId: `PF${String(intentId)}`, providerTransactionId: "synthetic-provider-tx", transactionIdProvenance: "ipn_field_not_common_hash_authenticated",
      amountVerificationBasis: "provider_written_token_amount_binding_assurance", currency: "PKR", amountMinor: 5000,
      verificationEvidenceId: inboxId, tokenIssueEventId: tokenEventId, applicationState: "applied", createdAt: 3, verifiedAt: 3 });
    await ctx.db.patch(attemptId, { receiptId });
    const walletTransactionId = await ctx.db.insert("walletTransactions", { userId: owner, type: "deposit", amount: 50, status: "completed",
      reference: `payment-receipt:${String(receiptId)}`, metadata: { paymentReceiptId: String(receiptId), provider: "payfast" }, createdAt: 4 });
    await ctx.db.patch(receiptId, { walletTransactionId });
    return owner;
  });
  const result = await t.mutation(api.admin.listPayFastPaymentsPage, {
    sessionToken: "synthetic-payfast-admin-session", paginationOpts: { numItems: 100, cursor: null },
  });
  expect(result.page).toHaveLength(1);
  expect(result.page[0]).toMatchObject({ provider: "payfast", environment: "sandbox", merchantId: "102", purpose: "wallet_topup",
    amountMinor: 5000, attemptStatus: "paid", receiptOutcome: "paid", verification: "payfast_ipn", applicationState: "applied",
    ownerDisplayName: "Synthetic PayFast Admin", userId: ownerId, providerReference: "synthetic-provider-tx" });
  expect(result.page[0].walletLedgerRecords).toEqual([expect.objectContaining({ type: "deposit", amountMinor: 5000, status: "completed" })]);
  expect(result.page[0].callbackEvidence).toEqual([expect.objectContaining({ state: "verified", issueCodes: [] })]);
  await expect(t.mutation(api.admin.listPayFastPaymentsPage, { sessionToken: "invalid-session" })).rejects.toThrow(/unauthenticated/i);
});
