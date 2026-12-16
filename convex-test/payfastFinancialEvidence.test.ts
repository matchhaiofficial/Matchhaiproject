import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function setup() {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: {
    name: "Finance Evidence Admin", email: "finance-evidence-admin@example.test", emailVerified: true, createdAt: 1, updatedAt: 1,
  } } });
  const authId = String(authUser._id);
  const sessionToken = "synthetic-finance-evidence-admin-session";
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: authId, token: sessionToken, expiresAt: Date.now() + 60_000, createdAt: 1, updatedAt: 1,
  } } });
  const fixture = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { authId, email: "finance-evidence-admin@example.test",
      fullName: "Finance Evidence Admin", username: "finance_evidence_admin", usernameLower: "finance_evidence_admin",
      accountType: "player", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1 });
    const intentId = await ctx.db.insert("paymentIntents", { userId, environment: "production", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 5000 }, state: "created",
      requestKey: "finance-evidence-intent", requestIdentity: "finance-evidence-identity", createdAt: 10, updatedAt: 10 });
    const attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId,
      payfastMerchantId: "795495", environment: "production", amountMinor: 5000, kind: "wallet_topup", status: "paid",
      userId, amount: 50, currency: "PKR", orderRefNum: `PF${String(intentId)}`, providerReference: "provider-payment-001", createdAt: 11, updatedAt: 12 });
    const inboxId = await ctx.db.insert("payfastIpnInbox", { attemptId, intentId, userId, basketId: `PF${String(intentId)}`,
      merchantId: "795495", environment: "production", state: "verified", transactionId: "provider-payment-001",
      requestId: "synthetic-request", lastRequestId: "synthetic-request", errorCode: "000", currency: "PKR", reportedAmount: "50.00",
      validationHash: "synthetic-hash", amountBinding: "common_hash_only", amountMatchesQuote: true, issueCodes: [],
      fingerprint: "synthetic-fingerprint", deliveryCount: 1, conflictCount: 0, firstReceivedAt: 12, lastReceivedAt: 12 });
    const reviewId = await ctx.db.insert("payfastFinancialReviews", { attemptId, intentId, inboxId, reviewerId: userId,
      merchantId: "795495", basketId: `PF${String(intentId)}`, transactionId: "provider-payment-001", amountMinor: 5000,
      currency: "PKR", evidenceReference: "portal-payment-001", evidenceCheckedAt: 13, createdAt: 13 });
    const receiptId = await ctx.db.insert("paymentReceipts", { intentId, attemptId, userId, provider: "payfast", environment: "production",
      scope: "payfast_merchant_portal_review_v1", reference: `PF${String(intentId)}`, verification: "payfast_ipn", outcome: "paid",
      merchantId: "795495", basketId: `PF${String(intentId)}`, providerTransactionId: "provider-payment-001",
      transactionIdProvenance: "merchant_portal_transaction_detail", amountVerificationBasis: "merchant_portal_transaction_detail",
      currency: "PKR", amountMinor: 5000, verificationEvidenceId: inboxId, reconciliationEvidenceId: reviewId,
      applicationState: "applied", createdAt: 14, verifiedAt: 14 });
    const originalWalletTransactionId = await ctx.db.insert("walletTransactions", { userId, type: "deposit", amount: 50,
      status: "completed", reference: `payment-receipt:${String(receiptId)}`,
      metadata: { source: "payfast_payment", provider: "payfast", environment: "production", paymentReceiptId: String(receiptId), currency: "PKR" }, createdAt: 15 });
    await ctx.db.patch(receiptId, { walletTransactionId: originalWalletTransactionId });
    const secondIntentId = await ctx.db.insert("paymentIntents", { userId, environment: "production", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 5000 }, state: "created",
      requestKey: "finance-evidence-intent-2", requestIdentity: "finance-evidence-identity-2", createdAt: 20, updatedAt: 20 });
    const secondAttemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: secondIntentId,
      payfastMerchantId: "795495", environment: "production", amountMinor: 5000, kind: "wallet_topup", status: "paid",
      userId, amount: 50, currency: "PKR", orderRefNum: `PF${String(secondIntentId)}`, providerReference: "provider-payment-002", createdAt: 21, updatedAt: 22 });
    const secondInboxId = await ctx.db.insert("payfastIpnInbox", { attemptId: secondAttemptId, intentId: secondIntentId, userId,
      basketId: `PF${String(secondIntentId)}`, merchantId: "795495", environment: "production", state: "verified",
      transactionId: "provider-payment-002", requestId: "synthetic-request-2", lastRequestId: "synthetic-request-2", errorCode: "000",
      currency: "PKR", reportedAmount: "50.00", validationHash: "synthetic-hash-2", amountBinding: "common_hash_only",
      amountMatchesQuote: true, issueCodes: [], fingerprint: "synthetic-fingerprint-2", deliveryCount: 1, conflictCount: 0,
      firstReceivedAt: 22, lastReceivedAt: 22 });
    const secondReviewId = await ctx.db.insert("payfastFinancialReviews", { attemptId: secondAttemptId, intentId: secondIntentId,
      inboxId: secondInboxId, reviewerId: userId, merchantId: "795495", basketId: `PF${String(secondIntentId)}`,
      transactionId: "provider-payment-002", amountMinor: 5000, currency: "PKR", evidenceReference: "portal-payment-002",
      evidenceCheckedAt: 23, createdAt: 23 });
    const secondReceiptId = await ctx.db.insert("paymentReceipts", { intentId: secondIntentId, attemptId: secondAttemptId, userId,
      provider: "payfast", environment: "production", scope: "payfast_merchant_portal_review_v1", reference: `PF${String(secondIntentId)}`,
      verification: "payfast_ipn", outcome: "paid", merchantId: "795495", basketId: `PF${String(secondIntentId)}`,
      providerTransactionId: "provider-payment-002", transactionIdProvenance: "merchant_portal_transaction_detail",
      amountVerificationBasis: "merchant_portal_transaction_detail", currency: "PKR", amountMinor: 5000,
      verificationEvidenceId: secondInboxId, reconciliationEvidenceId: secondReviewId, applicationState: "applied", createdAt: 24, verifiedAt: 24 });
    const secondWalletId = await ctx.db.insert("walletTransactions", { userId, type: "deposit", amount: 50, status: "completed",
      reference: `payment-receipt:${String(secondReceiptId)}`, metadata: { source: "payfast_payment", provider: "payfast",
        environment: "production", paymentReceiptId: String(secondReceiptId), currency: "PKR" }, createdAt: 25 });
    await ctx.db.patch(secondReceiptId, { walletTransactionId: secondWalletId });
    return { userId, intentId, attemptId, inboxId, receiptId, originalWalletTransactionId, secondReceiptId };
  });
  return { t, sessionToken, ...fixture };
}

test("PayFast Merchant Portal refund evidence is linked, partial, audited and idempotent", async () => {
  const f = await setup();
  const args = { sessionToken: f.sessionToken, receiptId: f.receiptId, providerRefundReference: "portal-refund-001",
    amountMinor: 1200, status: "pending_confirmation" as const, evidenceReference: "portal-refund-detail-001", evidenceCheckedAt: Date.now() };
  const first = await f.t.mutation(api.admin.recordPayFastProductionRefundEvidence, args);
  const replay = await f.t.mutation(api.admin.recordPayFastProductionRefundEvidence, { ...args, status: "completed", evidenceReference: "portal-refund-confirmed-001" });
  expect(first).toMatchObject({ status: "pending_confirmation", alreadyRecorded: false });
  expect(replay).toMatchObject({ refundId: first.refundId, status: "completed", alreadyRecorded: true });
  const rows = await f.t.run(async (ctx) => ({
    refunds: await ctx.db.query("paymentRefunds").collect(), reviews: await ctx.db.query("payfastRefundReviews").collect(),
    audit: await ctx.db.query("superAdminAuditLogs").collect(),
  }));
  expect(rows.refunds).toHaveLength(1);
  expect(rows.refunds[0]).toMatchObject({ kind: "provider_original_instrument", status: "completed", amountMinor: 1200,
    originalPaymentReceiptId: f.receiptId, originalWalletTransactionId: f.originalWalletTransactionId,
    evidenceSource: "payfast_merchant_portal" });
  expect(rows.refunds[0].refundWalletTransactionId).toBeUndefined();
  expect(rows.reviews).toHaveLength(2);
  expect(rows.audit).toHaveLength(2);
  const refundPage = await f.t.mutation(api.admin.listPaymentRefundsPage, { sessionToken: f.sessionToken,
    paginationOpts: { numItems: 10, cursor: null } });
  expect(refundPage.page).toHaveLength(1);
  expect(refundPage.page[0]).toMatchObject({ kind: "provider_original_instrument", status: "completed",
    originalPaymentReceiptId: f.receiptId, evidenceSource: "payfast_merchant_portal", evidenceReference: "portal-refund-confirmed-001" });
  await expect(f.t.mutation(api.admin.recordPayFastProductionRefundEvidence, { ...args, providerRefundReference: "portal-refund-002", amountMinor: 4000 }))
    .rejects.toThrow(/cumulative refunds exceed/i);
  await expect(f.t.mutation(api.admin.recordPayFastProductionRefundEvidence, { ...args, sessionToken: "invalid-session" }))
    .rejects.toThrow(/unauthenticated/i);
});

test("PayFast settlement evidence links exact receipts/refunds and retains discrepancies", async () => {
  const f = await setup();
  const refund = await f.t.mutation(api.admin.recordPayFastProductionRefundEvidence, { sessionToken: f.sessionToken, receiptId: f.receiptId,
    providerRefundReference: "portal-refund-settlement-01", amountMinor: 1000, status: "completed",
    evidenceReference: "portal-refund-confirmed-01", evidenceCheckedAt: Date.now() });
  const base = { sessionToken: f.sessionToken, settlementReference: "portal-settlement-20261216-01", settlementDate: Date.now(),
    paymentReceiptIds: [f.receiptId], paymentRefundIds: [refund.refundId], grossMinor: 5000, refundedMinor: 1000,
    feeMinor: 100, taxMinor: 100, adjustmentMinor: 0, netMinor: 3800, bankReference: "bank-settlement-01",
    evidenceReference: "portal-settlement-detail-01", evidenceCheckedAt: Date.now(), status: "reconciled" as const };
  const result = await f.t.mutation(api.admin.recordPayFastSettlementEvidence, base);
  expect(result).toMatchObject({ status: "reconciled", discrepancyCodes: [], alreadyRecorded: false });
  const mismatch = await f.t.mutation(api.admin.recordPayFastSettlementEvidence, { ...base, settlementReference: "portal-settlement-20261216-02",
    paymentReceiptIds: [f.secondReceiptId], paymentRefundIds: [], refundedMinor: 0, netMinor: 3700 });
  expect(mismatch).toMatchObject({ status: "disputed", discrepancyCodes: ["NET_ARITHMETIC_MISMATCH"] });
  const rows = await f.t.run(async (ctx) => ({ settlements: await ctx.db.query("payfastSettlementEvidence").collect(), audit: await ctx.db.query("superAdminAuditLogs").collect() }));
  expect(rows.settlements).toHaveLength(2);
  expect(rows.settlements.find((row) => row.settlementReference === base.settlementReference)).toMatchObject({
    merchantId: "795495", grossMinor: 5000, refundedMinor: 1000, netMinor: 3800, status: "reconciled", reviewerId: f.userId,
  });
  expect(rows.audit).toHaveLength(3);
  const page = await f.t.mutation(api.admin.listPayFastSettlementEvidencePage, { sessionToken: f.sessionToken,
    paginationOpts: { numItems: 10, cursor: null } });
  expect(page.page).toHaveLength(2);
  expect(page.page[0]).toHaveProperty("status");
  await expect(f.t.mutation(api.admin.recordPayFastSettlementEvidence, { ...base, sessionToken: "invalid-session" }))
    .rejects.toThrow(/unauthenticated/i);
});
