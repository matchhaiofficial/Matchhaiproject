import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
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

  test("authenticated captain invite and recipient acceptance still work", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("valid-invite-captain", "valid-captain"));
      const inviteeId = await ctx.db.insert("users", player("valid-invite-target", "valid-target"));
      const teamId = await ctx.db.insert("teams", {
        name: "Valid Invite Team", nameLower: "valid invite team", game: "cs2", captainUid: captainId,
        captainUsername: "valid-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("friendships", {
        userId: captainId,
        friendId: inviteeId,
        friendUsername: "valid-target",
        createdAt: 1,
      });
      return { captainId, inviteeId, teamId };
    });

    const sent = await t.withIdentity({ subject: "valid-invite-captain" }).mutation(api.teams.inviteToTeam, {
      teamId: fixture.teamId,
      fromUid: fixture.captainId,
      toUid: fixture.inviteeId,
    });
    expect(sent).toMatchObject({ ok: true, alreadyPending: false });

    const accepted = await t.withIdentity({ subject: "valid-invite-target" }).mutation(api.teams.respondToTeamInvite, {
      notificationId: sent.notificationId,
      userId: fixture.inviteeId,
      accept: true,
    });
    expect(accepted).toMatchObject({ ok: true });
    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      invite: await ctx.db.get(sent.notificationId as Id<"notifications">),
      member: await ctx.db.query("teamMembers").withIndex("by_teamId_and_userId", (q) =>
        q.eq("teamId", fixture.teamId).eq("odxerId", fixture.inviteeId)
      ).unique(),
    }));
    expect(after.team?.memberUids).toContain(String(fixture.inviteeId));
    expect(after.team?.memberCount).toBe(2);
    expect(after.invite?.status).toBe("accepted");
    expect(after.member?.odxerId).toBe(fixture.inviteeId);
  });

  test("team invite checks blocked non-captain teammates before creation and late acceptance", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("roster-block-captain", "roster-captain"));
      const teammateId = await ctx.db.insert("users", player("roster-block-teammate", "roster-teammate"));
      const inviteeId = await ctx.db.insert("users", player("roster-block-invitee", "roster-invitee"));
      const teamId = await ctx.db.insert("teams", {
        name: "Roster Guard Team", nameLower: "roster guard team", game: "cs2", captainUid: captainId,
        captainUsername: "roster-captain", memberUids: [String(captainId), String(teammateId)], memberCount: 2,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const inviteId = await ctx.db.insert("notifications", {
        toUid: inviteeId,
        fromUid: captainId,
        fromUsername: "roster-captain",
        type: "team.invite",
        status: "pending",
        teamId,
        teamName: "Roster Guard Team",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", { userId: teammateId, blockedUserId: inviteeId, createdAt: 2, source: "user_action" });
      return { captainId, teammateId, inviteeId, teamId, inviteId };
    });

    await expect(t.withIdentity({ subject: "roster-block-captain" }).mutation(api.teams.inviteToTeam, {
      teamId: fixture.teamId,
      fromUid: fixture.captainId,
      toUid: fixture.inviteeId,
    })).rejects.toThrow(/team is not available/i);
    await expect(t.withIdentity({ subject: "roster-block-invitee" }).mutation(api.teams.respondToTeamInvite, {
      notificationId: fixture.inviteId,
      userId: fixture.inviteeId,
      accept: true,
    })).rejects.toThrow(/team is not available/i);

    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      invite: await ctx.db.get(fixture.inviteId as Id<"notifications">),
      extraMember: await ctx.db.query("teamMembers").withIndex("by_teamId_and_userId", (q) =>
        q.eq("teamId", fixture.teamId).eq("odxerId", fixture.inviteeId)
      ).unique(),
      notifications: await ctx.db.query("notifications").take(10),
    }));
    expect(after.team?.memberUids).toEqual([String(fixture.captainId), String(fixture.teammateId)]);
    expect(after.team?.memberCount).toBe(2);
    expect(after.invite?.status).toBe("pending");
    expect(after.extraMember).toBeNull();
    expect(after.notifications).toHaveLength(1);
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

  test.each([
    ["requester blocked captain", "join-request-a", "join-request-b"],
    ["captain blocked requester", "join-request-b", "join-request-a"],
  ])("team join request rejects either block direction (%s)", async (_label, blockerAuth, blockedAuth) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const requesterId = await ctx.db.insert("users", player("join-request-a", "requester"));
      const captainId = await ctx.db.insert("users", player("join-request-b", "captain"));
      const teamId = await ctx.db.insert("teams", {
        name: "Request Team", nameLower: "request team", game: "cs2", captainUid: captainId,
        captainUsername: "captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const ids = new Map([["join-request-a", requesterId], ["join-request-b", captainId]]);
      await ctx.db.insert("userBlocks", {
        userId: ids.get(blockerAuth)!,
        blockedUserId: ids.get(blockedAuth)!,
        createdAt: 2,
        source: "user_action",
      });
      return { requesterId, teamId };
    });

    await expect(t.withIdentity({ subject: "join-request-a" }).mutation(api.teams.requestToJoinTeam, {
      teamId: fixture.teamId,
      fromUid: fixture.requesterId,
      fromUsername: "requester",
    })).rejects.toThrow(/team is not available/i);
    expect(await t.run((ctx) => ctx.db.query("notifications").take(10))).toHaveLength(0);
  });

  test.each([
    ["joining player blocked by captain", "direct-join-player", "direct-join-captain"],
    ["captain blocked joining player", "direct-join-captain", "direct-join-player"],
  ])("direct team admission rejects either block direction (%s)", async (_label, blockerAuth, blockedAuth) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const playerId = await ctx.db.insert("users", player("direct-join-player", "direct-player"));
      const captainId = await ctx.db.insert("users", player("direct-join-captain", "direct-captain"));
      const teamId = await ctx.db.insert("teams", {
        name: "Direct Join Team", nameLower: "direct join team", game: "cs2", captainUid: captainId,
        captainUsername: "direct-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const ids = new Map([["direct-join-player", playerId], ["direct-join-captain", captainId]]);
      await ctx.db.insert("userBlocks", {
        userId: ids.get(blockerAuth)!,
        blockedUserId: ids.get(blockedAuth)!,
        createdAt: 2,
        source: "user_action",
      });
      return { playerId, captainId, teamId };
    });

    await expect(t.withIdentity({ subject: "direct-join-player" }).mutation(api.teams.addMember, {
      teamId: fixture.teamId,
      userId: fixture.playerId,
      username: "direct-player",
    })).rejects.toThrow(/team is not available/i);
    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      member: await ctx.db.query("teamMembers").withIndex("by_teamId_and_userId", (q) =>
        q.eq("teamId", fixture.teamId).eq("odxerId", fixture.playerId)
      ).unique(),
    }));
    expect(after.team?.memberUids).toEqual([String(fixture.captainId)]);
    expect(after.team?.memberCount).toBe(1);
    expect(after.member).toBeNull();
  });

  test("captain approval rechecks a block added after a team join request", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const requesterId = await ctx.db.insert("users", player("join-accept-requester", "join-requester"));
      const captainId = await ctx.db.insert("users", player("join-accept-captain", "join-captain"));
      const teamId = await ctx.db.insert("teams", {
        name: "Approval Team", nameLower: "approval team", game: "cs2", captainUid: captainId,
        captainUsername: "join-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const notificationId = await ctx.db.insert("notifications", {
        toUid: captainId,
        fromUid: requesterId,
        fromUsername: "join-requester",
        type: "team.join_request",
        status: "pending",
        teamId,
        teamName: "Approval Team",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", { userId: requesterId, blockedUserId: captainId, createdAt: 2, source: "user_action" });
      return { requesterId, captainId, teamId, notificationId };
    });

    await expect(t.withIdentity({ subject: "join-accept-captain" }).mutation(api.teams.respondToJoinRequest, {
      notificationId: fixture.notificationId,
      captainUid: fixture.captainId,
      accept: true,
    })).rejects.toThrow(/team is not available/i);
    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      request: await ctx.db.get(fixture.notificationId),
      members: await ctx.db.query("teamMembers").withIndex("by_teamId", (q) => q.eq("teamId", fixture.teamId)).take(10),
    }));
    expect(after.team?.memberUids).toEqual([String(fixture.captainId)]);
    expect(after.team?.memberCount).toBe(1);
    expect(after.request?.status).toBe("pending");
    expect(after.members).toHaveLength(0);
  });

  test("team join request response cannot impersonate the captain", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const requesterId = await ctx.db.insert("users", player("join-spoof-requester", "spoof-requester"));
      const captainId = await ctx.db.insert("users", player("join-spoof-captain", "spoof-captain"));
      const teamId = await ctx.db.insert("teams", {
        name: "Spoof Team", nameLower: "spoof team", game: "cs2", captainUid: captainId,
        captainUsername: "spoof-captain", memberUids: [String(captainId)], memberCount: 1,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      const notificationId = await ctx.db.insert("notifications", {
        toUid: captainId,
        fromUid: requesterId,
        fromUsername: "spoof-requester",
        type: "team.join_request",
        status: "pending",
        teamId,
        teamName: "Spoof Team",
        createdAt: 1,
        updatedAt: 1,
      });
      return { requesterId, captainId, teamId, notificationId };
    });

    await expect(t.withIdentity({ subject: "join-spoof-requester" }).mutation(api.teams.respondToJoinRequest, {
      notificationId: fixture.notificationId,
      captainUid: fixture.captainId,
      accept: true,
    })).rejects.toThrow(/only perform this action for your own account/i);
    const after = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      request: await ctx.db.get(fixture.notificationId),
    }));
    expect(after.team?.memberUids).toEqual([String(fixture.captainId)]);
    expect(after.request?.status).toBe("pending");
  });

  test("leaving a team cannot impersonate another member", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("leave-auth-captain", "leave-captain"));
      const memberId = await ctx.db.insert("users", player("leave-auth-member", "leave-member"));
      await ctx.db.insert("users", player("leave-auth-attacker", "leave-attacker"));
      const teamId = await ctx.db.insert("teams", {
        name: "Leave Auth Team", nameLower: "leave auth team", game: "cs2", captainUid: captainId,
        captainUsername: "leave-captain", memberUids: [String(captainId), String(memberId)], memberCount: 2,
        maxMembers: 5, status: "active", createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("teamMembers", {
        teamId, odxerId: captainId, username: "leave-captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1,
      });
      const memberRecordId = await ctx.db.insert("teamMembers", {
        teamId, odxerId: memberId, username: "leave-member", role: "member", rosterRole: "main", rosterOrder: 1, joinedAt: 1,
      });
      return { captainId, memberId, teamId, memberRecordId };
    });

    await expect(t.withIdentity({ subject: "leave-auth-attacker" }).mutation(api.teams.leaveTeam, {
      teamId: fixture.teamId,
      userId: fixture.memberId,
    })).rejects.toThrow(/only perform this action for your own account/i);

    const afterSpoof = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      member: await ctx.db.get(fixture.memberRecordId),
    }));
    expect(afterSpoof.team?.memberUids).toEqual([String(fixture.captainId), String(fixture.memberId)]);
    expect(afterSpoof.team?.memberCount).toBe(2);
    expect(afterSpoof.member).not.toBeNull();

    await t.withIdentity({ subject: "leave-auth-member" }).mutation(api.teams.leaveTeam, {
      teamId: fixture.teamId,
      userId: fixture.memberId,
    });
    const afterLeave = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      member: await ctx.db.get(fixture.memberRecordId),
    }));
    expect(afterLeave.team?.memberUids).toEqual([String(fixture.captainId)]);
    expect(afterLeave.team?.memberCount).toBe(1);
    expect(afterLeave.member).toBeNull();
  });
});
