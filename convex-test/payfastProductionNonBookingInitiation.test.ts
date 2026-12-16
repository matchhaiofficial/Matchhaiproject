import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, expect, test, vi } from "vitest";
import { api, components, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const key = "synthetic-production-nonbooking-key";
const merchant = "795495";
const now = Date.now();

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function fixture(kind: "topup" | "challenge") {
  for (const [name, value] of Object.entries({ NODE_ENV: "test", MATCHHAI_PAYFAST_PRODUCTION_FINANCIAL_TEST_MODE: "1",
    MATCHHAI_ENV: "production", PAYFAST_ENV: "production", CONVEX_DEPLOYMENT: "prod:graceful-ant-859",
    CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud", CONVEX_SITE_URL: "https://graceful-ant-859.convex.site",
    PAYFAST_PRODUCTION_IPN_ENABLED: "1", PAYFAST_PRODUCTION_MERCHANT_ID: merchant,
    PAYFAST_PRODUCTION_SECURED_KEY: key, PAYFAST_SANDBOX_SECURED_KEY: "different-synthetic-sandbox-key",
    PAYFAST_PRODUCTION_ENABLED: "1", PAYFAST_PRODUCTION_PILOT_ENABLED: "1", PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1",
    PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1", PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "0",
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1", PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
    PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
    PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
    PAYFAST_PRODUCTION_MERCHANT_NAME: "Matchhai", PAYFAST_PRODUCTION_PROCESS_CODE: "00",
    PAYFAST_PRODUCTION_SIGNATURE: "synthetic-signature", PAYFAST_PRODUCTION_VERSION: "synthetic-v1",
    PAYFAST_PRODUCTION_TXNDESC: "Approved pilot payment" })) vi.stubEnv(name, value);
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const payerAuthId = `nonbooking-${kind}-payer`;
  const payerEmail = `${payerAuthId}@example.test`;
  const payerId = await t.run((ctx) => ctx.db.insert("users", { authId: payerAuthId, email: payerEmail,
    fullName: "Production pilot payer", username: payerAuthId, usernameLower: payerAuthId, accountType: "player",
    isOnline: false, phone: "+923001234567", phoneValidated: true, phoneOtpVerified: true, phoneOtpVerifiedAt: 1,
    kycVerificationStatus: "verified", playsCs2: true,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: now } },
    walletBalance: 0, walletHeldBalance: 0, createdAt: now, updatedAt: now }));
  const venueOwnerId = await t.run((ctx) => ctx.db.insert("users", { email: "production-venue-owner@example.test",
    fullName: "Pilot venue owner", username: "production_venue_owner", usernameLower: "production_venue_owner",
    accountType: "zone", isOnline: false, createdAt: now, updatedAt: now }));
  const venueId = await t.run((ctx) => ctx.db.insert("zones", { ownerUid: venueOwnerId, name: "Approved pilot venue",
    status: "active", games: ["cs2"], branches: [], createdAt: now, updatedAt: now }));
  let challengeId: Id<"teamChallenges"> | undefined;
  if (kind === "challenge") {
    const opponentId = await t.run((ctx) => ctx.db.insert("users", { authId: "nonbooking-opponent", email: "opponent@example.test",
      fullName: "Opponent captain", username: "opponent_captain", usernameLower: "opponent_captain", accountType: "player",
      isOnline: false, kycVerificationStatus: "verified", playsCs2: true,
      skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: now } },
      createdAt: now, updatedAt: now }));
    const teams = await t.run(async (ctx) => {
      const teamA = await ctx.db.insert("teams", { name: "Pilot A", nameLower: "pilot a", game: "cs2", captainUid: payerId,
        captainUsername: payerAuthId, memberUids: [String(payerId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1,
        status: "active", createdAt: now, updatedAt: now });
      const teamB = await ctx.db.insert("teams", { name: "Pilot B", nameLower: "pilot b", game: "cs2", captainUid: opponentId,
        captainUsername: "opponent_captain", memberUids: [String(opponentId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1,
        status: "active", createdAt: now, updatedAt: now });
      await ctx.db.insert("teamMembers", { teamId: teamA, odxerId: payerId, username: payerAuthId, role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: now });
      await ctx.db.insert("teamMembers", { teamId: teamB, odxerId: opponentId, username: "opponent_captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: now });
      const challengeId = await ctx.db.insert("teamChallenges", { challengerTeamId: teamA, challengerTeamName: "Pilot A",
        opponentTeamId: teamB, opponentTeamName: "Pilot B", game: "cs2", gameKey: "cs2", status: "accepted",
        captainAUid: payerId, captainAName: payerAuthId, captainBUid: opponentId, captainBName: "opponent_captain",
        maxPlayers: 2, pricePerPlayer: 15, paymentMode: "paid", teamAPaymentState: "unpaid", teamBPaymentState: "unpaid",
        lineupA: [String(payerId)], lineupB: [String(opponentId)],
        confirmedVenue: { zoneId: String(venueId), venueName: "Approved pilot venue" }, zoneId: venueId,
        createdAt: now, updatedAt: now });
      return { challengeId };
    });
    challengeId = teams.challengeId;
  }
  await t.run((ctx) => ctx.db.insert("payfastPilotBudgets", { pilotKey: "founder_controlled_2026_v1",
    attemptsReserved: 0, grossReservedMinor: 0, initiationEnabled: true, createdAt: now, updatedAt: now }));
  vi.stubEnv("PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST", String(payerId));
  vi.stubEnv("PAYFAST_PRODUCTION_VENUE_ALLOWLIST", String(venueId));
  return { t, payerId, payerAuthId, payerEmail, venueId, challengeId };
}

async function completeReviewer(t: Awaited<ReturnType<typeof fixture>>["t"]) {
  const auth = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: {
    name: "Synthetic production reviewer", email: "synthetic-production-reviewer@example.test", emailVerified: true,
    createdAt: now, updatedAt: now,
  } } });
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: String(auth._id), token: "synthetic-production-review-session", expiresAt: Date.now() + 60_000,
    createdAt: now, updatedAt: now,
  } } });
  await t.run((ctx) => ctx.db.insert("users", { authId: String(auth._id), email: "synthetic-production-reviewer@example.test",
    fullName: "Synthetic production reviewer", username: "synthetic_production_reviewer", usernameLower: "synthetic_production_reviewer",
    accountType: "super_admin", role: "super_admin", isOnline: false, createdAt: now, updatedAt: now }));
}

async function clearJobs(t: Awaited<ReturnType<typeof fixture>>["t"], names: string[]) {
  await t.run(async (ctx) => {
    const jobs = await ctx.db.system.query("_scheduled_functions").collect();
    for (const job of jobs.filter((row) => names.some((name) => row.name.includes(name)))) await ctx.scheduler.cancel(job._id);
  });
}

async function reconcile(t: Awaited<ReturnType<typeof fixture>>["t"], attempt: { attemptId: string; basketId: string }, amountMinor: number) {
  await completeReviewer(t);
  const transactionId = `synthetic-${attempt.attemptId}-txn`;
  const requestId = `synthetic-${attempt.attemptId}-callback`;
  const inbox = await t.mutation(internal.payfastIpn.ingestPayFastProductionIpn, { basketId: attempt.basketId,
    transactionId, requestId, bodyRequestId: requestId, errorCode: "000", currency: "PKR",
    amount: (amountMinor / 100).toFixed(2), merchantReference: attempt.basketId,
    validationHash: await sha256(`${attempt.basketId}|${key}|${merchant}|000`) });
  const review = await t.mutation(api.admin.reconcilePayFastProductionPayment, {
    sessionToken: "synthetic-production-review-session", inboxId: inbox.inboxId, merchantId: merchant,
    basketId: attempt.basketId, transactionId, amountMinor, currency: "PKR",
    evidenceReference: `MP-${String(attempt.attemptId).slice(-12)}`, evidenceCheckedAt: Date.now(),
  });
  return { review, transactionId };
}

test("production wallet top-up uses the bounded quote, token, reviewed receipt and exactly-once wallet credit", async () => {
  const f = await fixture("topup");
  const actor = f.t.withIdentity({ subject: f.payerAuthId, email: f.payerEmail });
  const prepared = await actor.mutation(api.payments.prepareMyPayFastProductionTopUpAttempt, {
    amount: 50, venueId: f.venueId, intentRequestKey: "production-topup-intent", attemptRequestKey: "production-topup-attempt",
    pilotRequestKey: "production-topup-pilot-request",
  });
  expect(prepared).toMatchObject({ basketId: `PF${prepared.intentId}`, attemptsReserved: 1, grossReservedMinor: 5000 });
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ACCESS_TOKEN: "synthetic-topup-token" }),
    { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  const launch = await actor.action(api.payfastTokenAction.launchMyProductionHostedCheckout, { attemptId: prepared.attemptId });
  expect(launch.attemptId).toBe(prepared.attemptId);
  const grantHash = await sha256(new URL(launch.launchUrl).hash.slice(1));
  expect((await f.t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash }))?.fields)
    .toContainEqual({ name: "MERCHANT_ID", value: merchant });
  expect(await f.t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash })).toBeNull();
  const { review, transactionId } = await reconcile(f.t, { attemptId: prepared.attemptId, basketId: prepared.basketId }, 5000);
  await clearJobs(f.t, ["applyPayFastProductionReceipt"]);
  await f.t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: review.receiptId });
  await f.t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: review.receiptId });
  const status = await actor.query(api.payments.getMyPayFastProductionStatus, { attemptId: prepared.attemptId });
  const state = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.payerId), ledger: await ctx.db.query("walletTransactions").collect(),
    pilot: await ctx.db.query("payfastPilotAttempts").collect() }));
  expect(status).toMatchObject({ paymentStatus: "paid", applicationState: "applied", purpose: { kind: "wallet_topup" } });
  expect(state.user?.walletBalance).toBe(50);
  expect(state.ledger).toHaveLength(1);
  expect(state.ledger[0].metadata).toMatchObject({ provider: "payfast", environment: "production", paymentReceiptId: String(review.receiptId) });
  expect(state.pilot[0]).toMatchObject({ state: "paid", providerTransactionId: transactionId });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("production Team Challenge side funding keeps the quote bound and creates one wallet credit and one escrow hold", async () => {
  const f = await fixture("challenge");
  const actor = f.t.withIdentity({ subject: f.payerAuthId, email: f.payerEmail });
  const prepared = await actor.mutation(api.payments.prepareMyPayFastProductionTeamChallengeAttempt, {
    challengeId: f.challengeId!, side: "teamA", venueId: f.venueId,
    intentRequestKey: "production-challenge-intent", attemptRequestKey: "production-challenge-attempt",
    pilotRequestKey: "production-challenge-pilot-request",
  });
  expect(prepared).toMatchObject({ basketId: `PF${prepared.intentId}`, attemptsReserved: 1, grossReservedMinor: 1500 });
  await expect(actor.mutation(api.payments.prepareMyPayFastProductionTeamChallengeAttempt, {
    challengeId: f.challengeId!, side: "teamB", venueId: f.venueId, intentRequestKey: "production-team-b-intent",
    attemptRequestKey: "production-team-b-attempt", pilotRequestKey: "production-team-b-pilot-request",
  })).rejects.toThrow(/not available to this captain/i);
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ACCESS_TOKEN: "synthetic-challenge-token" }),
    { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  await actor.action(api.payfastTokenAction.launchMyProductionHostedCheckout, { attemptId: prepared.attemptId });
  const { review } = await reconcile(f.t, { attemptId: prepared.attemptId, basketId: prepared.basketId }, 1500);
  await clearJobs(f.t, ["applyPayFastProductionReceipt"]);
  await f.t.mutation(internal.payments.applyPayFastProductionReceipt, { receiptId: review.receiptId });
  await clearJobs(f.t, ["applyPayFastDomainReceipt"]);
  await f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: review.receiptId });
  await clearJobs(f.t, ["fulfillPayFastDomainReceipt"]);
  await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: review.receiptId });
  const state = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.payerId), challenge: await ctx.db.get(f.challengeId!),
    receipt: await ctx.db.get(review.receiptId), ledger: await ctx.db.query("walletTransactions").collect() }));
  expect(state.user).toMatchObject({ walletBalance: 0, walletHeldBalance: 15 });
  expect(state.challenge).toMatchObject({ teamAPaymentState: "held", teamAPayerUid: f.payerId, teamAAmountDue: 15 });
  expect(state.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "fulfilled" });
  expect(state.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
  expect(state.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
