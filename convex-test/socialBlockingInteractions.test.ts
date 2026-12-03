import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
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
    skillScores: { cs2: { rating: 50, tier: "Casual", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
    accountStatus: "active" as const,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("PRIV-001 social interaction block boundaries", () => {
  test.each([
    ["sender blocked recipient", "social-send-a", "social-send-b"],
    ["recipient blocked sender", "social-send-b", "social-send-a"],
  ])("friend request send rejects either block direction (%s)", async (_label, blockerAuth, blockedAuth) => {
    const t = convexTest(schema, modules);
    const { aId, bId } = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("social-send-a", "social-a"));
      const bId = await ctx.db.insert("users", player("social-send-b", "social-b"));
      const ids = new Map([["social-send-a", aId], ["social-send-b", bId]]);
      await ctx.db.insert("userBlocks", {
        userId: ids.get(blockerAuth)!,
        blockedUserId: ids.get(blockedAuth)!,
        createdAt: 2,
        source: "user_action",
      });
      return { aId, bId };
    });

    await expect(t.withIdentity({ subject: "social-send-a" }).mutation(api.social.sendFriendRequest, {
      fromUid: aId,
      fromUsername: "social-a",
      toUid: bId,
    })).rejects.toThrow(/blocked/i);
    expect(await t.run((ctx) => ctx.db.query("notifications").take(10))).toHaveLength(0);
  });

  test("friend request acceptance rechecks a block created after the request", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const senderId = await ctx.db.insert("users", player("social-accept-a", "accept-a"));
      const recipientId = await ctx.db.insert("users", player("social-accept-b", "accept-b"));
      const requestId = await ctx.db.insert("notifications", {
        toUid: recipientId,
        fromUid: senderId,
        fromUsername: "accept-a",
        type: "social.friend_request",
        status: "pending",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", { userId: senderId, blockedUserId: recipientId, createdAt: 2, source: "user_action" });
      return { senderId, recipientId, requestId };
    });

    await expect(t.withIdentity({ subject: "social-accept-b" }).mutation(api.social.respondFriendRequest, {
      notificationId: fixture.requestId,
      accept: true,
    })).rejects.toThrow(/can no longer be accepted/i);
    const after = await t.run(async (ctx) => ({
      request: await ctx.db.get(fixture.requestId),
      friendships: await ctx.db.query("friendships").withIndex("by_userId_and_friendId", (q) =>
        q.eq("userId", fixture.senderId).eq("friendId", fixture.recipientId)
      ).take(5),
      notifications: await ctx.db.query("notifications").take(10),
    }));
    expect(after.request?.status).toBe("pending");
    expect(after.friendships).toHaveLength(0);
    expect(after.notifications).toHaveLength(1);
  });

  test.each([
    ["captain blocked invitee", "team-captain-auth", "team-invitee-auth"],
    ["invitee blocked captain", "team-invitee-auth", "team-captain-auth"],
  ])("team invite rejects either block direction (%s)", async (_label, blockerAuth, blockedAuth) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("team-captain-auth", "team-captain"));
      const inviteeId = await ctx.db.insert("users", player("team-invitee-auth", "team-invitee"));
      const teamId = await ctx.db.insert("teams", {
        name: "Synthetic Team",
        nameLower: "synthetic team",
        game: "cs2",
        captainUid: captainId,
        captainUsername: "team-captain",
        memberUids: [String(captainId)],
        memberCount: 1,
        maxMembers: 5,
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      const ids = new Map([["team-captain-auth", captainId], ["team-invitee-auth", inviteeId]]);
      await ctx.db.insert("userBlocks", {
        userId: ids.get(blockerAuth)!,
        blockedUserId: ids.get(blockedAuth)!,
        createdAt: 2,
        source: "user_action",
      });
      return { captainId, inviteeId, teamId };
    });

    await expect(t.withIdentity({ subject: "team-captain-auth" }).mutation(api.teams.inviteToTeam, {
      teamId: fixture.teamId,
      fromUid: fixture.captainId,
      toUid: fixture.inviteeId,
    })).rejects.toThrow(/not available/i);
    expect(await t.run((ctx) => ctx.db.query("notifications").take(10))).toHaveLength(0);
  });

  test("team invite creation cannot impersonate the captain", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("impersonated-captain", "real-captain"));
      const inviteeId = await ctx.db.insert("users", player("impersonated-invitee", "invitee"));
      const teamId = await ctx.db.insert("teams", {
        name: "Captain-only Team", nameLower: "captain-only team", game: "cs2", captainUid: captainId,
        captainUsername: "real-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      return { captainId, inviteeId, teamId };
    });

    await expect(t.withIdentity({ subject: "impersonated-invitee" }).mutation(api.teams.inviteToTeam, {
      teamId: fixture.teamId,
      fromUid: fixture.captainId,
      toUid: fixture.inviteeId,
    })).rejects.toThrow(/only perform this action for your own account/i);
    expect(await t.run((ctx) => ctx.db.query("notifications").take(10))).toHaveLength(0);
  });

  test("team invite acceptance cannot impersonate the invitee", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("invite-auth-captain", "invite-captain"));
      const inviteeId = await ctx.db.insert("users", player("invite-auth-invitee", "invite-target"));
      const teamId = await ctx.db.insert("teams", {
        name: "Invite Auth Team", nameLower: "invite auth team", game: "cs2", captainUid: captainId,
        captainUsername: "invite-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const notificationId = await ctx.db.insert("notifications", {
        toUid: inviteeId,
        fromUid: captainId,
        fromUsername: "invite-captain",
        type: "team.invite",
        status: "pending",
        teamId,
        teamName: "Invite Auth Team",
        createdAt: 1,
        updatedAt: 1,
      });
      return { captainId, inviteeId, teamId, notificationId };
    });

    await expect(t.withIdentity({ subject: "invite-auth-captain" }).mutation(api.teams.respondToTeamInvite, {
      notificationId: fixture.notificationId,
      userId: fixture.inviteeId,
      accept: true,
    })).rejects.toThrow(/only perform this action for your own account/i);
    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      invite: await ctx.db.get(fixture.notificationId),
      members: await ctx.db.query("teamMembers").withIndex("by_teamId", (q) => q.eq("teamId", fixture.teamId)).take(10),
    }));
    expect(after.team?.memberUids).toEqual([String(fixture.captainId)]);
    expect(after.team?.memberCount).toBe(1);
    expect(after.invite?.status).toBe("pending");
    expect(after.members).toHaveLength(0);
  });
});
