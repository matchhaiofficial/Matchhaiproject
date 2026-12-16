import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture(kind: "booking_intent" | "team_challenge_hold" = "team_challenge_hold") {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const seeded = await t.run(async (ctx) => {
    const now = Date.now();
    const makeUser = (name: string, balance: number) => ({ authId: name, email: `${name}@example.test`, fullName: name,
      username: name, usernameLower: name, accountType: "player" as const, isOnline: false,
      kycVerificationStatus: "verified" as const, walletBalance: balance, walletHeldBalance: 0, playsCs2: true,
      skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: now } },
      createdAt: now, updatedAt: now });
    const userId = await ctx.db.insert("users", makeUser("payfast_domain_captain", 100));
    const opponentId = await ctx.db.insert("users", makeUser("payfast_domain_opponent", 100));
    const teamId = await ctx.db.insert("teams", { name: "Synthetic Team", nameLower: "synthetic team", game: "cs2", captainUid: userId,
      captainUsername: "payfast_domain_captain", memberUids: [String(userId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1,
      status: "active", createdAt: now, updatedAt: now });
    const opponentTeamId = await ctx.db.insert("teams", { name: "Synthetic Opponent", nameLower: "synthetic opponent", game: "cs2", captainUid: opponentId,
      captainUsername: "payfast_domain_opponent", memberUids: [String(opponentId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1,
      status: "active", createdAt: now, updatedAt: now });
    await ctx.db.insert("teamMembers", { teamId, odxerId: userId, username: "payfast_domain_captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: now });
    await ctx.db.insert("teamMembers", { teamId: opponentTeamId, odxerId: opponentId, username: "payfast_domain_opponent", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: now });
    const challengeId = await ctx.db.insert("teamChallenges", { challengerTeamId: teamId, challengerTeamName: "Synthetic Team",
      opponentTeamId, opponentTeamName: "Synthetic Opponent", game: "cs2", gameKey: "cs2", status: "accepted",
      captainAUid: userId, captainAName: "payfast_domain_captain", captainBUid: opponentId, captainBName: "payfast_domain_opponent",
      maxPlayers: 2, pricePerPlayer: 15, paymentMode: "paid", teamAPaymentState: "unpaid", teamBPaymentState: "unpaid",
      lineupA: [String(userId)], lineupB: [String(opponentId)], createdAt: now, updatedAt: now });
    const roomId = await ctx.db.insert("matchrooms", { hostUid: String(opponentId), hostName: "Host", game: "cs2", title: "Seat",
      status: "open", maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [{ slotId: "A1", status: "open" }], slotsB: [{ slotId: "B1", status: "open" }],
      scheduledStartAt: now + 5 * 86400000, createdAt: now, updatedAt: now });
    const bookingId = await ctx.db.insert("bookingIntents", { matchroomId: roomId, createdByUid: userId, side: "A",
      selectedSlots: [0], selectedSlotIds: ["A1"], status: "approved_pending_payment", paymentStatus: "unpaid",
      pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" }, createdAt: now, updatedAt: now });
    const amountMinor = 1500;
    const purpose = kind === "booking_intent" ? { kind, bookingIntentId: bookingId }
      : { kind, challengeId, side: "teamA" as const };
    const quote = kind === "booking_intent" ? { version: 1 as const, source: kind, bookingIntentId: bookingId,
      matchroomId: roomId, currency: "PKR" as const, amountMinor }
      : { version: 1 as const, source: "team_challenge" as const, challengeId, side: "teamA" as const,
        currency: "PKR" as const, amountMinor };
    const purposeIdentity = kind === "booking_intent" ? JSON.stringify([kind, String(bookingId)])
      : JSON.stringify([kind, String(challengeId), "teamA"]);
    const intentId = await ctx.db.insert("paymentIntents", { userId, environment: "sandbox", purpose, quote, state: "created",
      requestKey: `domain-${kind}`, requestIdentity: JSON.stringify([1, "payfast", "sandbox", purposeIdentity, amountMinor, "PKR"]),
      createdAt: now, updatedAt: now });
    const attemptId = await ctx.db.insert("paymentTransactions", { provider: "payfast", paymentIntentId: intentId,
      payfastMerchantId: "14833", attemptRequestKey: `attempt-${kind}`, environment: "sandbox",
      kind: kind === "booking_intent" ? "booking_intent" : "wallet_topup", status: "paid", userId,
      payfastTokenRequestState: "issued", amount: 15, amountMinor, currency: "PKR", orderRefNum: `PF${intentId}`, createdAt: now, updatedAt: now });
    const evidenceId = await ctx.db.insert("payfastIpnInbox", { attemptId, intentId, userId, basketId: `PF${intentId}`,
      environment: "sandbox", state: "verified", transactionId: `txn-${kind}`, requestId: `request-${kind}`,
      errorCode: "000", currency: "PKR", reportedAmount: "15.00", amountBinding: "static_qr", amountMatchesQuote: true,
      validationHash: `validation-${kind}`, issueCodes: [], fingerprint: `fingerprint-${kind}`, deliveryCount: 1, conflictCount: 0, firstReceivedAt: now,
      lastReceivedAt: now, lastRequestId: `request-${kind}` });
    const tokenIssueEventId = await ctx.db.insert("paymentEvents", { intentId, attemptId, kind: "payfast_token_issued",
      environment: "sandbox", createdAt: now });
    const receiptId = await ctx.db.insert("paymentReceipts", { intentId, attemptId, userId, provider: "payfast",
      environment: "sandbox", scope: "payfast_ipn_sandbox_v1", reference: `PF${intentId}`, verification: "payfast_ipn",
      outcome: "paid", merchantId: "14833", basketId: `PF${intentId}`, providerTransactionId: `txn-${kind}`,
      transactionIdProvenance: "ipn_field_not_common_hash_authenticated", amountVerificationBasis: "static_qr_validation_data",
      currency: "PKR", amountMinor, verificationEvidenceId: evidenceId, tokenIssueEventId, applicationState: "pending",
      fulfillmentState: "pending", createdAt: now, verifiedAt: now });
    await ctx.db.patch(attemptId, { receiptId });
    return { userId, opponentId, challengeId, roomId, bookingId, intentId, attemptId, receiptId };
  });
  return { t, ...seeded };
}

async function cancelQueuedFulfillment(t: Awaited<ReturnType<typeof fixture>>["t"]) {
  await t.run(async (ctx) => {
    const jobs = await ctx.db.system.query("_scheduled_functions").collect();
    for (const job of jobs.filter((item) => item.name.includes("fulfillPayFastDomainReceipt"))) {
      await ctx.scheduler.cancel(job._id);
    }
  });
}

describe("PayFast domain receipt application (isolated synthetic evidence)", () => {
  test("booking payment creates a direct booking hold, never a wallet deposit, and replays safely", async () => {
    const f = await fixture("booking_intent");
    const result = await f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId });
    expect(result.applicationState).toBe("pending");
    const ownerStatus = await f.t.withIdentity({ subject: "payfast_domain_captain" })
      .query(api.payments.getMyPayFastDomainStatus, { attemptId: f.attemptId });
    expect(ownerStatus).toMatchObject({ paymentStatus: "paid", applicationState: "pending", fulfillmentState: "pending" });
    await cancelQueuedFulfillment(f.t);
    await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
    const snapshot = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.userId), booking: await ctx.db.get(f.bookingId),
      receipt: await ctx.db.get(f.receiptId), ledger: await ctx.db.query("walletTransactions").collect() }));
    expect(snapshot.user).toMatchObject({ walletBalance: 100, walletHeldBalance: 15 });
    expect(snapshot.booking).toMatchObject({ status: "confirmed", paymentStatus: "paid", heldStatus: "held", heldAmount: 15 });
    expect(snapshot.ledger.filter((row) => row.type === "deposit")).toHaveLength(0);
    expect(snapshot.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    expect(snapshot.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "fulfilled" });
    const finalStatus = await f.t.withIdentity({ subject: "payfast_domain_captain" })
      .query(api.payments.getMyPayFastDomainStatus, { attemptId: f.attemptId });
    expect(finalStatus).toMatchObject({ paymentStatus: "paid", applicationState: "applied", fulfillmentState: "fulfilled" });
  }, 30000);

  test("Team Challenge credits once, holds once, and duplicate application is idempotent", async () => {
    const f = await fixture();
    const [first, second] = await Promise.all([
      f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId }),
      f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId }),
    ]);
    expect(first.receiptId).toBe(second.receiptId);
    await cancelQueuedFulfillment(f.t);
    await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
    const state = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.userId), challenge: await ctx.db.get(f.challengeId),
      receipt: await ctx.db.get(f.receiptId), ledger: await ctx.db.query("walletTransactions").collect() }));
    expect(state.user).toMatchObject({ walletBalance: 100, walletHeldBalance: 15 });
    expect(state.challenge).toMatchObject({ teamAPaymentState: "held", teamAPayerUid: f.userId, teamAAmountDue: 15 });
    expect(state.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(state.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    expect(state.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "fulfilled" });
  });

  test("ineligible Team Challenge keeps the verified amount as wallet credit only", async () => {
    const f = await fixture();
    await f.t.run((ctx) => ctx.db.insert("userBlocks", { userId: f.opponentId, blockedUserId: f.userId,
      source: "user_action", createdAt: Date.now() }));
    await f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId });
    await cancelQueuedFulfillment(f.t);
    await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
    const state = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.userId), challenge: await ctx.db.get(f.challengeId),
      receipt: await ctx.db.get(f.receiptId), ledger: await ctx.db.query("walletTransactions").collect() }));
    expect(state.user).toMatchObject({ walletBalance: 115, walletHeldBalance: 0 });
    expect(state.challenge).toMatchObject({ teamAPaymentState: "unpaid" });
    expect(state.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(state.ledger.filter((row) => row.type === "hold")).toHaveLength(0);
    expect(state.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "wallet_credit_only" });
  });

  test.each(["cancelled", "expired"] as const)(
    "%s booking credits the paid receipt once without confirming the unavailable booking",
    async (unavailableState) => {
      const f = await fixture("booking_intent");
      await f.t.run(async (ctx) => {
        if (unavailableState === "cancelled") await ctx.db.patch(f.roomId, { status: "cancelled" });
        else await ctx.db.patch(f.bookingId, { expiresAt: Date.now() - 1000 });
      });
      await f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId });
      await cancelQueuedFulfillment(f.t);
      const first = await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
      const replay = await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
      const state = await f.t.run(async (ctx) => ({ user: await ctx.db.get(f.userId), booking: await ctx.db.get(f.bookingId),
        attempt: await ctx.db.get(f.attemptId), receipt: await ctx.db.get(f.receiptId),
        ledger: await ctx.db.query("walletTransactions").collect() }));
      expect(first.applicationState).toBe("applied");
      expect(replay.applicationState).toBe("applied");
      expect(state.user).toMatchObject({ walletBalance: 115, walletHeldBalance: 0 });
      expect(state.booking).not.toMatchObject({ status: "confirmed", paymentStatus: "paid" });
      expect(state.ledger).toHaveLength(1);
      expect(state.ledger[0]).toMatchObject({ userId: f.userId, type: "deposit", status: "completed", amount: 15,
        reference: `payment-receipt:${f.receiptId}`, metadata: { paymentPurpose: "booking_intent", paymentReceiptId: String(f.receiptId) } });
      expect(state.receipt).toMatchObject({ applicationState: "applied", fulfillmentState: "wallet_credit_only",
        walletTransactionId: state.ledger[0]._id, fulfillmentErrorCode: "BOOKING_UNAVAILABLE_WALLET_CREDITED" });
      expect(state.attempt?.processedAt).toBe(state.receipt?.appliedAt);
    },
  );

  test("conflicting cross-account booking recovery reference stays in review without credit", async () => {
    const f = await fixture("booking_intent");
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.roomId, { status: "cancelled" });
      await ctx.db.insert("walletTransactions", { userId: f.opponentId, type: "deposit", amount: 15,
        status: "completed", reference: `payment-receipt:${f.receiptId}`,
        metadata: { paymentReceiptId: String(f.receiptId), paymentIntentId: String(f.intentId),
          provider: "payfast", verification: "payfast_ipn", paymentPurpose: "booking_intent" }, createdAt: Date.now() });
    });
    await f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId });
    await cancelQueuedFulfillment(f.t);
    const result = await f.t.mutation(internal.payments.fulfillPayFastDomainReceipt, { receiptId: f.receiptId });
    const state = await f.t.run(async (ctx) => ({ owner: await ctx.db.get(f.userId), other: await ctx.db.get(f.opponentId),
      receipt: await ctx.db.get(f.receiptId), ledger: await ctx.db.query("walletTransactions").collect() }));
    expect(result.applicationState).toBe("review");
    expect(state.owner).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(state.other).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
    expect(state.ledger).toHaveLength(1);
    expect(state.receipt).toMatchObject({ applicationState: "review", fulfillmentState: "review",
      fulfillmentErrorCode: "BOOKING_RECOVERY_LEDGER_CONFLICT" });
    expect(state.receipt?.walletTransactionId).toBeUndefined();
  }, 30000);

  test.each(["cross_account", "amount_mismatch", "currency_mismatch", "cross_purpose"] as const)(
    "rejects %s receipt linkage before financial writes", async (corruption) => {
      const f = await fixture();
      await f.t.run(async (ctx) => {
        if (corruption === "cross_account") await ctx.db.patch(f.receiptId, { userId: f.opponentId });
        if (corruption === "amount_mismatch") {
          await ctx.db.patch(f.receiptId, { amountMinor: 1600 });
          await ctx.db.patch(f.attemptId, { amountMinor: 1600, amount: 16 });
        }
        if (corruption === "currency_mismatch") await ctx.db.patch(f.attemptId, { currency: "USD" });
        if (corruption === "cross_purpose") {
          const wrongIntent = await ctx.db.insert("paymentIntents", { userId: f.userId, environment: "sandbox",
            purpose: { kind: "wallet_topup" }, quote: { version: 1, source: "customer_topup", currency: "PKR", amountMinor: 1500 },
            state: "created", requestKey: "wrong-purpose", requestIdentity: "wrong-purpose", createdAt: Date.now(), updatedAt: Date.now() });
          await ctx.db.patch(f.receiptId, { intentId: wrongIntent });
        }
      });
      await expect(f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId })).rejects.toThrow(/verified|linkage|review/i);
      expect(await f.t.run((ctx) => ctx.db.query("walletTransactions").collect())).toHaveLength(0);
    });

  test.each(["staging", "production"] as const)("rejects local financial application in %s runtime", async (runtime) => {
    const f = await fixture();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MATCHHAI_ENV", runtime);
    vi.stubEnv("CONVEX_DEPLOYMENT", runtime === "production" ? "prod:payfast" : "dev:staging");
    await expect(f.t.mutation(internal.payments.applyPayFastDomainReceipt, { receiptId: f.receiptId })).rejects.toThrow(/disabled/i);
    expect(await f.t.run((ctx) => ctx.db.query("walletTransactions").collect())).toHaveLength(0);
  });
});
