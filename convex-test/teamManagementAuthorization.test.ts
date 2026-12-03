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
    accountStatus: "active" as const,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("team management authorization", () => {
  test("only the authenticated captain can manage a team", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("management-captain", "captain"));
      const memberId = await ctx.db.insert("users", player("management-member", "member"));
      await ctx.db.insert("users", player("management-attacker", "attacker"));
      const teamId = await ctx.db.insert("teams", {
        name: "Protected Team",
        nameLower: "protected team",
        game: "cs2",
        captainUid: captainId,
        captainUsername: "captain",
        memberUids: [String(captainId), String(memberId)],
        memberCount: 2,
        maxMembers: 5,
        mainRosterSize: 5,
        maxSubstitutes: 0,
        status: "active",
        stats: { wins: 0, losses: 0, matchesPlayed: 0 },
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("teamMembers", {
        teamId, odxerId: captainId, username: "captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1,
      });
      const memberRecordId = await ctx.db.insert("teamMembers", {
        teamId, odxerId: memberId, username: "member", role: "member", rosterRole: "main", rosterOrder: 1, joinedAt: 1,
      });
      return { captainId, memberId, teamId, memberRecordId };
    });

    const attacker = t.withIdentity({ subject: "management-attacker" });
    await expect(attacker.mutation(api.teams.update, { teamId: fixture.teamId, name: "Hijacked" }))
      .rejects.toThrow(/only the team captain/i);
    await expect(attacker.mutation(api.teams.removeMember, { teamId: fixture.teamId, userId: fixture.memberId }))
      .rejects.toThrow(/only the team captain/i);
    await expect(attacker.mutation(api.teams.transferCaptain, {
      teamId: fixture.teamId,
      newCaptainUid: fixture.memberId,
      newCaptainUsername: "member",
    })).rejects.toThrow(/only the team captain/i);
    await expect(attacker.mutation(api.teams.updateStats, { teamId: fixture.teamId, wins: 99 }))
      .rejects.toThrow(/only the team captain/i);
    await expect(attacker.mutation(api.teams.remove, { teamId: fixture.teamId }))
      .rejects.toThrow(/only the team captain/i);

    const unchanged = await t.run(async (ctx) => ({
      team: await ctx.db.get(fixture.teamId),
      member: await ctx.db.get(fixture.memberRecordId),
      notifications: await ctx.db.query("notifications").take(10),
    }));
    expect(unchanged.team?.name).toBe("Protected Team");
    expect(unchanged.team?.memberUids).toEqual([String(fixture.captainId), String(fixture.memberId)]);
    expect(unchanged.team?.memberCount).toBe(2);
    expect(unchanged.team?.captainUid).toBe(fixture.captainId);
    expect(unchanged.team?.stats).toEqual({ wins: 0, losses: 0, matchesPlayed: 0 });
    expect(unchanged.team?.status).toBe("active");
    expect(unchanged.member).not.toBeNull();
    expect(unchanged.notifications).toHaveLength(0);

    const captain = t.withIdentity({ subject: "management-captain" });
    await captain.mutation(api.teams.update, { teamId: fixture.teamId, name: "Managed Team" });
    await captain.mutation(api.teams.updateStats, { teamId: fixture.teamId, wins: 2 });
    await captain.mutation(api.teams.transferCaptain, {
      teamId: fixture.teamId,
      newCaptainUid: fixture.memberId,
      newCaptainUsername: "member",
    });
    await t.withIdentity({ subject: "management-member" }).mutation(api.teams.removeMember, {
      teamId: fixture.teamId,
      userId: fixture.captainId,
    });
    await t.withIdentity({ subject: "management-member" }).mutation(api.teams.remove, { teamId: fixture.teamId });

    const managed = await t.run(async (ctx) => ctx.db.get(fixture.teamId));
    expect(managed?.name).toBe("Managed Team");
    expect(managed?.stats).toEqual({ wins: 2, losses: 0, matchesPlayed: 0 });
    expect(managed?.captainUid).toBe(fixture.memberId);
    expect(managed?.memberUids).toEqual([String(fixture.memberId)]);
    expect(managed?.status).toBe("deleted");
  });
});
