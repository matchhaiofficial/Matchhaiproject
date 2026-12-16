import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, expect, test, vi } from "vitest";
import { api, components, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const key = "synthetic-production-key-for-test-only";
const merchant = "795495";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("Merchant Portal reconciliation creates one receipt and applies the wallet credit exactly once", async () => {
  for (const [name, value] of Object.entries({ NODE_ENV: "test", MATCHHAI_PAYFAST_PRODUCTION_FINANCIAL_TEST_MODE: "1",
    MATCHHAI_ENV: "production", PAYFAST_ENV: "production",
    CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud", CONVEX_SITE_URL: "https://graceful-ant-859.convex.site",
    PAYFAST_PRODUCTION_IPN_ENABLED: "1", PAYFAST_PRODUCTION_MERCHANT_ID: merchant,
    PAYFAST_PRODUCTION_SECURED_KEY: key, PAYFAST_SANDBOX_SECURED_KEY: "synthetic-sandbox-key",
    PAYFAST_PRODUCTION_ENABLED: "0", PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "0",
    PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "0", PAYFAST_PRODUCTION_PILOT_ENABLED: "0",
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "0", PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "0" })) vi.stubEnv(name, value);

  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: {
    name: "Synthetic PayFast Reviewer", email: "synthetic-payfast-reviewer@example.test", emailVerified: true, createdAt: 1, updatedAt: 1,
  } } });
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: String(authUser._id), token: "synthetic-production-review-session", expiresAt: Date.now() + 60_000, createdAt: 1, updatedAt: 1,
  } } });
  const { reviewerId, payerId, attemptId, basketId } = await t.run(async (ctx) => {
    const reviewerId = await ctx.db.insert("users", { authId: String(authUser._id), email: "synthetic-payfast-reviewer@example.test",
      fullName: "Synthetic PayFast Reviewer", username: "synthetic_payfast_reviewer", usernameLower: "synthetic_payfast_reviewer",
      accountType: "super_admin", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1 });
    const payerId = await ctx.db.insert("users", { email: "synthetic-production-payer@example.test", fullName: "Synthetic payer",
      username: "synthetic_production_payer", usernameLower: "synthetic_production_payer", accountType: "player", isOnline: false,
      walletBalance: 0, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const intentId = await ctx.db.insert("paymentIntents", { userId: payerId, environment: "production", purpose: { kind: "wallet_topup" },
      quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 5000 }, state: "created", requestKey: "intent-prod-1",
      requestIdentity: JSON.stringify([1, "payfast", "production", "wallet_topup", 5000, "PKR"]), createdAt: 2, updatedAt: 2 });
    const basketId = `PF${String(intentId)}`;
    const attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId, payfastMerchantId: merchant,
      environment: "production", kind: "wallet_topup", status: "created", userId: payerId, amount: 50, amountMinor: 5000, currency: "PKR",
      orderRefNum: basketId, payfastTokenRequestState: "issued", createdAt: 3, updatedAt: 3 });
    await ctx.db.insert("paymentEvents", { intentId, attemptId, actorKind: "payfast_adapter", kind: "payfast_token_issued", environment: "production", createdAt: 3 });
    await ctx.db.insert("payfastPilotAttempts", { pilotKey: "founder_controlled_2026_v1", requestKey: "review-pilot-request",
      providerAttemptId: basketId, payerUserId: payerId, venueId: await ctx.db.insert("zones", { ownerUid: payerId, name: "Review venue",
        status: "active", games: [], branches: [], createdAt: 1, updatedAt: 1 }), amountMinor: 5000,
      intentId, paymentAttemptId: attemptId, state: "submitted", createdAt: 3, updatedAt: 3 });
    return { reviewerId, payerId, attemptId, basketId };
  });
  expect(reviewerId).toBeTruthy();
  const requestId = "synthetic-production-request";
  const inbox = await t.mutation(internal.payfastIpn.ingestPayFastProductionIpn, {
    basketId, transactionId: "synthetic-production-txn", requestId, bodyRequestId: requestId,
    errorCode: "000", currency: "PKR", amount: "50.00", merchantReference: basketId,
    validationHash: await sha256(`${basketId}|${key}|${merchant}|000`),
  });
  await expect(t.mutation(api.admin.reconcilePayFastProductionPayment, { sessionToken: "unauthorized-session",
    inboxId: inbox.inboxId, merchantId: merchant, basketId, transactionId: "synthetic-production-txn", amountMinor: 5000,
    currency: "PKR", evidenceReference: "MP-STATEMENT-2026-0001", evidenceCheckedAt: Date.now() })).rejects.toThrow(/authenticated|admin/i);
  await expect(t.mutation(api.admin.reconcilePayFastProductionPayment, { sessionToken: "synthetic-production-review-session",
    inboxId: inbox.inboxId, merchantId: merchant, basketId, transactionId: "different-transaction", amountMinor: 5000,
    currency: "PKR", evidenceReference: "MP-STATEMENT-2026-0001", evidenceCheckedAt: Date.now() })).rejects.toThrow(/does not match/i);
  await expect(t.mutation(api.admin.reconcilePayFastProductionPayment, { sessionToken: "synthetic-production-review-session",
    inboxId: inbox.inboxId, merchantId: merchant, basketId, transactionId: "synthetic-production-txn", amountMinor: 4900,
    currency: "PKR", evidenceReference: "MP-STATEMENT-2026-0001", evidenceCheckedAt: Date.now() })).rejects.toThrow(/does not match/i);
  const created = await t.mutation(api.admin.reconcilePayFastProductionPayment, { sessionToken: "synthetic-production-review-session",
    inboxId: inbox.inboxId, merchantId: merchant, basketId, transactionId: "synthetic-production-txn", amountMinor: 5000,
    currency: "PKR", evidenceReference: "MP-STATEMENT-2026-0001", evidenceCheckedAt: Date.now() });
  expect(created.applicationState).toBe("pending");
  await t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: created.receiptId });
  await t.finishInProgressScheduledFunctions();
  const [receipt] = await t.run((ctx) => ctx.db.query("paymentReceipts").collect());
  expect(receipt).toMatchObject({ provider: "payfast", environment: "production", scope: "payfast_merchant_portal_review_v1",
    amountMinor: 5000, providerTransactionId: "synthetic-production-txn", applicationState: "applied" });
  const owner = await t.run((ctx) => ctx.db.get(payerId));
  expect(owner?.walletBalance).toBe(50);
  const ledger = await t.run((ctx) => ctx.db.query("walletTransactions").collect());
  expect(ledger).toHaveLength(1);
  expect(ledger[0]).toMatchObject({ reference: `payment-receipt:${String(receipt._id)}`, amount: 50, status: "completed" });
  await t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: receipt._id });
  expect(await t.run((ctx) => ctx.db.query("walletTransactions").collect())).toHaveLength(1);
  const reviews = await t.run((ctx) => ctx.db.query("payfastFinancialReviews").collect());
  expect(reviews).toMatchObject([expect.objectContaining({ attemptId, transactionId: "synthetic-production-txn", amountMinor: 5000 })]);
  const pilot = await t.run((ctx) => ctx.db.query("payfastPilotAttempts").collect());
  expect(pilot).toMatchObject([expect.objectContaining({ state: "paid", providerTransactionId: "synthetic-production-txn" })]);
  const audit = await t.run((ctx) => ctx.db.query("superAdminAuditLogs").collect());
  expect(audit).toMatchObject([expect.objectContaining({ action: "reconcile_payfast_production_payment", status: "success" })]);
});

test("production booking preparation reserves the pilot budget and uses a mocked token with one-time launch grant", async () => {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  for (const [name, value] of Object.entries({ NODE_ENV: "test", MATCHHAI_PAYFAST_PRODUCTION_FINANCIAL_TEST_MODE: "1",
    MATCHHAI_ENV: "production", PAYFAST_ENV: "production",
    CONVEX_DEPLOYMENT: "prod:graceful-ant-859", CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud",
    CONVEX_SITE_URL: "https://graceful-ant-859.convex.site", PAYFAST_PRODUCTION_IPN_ENABLED: "1",
    PAYFAST_PRODUCTION_MERCHANT_ID: merchant, PAYFAST_PRODUCTION_SECURED_KEY: key, PAYFAST_SANDBOX_SECURED_KEY: "different-sandbox-key",
    PAYFAST_PRODUCTION_ENABLED: "1", PAYFAST_PRODUCTION_PILOT_ENABLED: "1", PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1",
    PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1", PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "0",
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1", PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
    PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
    PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
    PAYFAST_PRODUCTION_MERCHANT_NAME: "Matchhai", PAYFAST_PRODUCTION_PROCESS_CODE: "00",
    PAYFAST_PRODUCTION_SIGNATURE: "test-signature", PAYFAST_PRODUCTION_VERSION: "test-v1",
    PAYFAST_PRODUCTION_TXNDESC: "Approved venue booking", PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST: "",
    PAYFAST_PRODUCTION_VENUE_ALLOWLIST: "" })) vi.stubEnv(name, value);
  const { userId, venueId, bookingId, userAuthId } = await t.run(async (ctx) => {
    const userAuthId = "production-token-owner";
    const userId = await ctx.db.insert("users", { authId: userAuthId, email: "production-owner@example.test", fullName: "Production Pilot Owner",
      username: "production_pilot_owner", usernameLower: "production_pilot_owner", accountType: "player", isOnline: false,
      phone: "+923001234567", phoneValidated: true, phoneOtpVerified: true, phoneOtpVerifiedAt: 1,
      kycVerificationStatus: "verified", playsCs2: true,
      skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: Date.now() } },
      walletBalance: 0, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const venueOwner = await ctx.db.insert("users", { email: "venue-owner@example.test", fullName: "Pilot Venue Owner",
      username: "pilot_venue_owner", usernameLower: "pilot_venue_owner", accountType: "zone", isOnline: false, createdAt: 1, updatedAt: 1 });
    const venueId = await ctx.db.insert("zones", { ownerUid: venueOwner, name: "Approved Pilot Venue", status: "active", games: [], branches: [], createdAt: 1, updatedAt: 1 });
    const roomId = await ctx.db.insert("matchrooms", { hostUid: String(venueOwner), hostName: "Pilot Venue Owner", game: "cs2", title: "Approved booking",
      status: "open", maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 50, currency: "PKR" },
      slotsA: [{ slotId: "A1", status: "open" }], slotsB: [{ slotId: "B1", status: "open" }], zoneId: String(venueId),
      scheduledStartAt: Date.now() + 5 * 86400000, createdAt: 1, updatedAt: 1 });
    const bookingId = await ctx.db.insert("bookingIntents", { matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], selectedSlotIds: ["A1"],
      status: "approved_pending_payment", paymentStatus: "unpaid", pricing: { totalCost: 50, perPlayerCost: 50, currency: "PKR" }, createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("payfastPilotBudgets", { pilotKey: "founder_controlled_2026_v1", attemptsReserved: 0, grossReservedMinor: 0,
      initiationEnabled: true, createdAt: 1, updatedAt: 1 });
    return { userId, venueId, bookingId, userAuthId };
  });
  betterAuthTest.register(t);
  vi.stubEnv("PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST", String(userId));
  vi.stubEnv("PAYFAST_PRODUCTION_VENUE_ALLOWLIST", String(venueId));
  const actor = t.withIdentity({ subject: userAuthId, email: "production-owner@example.test" });
  const prepared = await actor.mutation(api.payments.prepareMyPayFastProductionBookingAttempt, { bookingIntentId: bookingId,
    intentRequestKey: "production-token-intent", attemptRequestKey: "production-token-attempt", pilotRequestKey: "production-token-pilot-request" });
  const { attemptId, basketId } = prepared;
  expect(prepared).toMatchObject({ basketId: `PF${prepared.intentId}`, attemptsReserved: 1, grossReservedMinor: 5000 });
  const mockedFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ ACCESS_TOKEN: "synthetic-production-token" }),
    { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", mockedFetch);
  const result = await actor.action(api.payfastTokenAction.launchMyProductionHostedCheckout, { attemptId });
  expect(result).toMatchObject({ attemptId, launchUrl: expect.stringMatching(/^https:\/\/graceful-ant-859\.convex\.site\/payments\/payfast\/launch\?attemptId=.+#/), expiresAt: expect.any(Number) });
  expect(JSON.stringify(result)).not.toContain("synthetic-production-token");
  expect(mockedFetch).toHaveBeenCalledTimes(1);
  expect(String(mockedFetch.mock.calls[0][0])).toBe("https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
  const tokenBody = new URLSearchParams(String(mockedFetch.mock.calls[0][1]?.body));
  expect(Object.fromEntries(tokenBody.entries())).toMatchObject({ MERCHANT_ID: merchant, SECURED_KEY: key, BASKET_ID: basketId, TXNAMT: "50.00", CURRENCY_CODE: "PKR" });
  const grant = new URL(result.launchUrl).hash.slice(1);
  const grantHash = await sha256(grant);
  const exchanged = await t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash });
  expect(exchanged?.fields).toContainEqual({ name: "TOKEN", value: "synthetic-production-token" });
  expect(exchanged?.fields).toContainEqual({ name: "MERCHANT_ID", value: merchant });
  expect(await t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash })).toBeNull();
  const [attempt, pilot, receipts, wallet] = await t.run(async (ctx) => Promise.all([
    ctx.db.get(attemptId), ctx.db.query("payfastPilotAttempts").collect(), ctx.db.query("paymentReceipts").collect(),
    ctx.db.query("walletTransactions").collect(),
  ]));
  expect(attempt).toMatchObject({ status: "created", payfastTokenRequestState: "issued", payfastMerchantId: merchant });
  expect(pilot[0]).toMatchObject({ state: "submitted", providerAttemptId: basketId });
  expect(receipts).toHaveLength(0);
  expect(wallet).toHaveLength(0);

  // Continue through a mocked callback, audited Merchant Portal evidence review,
  // and the production domain fulfillment scheduler in one integrated flow.
  const reviewerAuth = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: {
    name: "Synthetic Production Reviewer", email: "synthetic-production-reviewer@example.test", emailVerified: true,
    createdAt: 1, updatedAt: 1,
  } } });
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: String(reviewerAuth._id), token: "synthetic-production-review-session", expiresAt: Date.now() + 60_000,
    createdAt: 1, updatedAt: 1,
  } } });
  await t.run((ctx) => ctx.db.insert("users", { authId: String(reviewerAuth._id), email: "synthetic-production-reviewer@example.test",
    fullName: "Synthetic Production Reviewer", username: "synthetic_production_reviewer", usernameLower: "synthetic_production_reviewer",
    accountType: "super_admin", role: "super_admin", isOnline: false, createdAt: 1, updatedAt: 1 }));
  const transactionId = "synthetic-integrated-booking-transaction";
  const callbackRequestId = "synthetic-integrated-booking-callback";
  const inbox = await t.mutation(internal.payfastIpn.ingestPayFastProductionIpn, {
    basketId, transactionId, requestId: callbackRequestId, bodyRequestId: callbackRequestId,
    errorCode: "000", currency: "PKR", amount: "50.00", merchantReference: basketId,
    validationHash: await sha256(`${basketId}|${key}|${merchant}|000`),
  });
  const reconciled = await t.mutation(api.admin.reconcilePayFastProductionPayment, {
    sessionToken: "synthetic-production-review-session", inboxId: inbox.inboxId, merchantId: merchant, basketId,
    transactionId, amountMinor: 5000, currency: "PKR", evidenceReference: "MP-INTEGRATED-BOOKING-001",
    evidenceCheckedAt: Date.now(),
  });
  expect(reconciled.applicationState).toBe("pending");
  expect(process.env.NODE_ENV).toBe("test");
  expect(process.env.MATCHHAI_PAYFAST_PRODUCTION_FINANCIAL_TEST_MODE).toBe("1");
  expect(process.env.PAYFAST_PRODUCTION_IPN_ENABLED).toBe("1");
  const cancelScheduled = async (fragment: string) => t.run(async (ctx) => {
    const jobs = await ctx.db.system.query("_scheduled_functions").collect();
    for (const job of jobs.filter((item) => item.name.includes(fragment))) await ctx.scheduler.cancel(job._id);
  });
  await cancelScheduled("applyPayFastProductionReceipt");
  await t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: reconciled.receiptId });
  await cancelScheduled("applyPayFastDomainReceipt");
  await t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: reconciled.receiptId });
  await cancelScheduled("fulfillPayFastDomainReceipt");
  await t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: reconciled.receiptId });
  const completed = await t.run(async (ctx) => ({ booking: await ctx.db.get(bookingId), room: await ctx.db.get((await ctx.db.get(bookingId))!.matchroomId),
    receipt: await ctx.db.get(reconciled.receiptId), ledger: await ctx.db.query("walletTransactions").collect(),
    pilot: await ctx.db.query("payfastPilotAttempts").collect() }));
  expect((completed.receipt as any)?.fulfillmentErrorCode).toBeUndefined();
  expect(completed.booking).toMatchObject({ status: "confirmed", paymentStatus: "paid", heldStatus: "held", heldAmount: 50 });
  expect(completed.room?.playerUids).toContain(String(userId));
  expect(completed.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "fulfilled" });
  expect(completed.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
  expect(completed.ledger.filter((row) => row.type === "deposit")).toHaveLength(0);
  expect(completed.pilot[0]).toMatchObject({ state: "paid", providerTransactionId: transactionId });
  await t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: reconciled.receiptId });
  await cancelScheduled("applyPayFastDomainReceipt");
  await t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: reconciled.receiptId });
  await cancelScheduled("fulfillPayFastDomainReceipt");
  await t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: reconciled.receiptId });
  expect(await t.run((ctx) => ctx.db.query("walletTransactions").collect())).toHaveLength(1);
});

\n