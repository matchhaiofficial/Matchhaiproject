import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const { userId, otherId, teamId, challengeId } = await t.run(async (ctx) => {
    const user = (name: string) => ({ authId: name, email: `${name}@example.test`, fullName: "Synthetic Captain", username: name, usernameLower: name,
      accountType: "player" as const, isOnline: false, kycVerificationStatus: "verified" as const, walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const userId = await ctx.db.insert("users", user("refund_captain"));
    const otherId = await ctx.db.insert("users", user("refund_other"));
    const team = (captainUid: typeof userId, name: string) => ({ captainUid, name, nameLower: name.toLowerCase(), game: "cs2", captainUsername: name,
      memberUids: [String(captainUid)], memberCount: 1, maxMembers: 1, mainRosterSize: 1, status: "active" as const, createdAt: 1, updatedAt: 1 });
    const teamId = await ctx.db.insert("teams", team(userId, "Synthetic A"));
    const otherTeamId = await ctx.db.insert("teams", team(otherId, "Synthetic B"));
    const challengeId = await ctx.db.insert("teamChallenges", { challengerTeamId: teamId, challengerTeamName: "Synthetic A", opponentTeamId: otherTeamId,
      opponentTeamName: "Synthetic B", game: "cs2", status: "rejected", captainAUid: userId, captainBUid: otherId,
      teamAPaymentStatus: "paid", teamAPaymentAmount: 15, createdAt: 1000000, updatedAt: 1 });
    return { userId, otherId, teamId, challengeId };
  });
  const source = (amount = 15, reference = "synthetic-team-purchase", linked = true) => t.run((ctx) => ctx.db.insert("walletTransactions", {
    userId, type: "withdrawal", amount, status: "completed", reference,
    metadata: { flow: "team_challenge", side: "teamA", ...(linked ? { challengeId: String(challengeId) } : {}) }, createdAt: 1000000,
  }));
  const state = () => t.run(async (ctx) => ({ users: await ctx.db.query("users").take(10), challenge: await ctx.db.get(challengeId),
    ledger: await ctx.db.query("walletTransactions").take(2000), notifications: await ctx.db.query("notifications").take(20) }));
  return { t, actor: t.withIdentity({ subject: "refund_captain" }), userId, otherId, teamId, challengeId, source, state };
}

describe("legacy team original-payment refunds", () => {
  test("a historical paid marker without original payment cannot credit", async () => {
    const { actor, userId, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).rejects.toThrow(/review|evidence|original/i);
    expect(await state()).toEqual(before);
  });

  test("one proven original refunds exactly once", async () => {
    const { actor, userId, source, state } = await fixture();
    await source();
    expect(await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).toMatchObject({ creditedAmount: 15, repairedCount: 1 });
    const first = await state();
    expect(first.users.find((row) => row._id === userId)?.walletBalance).toBe(115);
    await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId });
    expect(await state()).toEqual(first);
  });

  test.each(["amount_mismatch", "ambiguous_original", "already_partial", "foreign_retry", "unlinked_fallback"])("%s cannot produce a new or falsely successful refund", async (mode) => {
    const { t, actor, userId, otherId, teamId, challengeId, source, state } = await fixture();
    const originalId = mode === "unlinked_fallback"
      ? await source(15, `team_challenge:create:${teamId}:synthetic-attempt`, false)
      : await source(mode === "amount_mismatch" ? 10 : 15);
    if (mode === "ambiguous_original") await source(15, "synthetic-second-purchase");
    if (mode === "already_partial" || mode === "foreign_retry") await t.run((ctx) => ctx.db.insert("walletTransactions", {
      userId: mode === "foreign_retry" ? otherId : userId, type: "refund", amount: mode === "foreign_retry" ? 15 : 5, status: "completed",
      reference: mode === "foreign_retry" ? `team_challenge_refund:${challengeId}:teamA` : "synthetic-partial-refund",
      metadata: { originalTransactionId: String(originalId), originalReference: "synthetic-team-purchase" }, createdAt: 2,
    }));
    const before = await state();
    await expect(actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("historical source cents are returned without rounding up", async () => {
    const { t, actor, userId, challengeId, source, state } = await fixture();
    await source(14.99);
    await t.run((ctx) => ctx.db.patch(challengeId, { teamAPaymentAmount: 14.99 }));
    expect(await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).toMatchObject({ creditedAmount: 14.99 });
    expect((await state()).users.find((row) => row._id === userId)?.walletBalance).toBe(114.99);
  });

  test("a valid historical completed refund is recognized without another credit", async () => {
    const { t, actor, userId, teamId, challengeId, source, state } = await fixture();
    const originalId = await source();
    await t.run(async (ctx) => {
      const challenge = await ctx.db.get(challengeId);
      await ctx.db.insert("walletTransactions", { userId, type: "refund", amount: 15, status: "completed",
        reference: `team_challenge_refund:${challengeId}:teamA`, metadata: { flow: "team_challenge", reason: "challenge_rejected", challengeId: String(challengeId),
          challengerTeamId: String(teamId), opponentTeamId: String(challenge?.opponentTeamId), originalTransactionId: String(originalId),
          originalReference: "synthetic-team-purchase", originalPaymentStatus: "paid" }, createdAt: 2 });
      await ctx.db.patch(userId, { walletBalance: 115 });
    });
    const before = await state();
    expect(await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).toMatchObject({ creditedAmount: 0, repairedCount: 1 });
    const after = await state();
    expect(after.users).toEqual(before.users);
    expect(after.ledger).toEqual(before.ledger);
  });

  test("repair reports cumulative historical cents exactly", async () => {
    const { t, actor, userId, challengeId, source } = await fixture();
    await source(0.1);
    await t.run(async (ctx) => {
      const challenge = await ctx.db.get(challengeId);
      if (!challenge) throw new Error("Missing synthetic challenge");
      await ctx.db.patch(challengeId, { teamAPaymentAmount: 0.1 });
      const { _id, _creationTime, ...record } = challenge;
      const secondId = await ctx.db.insert("teamChallenges", { ...record, teamAPaymentAmount: 0.2 });
      await ctx.db.insert("walletTransactions", { userId, type: "withdrawal", amount: 0.2, status: "completed", reference: "synthetic-cents-second",
        metadata: { flow: "team_challenge", side: "teamA", challengeId: String(secondId) }, createdAt: 1000000 });
    });
    expect(await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).toMatchObject({ creditedAmount: 0.3 });
  });

  test.each([false, true])("side-B and incomplete debits are not side-A payment proof (valid original %s)", async (validOriginal) => {
    const { t, actor, userId, challengeId, source, state } = await fixture();
    if (validOriginal) await source();
    const sideB = await source(15, "synthetic-side-b");
    const pending = await source(15, "synthetic-pending-debit");
    await t.run(async (ctx) => {
      await ctx.db.patch(sideB, { metadata: { flow: "team_challenge", side: "teamB", challengeId: String(challengeId) } });
      await ctx.db.patch(pending, { status: "pending" });
    });
    const before = await state();
    if (validOriginal) {
      expect(await actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).toMatchObject({ creditedAmount: 15 });
      expect((await state()).users.find((row) => row._id === userId)?.walletBalance).toBe(115);
    } else {
      await expect(actor.mutation(api.teamChallenges.repairRejectedRefundsForCaptain, { actorUid: userId })).rejects.toThrow(/review|original/i);
      expect(await state()).toEqual(before);
    }
  });
});
