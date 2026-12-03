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

describe("team membership query authorization", () => {
  test("only the authenticated user can query their team memberships", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const captainId = await ctx.db.insert("users", player("membership-captain", "membership-captain"));
      const memberId = await ctx.db.insert("users", player("membership-member", "membership-member"));
      await ctx.db.insert("users", player("membership-outsider", "membership-outsider"));
      const teamId = await ctx.db.insert("teams", {
        name: "Membership Team",
        nameLower: "membership team",
        game: "cs2",
        captainUid: captainId,
        captainUsername: "membership-captain",
        memberUids: [String(captainId), String(memberId)],
        memberCount: 2,
        maxMembers: 5,
        status: "active",
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("teamMembers", {
        teamId, odxerId: captainId, username: "membership-captain", role: "captain", rosterRole: "main", rosterOrder: 0, joinedAt: 1,
      });
      await ctx.db.insert("teamMembers", {
        teamId, odxerId: memberId, username: "membership-member", role: "member", rosterRole: "main", rosterOrder: 1, joinedAt: 1,
      });
      return { captainId, memberId, teamId };
    });

    const outsider = t.withIdentity({ subject: "membership-outsider" });
    await expect(outsider.query(api.teams.listByCaptain, { captainUid: fixture.captainId }))
      .rejects.toThrow(/not authorized to view another user's teams/i);
    await expect(outsider.query(api.teams.listByMember, { userId: String(fixture.captainId) }))
      .rejects.toThrow(/not authorized to view another user's teams/i);
    await expect(outsider.query(api.teams.getUserTeams, { uid: String(fixture.captainId) }))
      .rejects.toThrow(/not authorized to view another user's teams/i);
    await expect(outsider.query(api.teams.getUserTeamsForGame, { uid: String(fixture.memberId), game: "cs2" }))
      .rejects.toThrow(/not authorized to view another user's teams/i);
    await expect(outsider.query(api.teams.checkUserTeamLimit, { uid: String(fixture.captainId), game: "cs2" }))
      .rejects.toThrow(/not authorized to view another user's teams/i);

    const captain = t.withIdentity({ subject: "membership-captain" });
    const byCaptain = await captain.query(api.teams.listByCaptain, { captainUid: fixture.captainId });
    const byMember = await captain.query(api.teams.listByMember, { userId: String(fixture.captainId) });
    const userTeams = await captain.query(api.teams.getUserTeams, { uid: String(fixture.captainId) });
    const userTeamsForGame = await captain.query(api.teams.getUserTeamsForGame, {
      uid: String(fixture.captainId), game: "cs2",
    });
    const teamLimit = await captain.query(api.teams.checkUserTeamLimit, {
      uid: String(fixture.captainId), game: "cs2",
    });
    expect(byCaptain.map((team) => team._id)).toContain(fixture.teamId);
    expect(byMember.map((team) => team?._id)).toContain(fixture.teamId);
    expect(userTeams.map((team) => team._id)).toContain(fixture.teamId);
    expect(userTeamsForGame.map((team) => team._id)).toContain(fixture.teamId);
    expect(teamLimit).toMatchObject({ inTeam: true, teamName: "Membership Team" });
  });
});
