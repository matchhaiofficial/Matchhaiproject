import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

function player(authId: string, username: string) {
  return {
    authId,
    email: `${username}@example.test`,
    fullName: username,
    username,
    usernameLower: username.toLowerCase(),
    accountType: "player" as const,
    role: "player",
    isOnline: false,
    isVerified: true,
    kycVerificationStatus: "verified" as const,
    walletBalance: 1000,
    playsCs2: true,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
    accountStatus: "active" as const,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("PRIV-001 team challenge admission", () => {
  test.each([
    ["opposing lineup members", "lineup"],
    ["opposing captains", "captains"],
    ["captain and opposing lineup member", "captain_to_lineup"],
  ] as const)("%s block prevents linked room creation without challenge or wallet changes", async (_label, blockCase) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainA = await ctx.db.insert("users", player("challenge-captain-a", "captain_a"));
      const playerA = await ctx.db.insert("users", player("challenge-player-a", "player_a"));
      const captainB = await ctx.db.insert("users", player("challenge-captain-b", "captain_b"));
      const playerB = await ctx.db.insert("users", player("challenge-player-b", "player_b"));
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: captainA,
        name: "Synthetic Challenge Venue",
        status: "active",
        games: ["cs2"],
        branches: [{ id: "branch-1", name: "Synthetic Branch" }],
        createdAt: 1,
        updatedAt: 1,
      });
      const teamAId = await ctx.db.insert("teams", {
        name: "Team A", nameLower: "team a", game: "cs2", captainUid: captainA, captainUsername: "captain_a",
        memberUids: [String(captainA), String(playerA)], memberCount: 2, maxMembers: 2, mainRosterSize: 2,
        status: "active", createdAt: 1, updatedAt: 1,
      });
      const teamBId = await ctx.db.insert("teams", {
        name: "Team B", nameLower: "team b", game: "cs2", captainUid: captainB, captainUsername: "captain_b",
        memberUids: [String(captainB), String(playerB)], memberCount: 2, maxMembers: 2, mainRosterSize: 2,
        status: "active", createdAt: 1, updatedAt: 1,
      });
      const challengeId = await ctx.db.insert("teamChallenges", {
        challengerTeamId: teamAId,
        opponentTeamId: teamBId,
        challengerTeamName: "Team A",
        opponentTeamName: "Team B",
        game: "cs2",
        gameKey: "cs2",
        status: "venue_confirmed",
        captainAUid: captainA,
        captainAName: "captain_a",
        captainBUid: captainB,
        captainBName: "captain_b",
        lineupA: [String(captainA), String(playerA)],
        lineupB: [String(captainB), String(playerB)],
        maxPlayers: 4,
        pricePerPlayer: 500,
        teamAPaymentState: "held",
        teamBPaymentState: "held",
        teamAPayerUid: captainA,
        teamBPayerUid: captainB,
        teamAAmountDue: 1000,
        teamBAmountDue: 1000,
        confirmedVenue: { zoneId, branchId: "branch-1", venueName: "Synthetic Challenge Venue" },
        captainVenueChoices: {
          [String(captainA)]: { zoneId, branchId: "branch-1" },
          [String(captainB)]: { zoneId, branchId: "branch-1" },
        },
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.patch(challengeId, {
        teamAHoldReference: `team_challenge_hold:${String(challengeId)}:teamA`,
        teamBHoldReference: `team_challenge_hold:${String(challengeId)}:teamB`,
      });
      const [userId, blockedUserId] = blockCase === "lineup"
        ? [playerA, playerB]
        : blockCase === "captains"
          ? [captainB, captainA]
          : [captainA, playerB];
      await ctx.db.insert("userBlocks", {
        userId,
        blockedUserId,
        source: "user_action",
        createdAt: 2,
      });
      return { challengeId, captainA, playerA, captainB, playerB };
    });

    for (const [userId, side] of [[fixture.captainA, "teamA"], [fixture.captainB, "teamB"]] as const) {
      await t.mutation(internal.wallet.holdFunds, {
        userId,
        amount: 1000,
        reference: `team_challenge_hold:${String(fixture.challengeId)}:${side}`,
        metadata: { source: "team_challenge_hold", challengeId: String(fixture.challengeId), side },
      });
    }

    const before = await t.run(async (ctx) => ({
      challenge: await ctx.db.get(fixture.challengeId),
      rooms: await ctx.db.query("matchrooms").take(10),
      notifications: await ctx.db.query("notifications").take(20),
      users: await Promise.all([fixture.captainA, fixture.playerA, fixture.captainB, fixture.playerB].map((id) => ctx.db.get(id))),
      ledger: await ctx.db.query("walletTransactions").take(20),
    }));

    await expect(t.mutation(internal.matchrooms.createTeamChallengeMatchroom, { challengeId: fixture.challengeId }))
      .rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    expect(await t.run(async (ctx) => ({
      challenge: await ctx.db.get(fixture.challengeId),
      rooms: await ctx.db.query("matchrooms").take(10),
      notifications: await ctx.db.query("notifications").take(20),
      users: await Promise.all([fixture.captainA, fixture.playerA, fixture.captainB, fixture.playerB].map((id) => ctx.db.get(id))),
      ledger: await ctx.db.query("walletTransactions").take(20),
    }))).toEqual(before);
  });

  test("a block created after challenge acceptance prevents a new captain hold", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainA = await ctx.db.insert("users", player("funded-challenge-captain-a", "funded_captain_a"));
      const captainB = await ctx.db.insert("users", player("funded-challenge-captain-b", "funded_captain_b"));
      const teamAId = await ctx.db.insert("teams", {
        name: "Funding Team A", nameLower: "funding team a", game: "cs2", captainUid: captainA,
        captainUsername: "funded_captain_a", memberUids: [String(captainA)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      const teamBId = await ctx.db.insert("teams", {
        name: "Funding Team B", nameLower: "funding team b", game: "cs2", captainUid: captainB,
        captainUsername: "funded_captain_b", memberUids: [String(captainB)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      for (const [teamId, uid, username] of [
        [teamAId, captainA, "funded_captain_a"],
        [teamBId, captainB, "funded_captain_b"],
      ] as const) {
        await ctx.db.insert("teamMembers", {
          teamId, odxerId: uid, username, role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1,
        });
      }
      const challengeId = await ctx.db.insert("teamChallenges", {
        challengerTeamId: teamAId, challengerTeamName: "Funding Team A",
        opponentTeamId: teamBId, opponentTeamName: "Funding Team B",
        game: "cs2", gameKey: "cs2", status: "accepted",
        captainAUid: captainA, captainAName: "funded_captain_a",
        captainBUid: captainB, captainBName: "funded_captain_b",
        lineupA: [String(captainA)], lineupB: [String(captainB)], maxPlayers: 2,
        pricePerPlayer: 500, paymentMode: "paid", teamAPaymentState: "unpaid", teamBPaymentState: "unpaid",
        teamAAmountDue: 500, teamBAmountDue: 500, createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", {
        userId: captainB, blockedUserId: captainA, source: "user_action", createdAt: 2,
      });
      return { challengeId, captainA, captainB };
    });

    const before = await t.run(async (ctx) => ({
      challenge: await ctx.db.get(fixture.challengeId),
      users: await Promise.all([fixture.captainA, fixture.captainB].map((id) => ctx.db.get(id))),
      ledger: await ctx.db.query("walletTransactions").take(20),
    }));

    await expect(t.withIdentity({ subject: "funded-challenge-captain-a" }).mutation(
      api.teamChallenges.payTeamChallengeSideFromWallet,
      { challengeId: fixture.challengeId, actorUid: fixture.captainA },
    )).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    expect(await t.run(async (ctx) => ({
      challenge: await ctx.db.get(fixture.challengeId),
      users: await Promise.all([fixture.captainA, fixture.captainB].map((id) => ctx.db.get(id))),
      ledger: await ctx.db.query("walletTransactions").take(20),
    }))).toEqual(before);
  });

  test("a block created after a legacy challenge is sent prevents acceptance", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainA = await ctx.db.insert("users", player("pending-challenge-captain-a", "pending_captain_a"));
      const captainB = await ctx.db.insert("users", player("pending-challenge-captain-b", "pending_captain_b"));
      const teamAId = await ctx.db.insert("teams", {
        name: "Pending Team A", nameLower: "pending team a", game: "cs2", captainUid: captainA,
        captainUsername: "pending_captain_a", memberUids: [String(captainA)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      const teamBId = await ctx.db.insert("teams", {
        name: "Pending Team B", nameLower: "pending team b", game: "cs2", captainUid: captainB,
        captainUsername: "pending_captain_b", memberUids: [String(captainB)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      return { captainA, captainB, teamAId, teamBId };
    });

    const challengeId = await t.withIdentity({ subject: "pending-challenge-captain-a" }).mutation(api.teamChallenges.create, {
      challengerTeamId: fixture.teamAId,
      opponentTeamId: fixture.teamBId,
      game: "cs2",
    });
    await t.run((ctx) => ctx.db.insert("userBlocks", {
      userId: fixture.captainB,
      blockedUserId: fixture.captainA,
      source: "user_action",
      createdAt: 2,
    }));
    const before = await t.run(async (ctx) => ({
      challenge: await ctx.db.get(challengeId),
      notifications: await ctx.db.query("notifications").take(20),
    }));

    await expect(t.withIdentity({ subject: "pending-challenge-captain-b" }).mutation(api.teamChallenges.respond, {
      challengeId,
      accept: true,
      actorUid: fixture.captainB,
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    expect(await t.run(async (ctx) => ({
      challenge: await ctx.db.get(challengeId),
      notifications: await ctx.db.query("notifications").take(20),
    }))).toEqual(before);
  });

  test("a full challenge cannot be created when its selected lineup conflicts with the opposing captain", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainA = await ctx.db.insert("users", player("full-challenge-captain-a", "full_captain_a"));
      const captainB = await ctx.db.insert("users", player("full-challenge-captain-b", "full_captain_b"));
      const teamAId = await ctx.db.insert("teams", {
        name: "Full Team A", nameLower: "full team a", game: "cs2", captainUid: captainA,
        captainUsername: "full_captain_a", memberUids: [String(captainA)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      const teamBId = await ctx.db.insert("teams", {
        name: "Full Team B", nameLower: "full team b", game: "cs2", captainUid: captainB,
        captainUsername: "full_captain_b", memberUids: [String(captainB)], memberCount: 1,
        maxMembers: 1, mainRosterSize: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("teamMembers", {
        teamId: teamAId, odxerId: captainA, username: "full_captain_a", role: "captain",
        rosterRole: "main", rosterOrder: 0, joinedAt: 1,
      });
      await ctx.db.insert("userBlocks", {
        userId: captainB, blockedUserId: captainA, source: "user_action", createdAt: 2,
      });
      return { captainA, captainB, teamAId, teamBId };
    });
    const before = await t.run(async (ctx) => ({
      challenges: await ctx.db.query("teamChallenges").take(10),
      notifications: await ctx.db.query("notifications").take(10),
    }));

    await expect(t.withIdentity({ subject: "full-challenge-captain-a" }).mutation(api.teamChallenges.createFull, {
      challengerTeamId: fixture.teamAId,
      challengerTeamName: "Full Team A",
      opponentTeamId: fixture.teamBId,
      opponentTeamName: "Full Team B",
      game: "cs2",
      status: "pending",
      captainAUid: fixture.captainA,
      captainAName: "full_captain_a",
      captainBUid: fixture.captainB,
      captainBName: "full_captain_b",
      gameKey: "cs2",
      maxPlayers: 2,
      lineupA: [String(fixture.captainA)],
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    expect(await t.run(async (ctx) => ({
      challenges: await ctx.db.query("teamChallenges").take(10),
      notifications: await ctx.db.query("notifications").take(10),
    }))).toEqual(before);
  });

  test("a later captain block prevents new messages in the existing challenge chat", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainA = await ctx.db.insert("users", player("chat-block-captain-a", "chat_captain_a"));
      const captainB = await ctx.db.insert("users", player("chat-block-captain-b", "chat_captain_b"));
      const teamAId = await ctx.db.insert("teams", {
        name: "Chat Team A", nameLower: "chat team a", game: "cs2", captainUid: captainA,
        captainUsername: "chat_captain_a", memberUids: [String(captainA)], memberCount: 1,
        maxMembers: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      const teamBId = await ctx.db.insert("teams", {
        name: "Chat Team B", nameLower: "chat team b", game: "cs2", captainUid: captainB,
        captainUsername: "chat_captain_b", memberUids: [String(captainB)], memberCount: 1,
        maxMembers: 1, status: "active", createdAt: 1, updatedAt: 1,
      });
      const challengeId = await ctx.db.insert("teamChallenges", {
        challengerTeamId: teamAId,
        opponentTeamId: teamBId,
        challengerTeamName: "Chat Team A",
        opponentTeamName: "Chat Team B",
        game: "cs2",
        status: "accepted",
        captainAUid: captainA,
        captainAName: "chat_captain_a",
        captainBUid: captainB,
        captainBName: "chat_captain_b",
        createdAt: 1,
        updatedAt: 1,
      });
      const chatId = String(challengeId);
      await ctx.db.insert("teamChallengeChats", {
        chatId,
        challengeId,
        participantUids: [captainA, captainB],
        pinnedMessageIds: [],
        updatedAt: 1,
        createdAt: 1,
      });
      await ctx.db.insert("teamChallengeChatMembers", {
        chatId,
        userId: captainA,
        joinedAt: 1,
        lastReadAt: 1,
        unreadCount: 1,
        updatedAt: 1,
      });
      const messageId = await ctx.db.insert("teamChallengeChatMessages", {
        chatId,
        senderUid: String(captainA),
        senderName: "chat_captain_a",
        text: "Before block",
        createdAt: Date.now(),
      });
      await ctx.db.insert("userBlocks", {
        userId: captainB,
        blockedUserId: captainA,
        source: "user_action",
        createdAt: 2,
      });
      return { captainA, challengeId, messageId };
    });

    const captain = t.withIdentity({ subject: "chat-block-captain-a" });
    const chatId = String(fixture.challengeId);
    await expect(captain.mutation(api.teamChallengeChat.sendMessage, {
      chatId: String(fixture.challengeId),
      text: "Must not reach the blocked captain",
    })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.mutation(api.teamChallengeChat.generateChatUploadUrl, { chatId })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.mutation(api.teamChallengeChat.toggleReaction, { messageId: fixture.messageId, emoji: "👍" })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.mutation(api.teamChallengeChat.editMessage, { messageId: fixture.messageId, newContent: "Changed after block" })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.mutation(api.teamChallengeChat.pinMessage, { chatId, messageId: String(fixture.messageId) })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.mutation(api.teamChallengeChat.unpinMessage, { chatId, messageId: String(fixture.messageId) })).rejects.toThrow(/challenge chat is no longer available/i);
    await expect(captain.query(api.teamChallengeChat.getAccess, { chatId })).resolves.toMatchObject({ status: "blocked" });
    await expect(captain.query(api.teamChallengeChat.getChat, { chatId })).rejects.toThrow(/chat is no longer available/i);
    await expect(captain.query(api.teamChallengeChat.listMessages, { chatId })).rejects.toThrow(/chat is no longer available/i);
    await expect(captain.query(api.teamChallengeChat.listForMe, {})).resolves.toEqual([]);
    await expect(captain.mutation(api.teamChallengeChat.markRead, { chatId })).rejects.toThrow(/chat is no longer available/i);

    const after = await t.run(async (ctx) => ({
      chat: await ctx.db.query("teamChallengeChats").withIndex("by_chatId", (q) => q.eq("chatId", String(fixture.challengeId))).unique(),
      membership: await ctx.db.query("teamChallengeChatMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", String(fixture.challengeId)).eq("userId", fixture.captainA)).unique(),
      messages: await ctx.db.query("teamChallengeChatMessages").withIndex("by_chatId", (q) => q.eq("chatId", String(fixture.challengeId))).take(10),
      sender: await ctx.db.get(fixture.captainA),
    }));
    expect(after.chat?.lastMessage).toBeUndefined();
    expect(after.membership?.lastReadAt).toBe(1);
    expect(after.membership?.unreadCount).toBe(1);
    expect(after.chat?.pinnedMessageIds).toEqual([]);
    expect(after.messages).toHaveLength(1);
    expect(after.messages[0].text).toBe("Before block");
    expect(after.messages[0].reactions).toBeUndefined();
    expect(after.messages[0].editedAt).toBeUndefined();
    expect(after.sender?.isOnline).toBe(false);
    expect(after.sender?.lastActiveAt).toBeUndefined();
  }, 30000);
});
