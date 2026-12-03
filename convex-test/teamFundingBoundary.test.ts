import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const seeded = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { authId: "team-funding-owner", email: "team@example.test", fullName: "Synthetic Captain",
      username: "team_captain", usernameLower: "team_captain", accountType: "player", isOnline: false, kycVerificationStatus: "verified",
      walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const opponentId = await ctx.db.insert("users", { authId: "team-funding-opponent", email: "opponent@example.test", fullName: "Synthetic Opponent",
      username: "team_opponent", usernameLower: "team_opponent", accountType: "player", isOnline: false, kycVerificationStatus: "verified",
      walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const teamId = await ctx.db.insert("teams", { name: "Synthetic Team", nameLower: "synthetic team", game: "cs2", captainUid: userId,
      captainUsername: "team_captain", memberUids: [String(userId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1 });
    const opponentTeamId = await ctx.db.insert("teams", { name: "Synthetic Opponent", nameLower: "synthetic opponent", game: "cs2", captainUid: opponentId,
      captainUsername: "team_opponent", memberUids: [String(opponentId)], memberCount: 1, maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("teamMembers", { teamId, odxerId: userId, username: "team_captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1 });
    await ctx.db.insert("teamMembers", { teamId: opponentTeamId, odxerId: opponentId, username: "team_opponent", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1 });
    const challengeId = await ctx.db.insert("teamChallenges", { challengerTeamId: teamId, challengerTeamName: "Synthetic Team", opponentTeamId,
      opponentTeamName: "Synthetic Opponent", game: "cs2", gameKey: "cs2", status: "accepted", captainAUid: userId, captainAName: "team_captain",
      captainBUid: opponentId, captainBName: "team_opponent", maxPlayers: 2, pricePerPlayer: 15, paymentMode: "paid", teamAPaymentState: "unpaid",
      teamBPaymentState: "unpaid", lineupA: [String(userId)], lineupB: [String(opponentId)], createdAt: 1, updatedAt: 1 });
    return { userId, opponentId, challengeId };
  });
  const args = { userId: seeded.userId, challengeId: seeded.challengeId, side: "teamA" as const, amount: 15, orderRefNum: "synthetic-team-order" };
  const seedFunding = async (applyCredit = true) => {
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", { provider: "easypaisa", kind: "wallet_topup", status: "pending",
      userId: seeded.userId, amount: 15, currency: "PKR", orderRefNum: args.orderRefNum, checkoutToken: "synthetic-team-token", appReturnUrl: "matchhai://wallet",
      providerPayload: { checkoutContext: { teamChallengeHold: { challengeId: String(seeded.challengeId), side: "teamA", captainUid: seeded.userId, amount: 15 } } }, createdAt: 1, updatedAt: 1 }));
    if (applyCredit) await t.mutation(internal.wallet.addFunds, { userId: seeded.userId, amount: 15, reference: `easypaisa:${args.orderRefNum}`,
      metadata: { provider: "easypaisa", source: "wallet_topup", transactionId: String(paymentId), orderRefNum: args.orderRefNum } });
    return paymentId;
  };
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(seeded.userId), challenge: await ctx.db.get(seeded.challengeId),
    ledger: await ctx.db.query("walletTransactions").take(20), notifications: await ctx.db.query("notifications").take(20) }));
  return { t, ...seeded, args, seedFunding, state };
}

describe("team provider funding authority", () => {
  test("an internal provider reference alone cannot reserve existing wallet funds", async () => {
    const { t, args, state } = await fixture();
    const before = await state();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: false });
    expect(await state()).toEqual(before);
  });

  test("matching stored purpose and deposit reserve once", async () => {
    const { t, args, seedFunding, state } = await fixture();
    await seedFunding();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: true, amount: 15 });
    const first = await state();
    expect(first.user).toMatchObject({ walletBalance: 100, walletHeldBalance: 15 });
    expect(first.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: true, alreadyApplied: true });
    expect(await state()).toEqual(first);
  });

  test("a block before provider hold keeps the verified top-up as wallet credit", async () => {
    const { t, args, userId, opponentId, seedFunding, state } = await fixture();
    await seedFunding();
    await t.run((ctx) => ctx.db.insert("userBlocks", {
      userId: opponentId,
      blockedUserId: userId,
      source: "user_action",
      createdAt: 2,
    }));
    const before = await state();

    const update = { orderRefNum: args.orderRefNum, source: "inquiry" as const, snapshot: { transactionStatus: "SUCCESS", responseCode: "0000",
      rawPayload: syntheticLegacyInquiryEvidence(args.orderRefNum, 15, "synthetic-blocked-team-receipt") } };
    expect(await t.mutation(internal.easypaisa.applyProviderUpdate, update)).toMatchObject({ status: "paid" });

    const after = await state();
    expect(after.user).toMatchObject({ walletBalance: 115, walletHeldBalance: 0 });
    expect(after.challenge).toMatchObject({ teamAPaymentState: "unpaid" });
    expect(after.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(after.ledger.filter((row) => row.type === "hold")).toHaveLength(0);
    const payment = await t.run((ctx) => ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", args.orderRefNum)).unique());
    expect(payment).toMatchObject({ status: "paid", providerPayload: { teamChallengeHold: { status: "wallet_credit_only" } } });

    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    expect(await state()).toEqual(after);
    expect(before.user).toMatchObject({ walletBalance: 115, walletHeldBalance: 0 });
  });

  test("stored payment without a completed deposit cannot reserve", async () => {
    const { t, args, seedFunding, state } = await fixture();
    await seedFunding(false);
    const before = await state();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: false });
    expect(await state()).toEqual(before);
  });

  test("a held state marker without original hold evidence is not payment proof", async () => {
    const { t, args, challengeId, userId, seedFunding, state } = await fixture();
    await seedFunding();
    await t.run((ctx) => ctx.db.patch(challengeId, { teamAPaymentState: "held", teamAPayerUid: userId, teamAAmountDue: 15,
      teamAHoldReference: `team_challenge_hold:${challengeId}:teamA` }));
    const before = await state();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: false });
    expect(await state()).toEqual(before);
  });

  test.each(["released", "captured_missing", "captured_valid", "captured_conflict"])("existing hold replay checks its resolution history: %s", async (resolution) => {
    const { t, args, challengeId, userId, seedFunding, state } = await fixture();
    await seedFunding();
    await t.mutation(internal.teamChallenges.holdSideFromProvider, args);
    const originalHoldReference = `team_challenge_hold:${challengeId}:teamA`;
    if (resolution === "released") await t.mutation(internal.wallet.releaseHeldFunds, { userId, amount: 15,
      reference: "synthetic-released-hold", originalHoldReference });
    if (resolution === "captured_valid" || resolution === "captured_conflict") await t.mutation(internal.wallet.captureHeldFunds, { userId, amount: 15,
      reference: `team_challenge_capture:${challengeId}:teamA`, originalHoldReference });
    if (resolution === "captured_conflict") await t.run((ctx) => ctx.db.insert("walletTransactions", { userId, type: "hold_release", amount: 15,
      status: "completed", reference: "synthetic-conflicting-release", metadata: { originalHoldReference }, createdAt: 1 }));
    if (resolution !== "released") await t.run((ctx) => ctx.db.patch(challengeId, { teamAPaymentState: "captured" }));
    const before = await state();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, args)).toMatchObject({ held: resolution === "captured_valid" });
    expect(await state()).toEqual(before);
  });

  test.each([false, true])("complete synthetic inquiry credits once and respects current KYC (revoked %s)", async (revoked) => {
    const { t, args, userId, seedFunding, state } = await fixture();
    const paymentId = await seedFunding(false);
    if (revoked) await t.run((ctx) => ctx.db.patch(userId, { kycVerificationStatus: "pending" }));
    const update = { orderRefNum: args.orderRefNum, source: "inquiry" as const, snapshot: { transactionStatus: "SUCCESS", responseCode: "0000",
      rawPayload: syntheticLegacyInquiryEvidence(args.orderRefNum, 15, "synthetic-team-receipt") } };
    expect(await t.mutation(internal.easypaisa.applyProviderUpdate, update)).toMatchObject({ status: "paid" });
    const first = await state();
    expect(first.user).toMatchObject({ walletBalance: revoked ? 115 : 100, walletHeldBalance: revoked ? 0 : 15 });
    expect(first.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(first.ledger.filter((row) => row.type === "hold")).toHaveLength(revoked ? 0 : 1);
    expect(await t.run((ctx) => ctx.db.get(paymentId))).toMatchObject({ status: "paid",
      providerPayload: { teamChallengeHold: { status: revoked ? "wallet_credit_only" : "held" } } });
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const replay = await state();
    expect(replay.user).toEqual(first.user);
    expect(replay.ledger).toEqual(first.ledger);
    expect(replay.challenge).toEqual(first.challenge);
  });

  test.each(["wrong_side", "plain_topup", "mixed_purpose", "wrong_currency", "unverified", "fractional_amount"])("rejects %s without changing credited funds", async (change) => {
    const { t, userId, args, seedFunding, state } = await fixture();
    const paymentId = await seedFunding();
    await t.run(async (ctx) => {
      const row = await ctx.db.get(paymentId);
      const context = row?.providerPayload.checkoutContext;
      if (change === "wrong_side") await ctx.db.patch(paymentId, { providerPayload: { checkoutContext: { teamChallengeHold: { ...context.teamChallengeHold, side: "teamB" } } } });
      if (change === "plain_topup") await ctx.db.patch(paymentId, { providerPayload: { checkoutContext: {} } });
      if (change === "mixed_purpose") await ctx.db.patch(paymentId, { providerPayload: { checkoutContext: { ...context, matchroomCreateArgs: {} } } });
      if (change === "wrong_currency") await ctx.db.patch(paymentId, { currency: "USD" });
      if (change === "unverified") await ctx.db.patch(userId, { kycVerificationStatus: "pending" });
    });
    const before = await state();
    expect(await t.mutation(internal.teamChallenges.holdSideFromProvider, { ...args, amount: change === "fractional_amount" ? 14.99 : 15 })).toMatchObject({ held: false });
    expect(await state()).toEqual(before);
  });
});
