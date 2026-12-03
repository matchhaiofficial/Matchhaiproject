import { components } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { createDefaultBranchOperatingHours } from "../constants/branchOperatingHours";
import { v } from "convex/values";
import { STATEFUL_QA_DEPLOYMENT_ID } from "./qaStatefulIdentity";

const SEED_SOURCE = "matchhai_stateful_e2e_2026_12_02";
const accountValidator = v.object({
  alias: v.string(),
  email: v.string(),
  fullName: v.string(),
  username: v.string(),
  role: v.union(
    v.literal("verified_player"),
    v.literal("unverified_player"),
    v.literal("zone_admin"),
    v.literal("super_admin"),
  ),
  zoneIndex: v.optional(v.number()),
  mustChangePassword: v.optional(v.boolean()),
});

function assertDisposableDeployment() {
  const deploymentId = String(process.env.MATCHHAI_QA_DEPLOYMENT_ID || "").trim();
  const environment = String(process.env.MATCHHAI_ENV || "").trim().toLowerCase();
  const siteUrl = String(process.env.CONVEX_SITE_URL || "").trim();
  let parsedSiteUrl: URL;
  try {
    parsedSiteUrl = new URL(siteUrl);
  } catch {
    throw new Error("Stateful fixture operation refused: disposable site URL is missing.");
  }

  if (
    deploymentId !== STATEFUL_QA_DEPLOYMENT_ID
    || environment !== "local"
    || parsedSiteUrl.protocol !== "http:"
    || !["127.0.0.1", "localhost"].includes(parsedSiteUrl.hostname)
    || parsedSiteUrl.port !== "3221"
  ) {
    throw new Error("Stateful fixture operation refused outside the isolated local deployment.");
  }
}

export const getFixtureStatus = query({
  args: {},
  returns: v.object({
    deploymentId: v.literal(STATEFUL_QA_DEPLOYMENT_ID),
    seeded: v.boolean(),
    fixtureVersion: v.union(v.literal(1), v.null()),
    accountCount: v.number(),
    zoneCount: v.number(),
    branchCount: v.number(),
    resourceCount: v.number(),
    teamCount: v.number(),
    walletCreditTotal: v.number(),
  }),
  handler: async (ctx) => {
    assertDisposableDeployment();
    const manifest = await ctx.db
      .query("qaStatefulFixtureManifests")
      .withIndex("by_deploymentId", (q) => q.eq("deploymentId", STATEFUL_QA_DEPLOYMENT_ID))
      .unique();
    return {
      deploymentId: STATEFUL_QA_DEPLOYMENT_ID as typeof STATEFUL_QA_DEPLOYMENT_ID,
      seeded: Boolean(manifest),
      fixtureVersion: manifest?.fixtureVersion ?? null,
      accountCount: manifest?.accountIds.length ?? 0,
      zoneCount: manifest?.zoneIds.length ?? 0,
      branchCount: manifest?.branchIds.length ?? 0,
      resourceCount: manifest?.resourceIds.length ?? 0,
      teamCount: manifest?.teamIds.length ?? 0,
      walletCreditTotal: manifest?.walletCreditTotal ?? 0,
    };
  },
});

export const provision = mutation({
  args: {
    seedKey: v.string(),
    accounts: v.array(accountValidator),
  },
  returns: v.object({
    deploymentId: v.literal(STATEFUL_QA_DEPLOYMENT_ID),
    fixtureVersion: v.literal(1),
    accountCount: v.number(),
    zoneCount: v.number(),
    branchCount: v.number(),
    resourceCount: v.number(),
    teamCount: v.number(),
    walletCreditTotal: v.number(),
  }),
  handler: async (ctx, args) => {
    assertDisposableDeployment();
    const expectedSeedKey = String(process.env.MATCHHAI_STATEFUL_SEED_KEY || "");
    if (expectedSeedKey.length < 32 || args.seedKey !== expectedSeedKey) {
      throw new Error("Stateful fixture operation refused: seed authorization is invalid.");
    }
    if (await ctx.db.query("qaStatefulFixtureManifests").first()) {
      throw new Error("Stateful fixtures already exist; refusing a second provisioning pass.");
    }
    if (await ctx.db.query("users").first()) {
      throw new Error("Application profiles already exist; refusing to mix fixtures with other data.");
    }

    const accounts = args.accounts;
    const byAlias = new Map(accounts.map((account) => [account.alias, account]));
    const emails = new Set(accounts.map((account) => account.email.trim().toLowerCase()));
    const usernames = new Set(accounts.map((account) => account.username.trim().toLowerCase()));
    const countRole = (role: typeof accounts[number]["role"]) =>
      accounts.filter((account) => account.role === role).length;
    const expectedAliases = [
      ...Array.from({ length: 12 }, (_, index) => `player-${String(index + 1).padStart(2, "0")}`),
      "unverified-player-01",
      "unverified-player-02",
      "zone-admin-01",
      "zone-admin-02",
      "super-admin-01",
      "super-admin-02",
    ].sort();
    const actualAliases = accounts.map((account) => account.alias).sort();
    if (
      accounts.length !== 18
      || countRole("verified_player") !== 12
      || countRole("unverified_player") !== 2
      || countRole("zone_admin") !== 2
      || countRole("super_admin") !== 2
      || emails.size !== accounts.length
      || usernames.size !== accounts.length
      || actualAliases.some((alias, index) => alias !== expectedAliases[index])
      || accounts.some((account) => !account.email.toLowerCase().endsWith("@stateful.matchhai.invalid"))
    ) {
      throw new Error("Fixture roster must contain the approved 18 unique synthetic accounts.");
    }
    for (const account of accounts) {
      if (
        !/^[a-z0-9][a-z0-9_-]{2,23}$/.test(account.username)
        || !/^[a-z0-9][a-z0-9_-]{2,47}$/.test(account.alias)
      ) {
        throw new Error("Synthetic account aliases and usernames must use the bounded QA format.");
      }
    }
    const zoneAdmins = accounts.filter((account) => account.role === "zone_admin");
    const superAdmin02 = byAlias.get("super-admin-02");
    const superAdmin01 = byAlias.get("super-admin-01");
    if (superAdmin02?.role !== "super_admin" || superAdmin02.mustChangePassword !== true
      || superAdmin01?.role !== "super_admin" || Boolean(superAdmin01.mustChangePassword)) {
      throw new Error("Synthetic Super Admin password-change fixture state is invalid.");
    }
    if (
      zoneAdmins.length !== 2
      || !zoneAdmins.every((account) => account.zoneIndex === 1 || account.zoneIndex === 2)
      || new Set(zoneAdmins.map((account) => account.zoneIndex)).size !== 2
    ) {
      throw new Error("Each synthetic Zone Admin must own exactly one fixture zone.");
    }

    const now = Date.now();
    const userIds = new Map<string, Id<"users">>();
    const playerIds: Id<"users">[] = [];
    let walletCreditTotal = 0;

    for (const account of accounts) {
      const email = account.email.trim().toLowerCase();
      const authRecord = await ctx.runQuery(components.betterAuth.adapter.findOne, {
        model: "user",
        where: [{ field: "email", operator: "eq", value: email }],
      });
      const authRecordFields = authRecord as { id?: unknown; _id?: unknown } | null;
      const authId = String(authRecordFields?.id || authRecordFields?._id || "").trim();
      if (!authId) {
        throw new Error("A Better Auth account is missing for a synthetic QA profile.");
      }

      const isVerified = account.role !== "unverified_player";
      const accountType = account.role === "super_admin"
        ? "super_admin" as const
        : account.role === "zone_admin"
          ? "zone" as const
          : "player" as const;
      const isSuperAdmin = account.role === "super_admin";
      const walletBalance = account.role === "verified_player" ? 20_000 : 0;
      const userId = await ctx.db.insert("users", {
        authId,
        email,
        fullName: account.fullName,
        username: account.username,
        usernameLower: account.username.toLowerCase(),
        accountType,
        role: isSuperAdmin ? "super_admin" : account.role === "zone_admin" ? "zone_admin" : undefined,
        isOnline: false,
        isVerified,
        isDemo: true,
        seedSource: SEED_SOURCE,
        accountStatus: "active",
        kycVerificationStatus: isVerified ? "verified" : "not_started",
        ...(isVerified ? { kycVerifiedAt: now, kycFixtureSource: "synthetic_local_qa" as const } : {}),
        onboardingCompleted: true,
        playsCs2: true,
        playsCs16: true,
        playsValorant: true,
        playsFc: true,
        playsTekken: true,
        walletBalance,
        walletHeldBalance: 0,
        ...(isSuperAdmin
          ? {
              isSystemAdminAccount: true,
              hiddenFromPublic: true,
              isHiddenFromDiscovery: true,
              mustChangePassword: Boolean(account.mustChangePassword),
            }
          : {}),
        createdAt: now,
        updatedAt: now,
      });
      userIds.set(account.alias, userId);
      if (account.role === "verified_player") {
        playerIds.push(userId);
        const reference = `stateful-opening-credit:${account.alias}`;
        await ctx.db.insert("walletTransactions", {
          userId,
          type: "deposit",
          amount: walletBalance,
          status: "completed",
          reference,
          metadata: { synthetic: true, seedSource: SEED_SOURCE, fixtureId: account.alias },
          createdAt: now,
        });
        walletCreditTotal += walletBalance;
      }
    }

    const zoneAdminAliases = ["zone-admin-01", "zone-admin-02"];
    const zoneIds: string[] = [];
    const branchIds: string[] = [];
    const resourceIds: string[] = [];
    const games = ["cs2", "cs16", "valorant", "fc25", "fc26", "tekken8"];
    for (let zoneIndex = 1; zoneIndex <= 2; zoneIndex += 1) {
      const alias = zoneAdminAliases[zoneIndex - 1];
      const ownerAccount = byAlias.get(alias);
      if (!ownerAccount || ownerAccount.zoneIndex !== zoneIndex) {
        throw new Error("Synthetic Zone Admin mapping is incomplete.");
      }
      const ownerId = userIds.get(alias);
      if (!ownerId) throw new Error("Synthetic Zone Admin profile is missing.");
      const ownerProfile = await ctx.db.get(ownerId);
      if (!ownerProfile) throw new Error("Synthetic Zone Admin profile could not be resolved.");

      const zoneBranchIds = [1, 2].map((branchNumber) =>
        `stateful-zone-${zoneIndex}-branch-${branchNumber}`,
      );
      const branches = zoneBranchIds.map((id, index) => {
        const label = `QA Branch ${zoneIndex}-${index + 1}`;
        branchIds.push(id);
        return {
          id,
          branchDisplayName: label,
          city: "Karachi",
          areaLabel: `Synthetic QA Area ${zoneIndex}-${index + 1}`,
          addressLine1: `Synthetic venue address ${zoneIndex}-${index + 1}`,
          supportsCs2: true,
          supportsFc25: true,
          supportsTekken8: true,
          supportsFutsal: false,
          supportsIndoorCricket: false,
          supportsPadel: false,
          supportsPickleball: false,
          pricing: {
            pc: { regular: { count: "10", price: "350" } },
            console: {
              ps5: { count: "1", price1v1: "800", price2v2: "1200" },
              xbox: { count: "1", price1v1: "800", price2v2: "1200" },
            },
          },
          source: "synthetic_qa",
          isActive: true,
          isDemo: true,
          seedSource: SEED_SOURCE,
          resourceModelVersion: 1,
          operatingHours: createDefaultBranchOperatingHours(),
        };
      });
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: ownerProfile._id,
        ownerUsername: ownerAccount.username,
        ownerFullName: ownerAccount.fullName,
        name: `Stateful QA Zone ${zoneIndex}`,
        venueBrandName: `Stateful QA Zone ${zoneIndex}`,
        contactEmail: ownerAccount.email,
        type: "gaming",
        status: "active",
        description: "Synthetic local-only venue for stateful Matchhai QA.",
        address: branches[0]?.addressLine1,
        city: "Karachi",
        games,
        branches,
        primaryBranch: {
          branchDisplayName: branches[0]?.branchDisplayName,
          city: "Karachi",
          areaLabel: branches[0]?.areaLabel,
          addressLine1: branches[0]?.addressLine1,
        },
        capacity: { pcSeats: 20, consoleSeats: 8 },
        pricing: branches[0]?.pricing,
        defaultPricing: { hourlyRate: 350, currency: "PKR" },
        approvedAt: now,
        isDemo: true,
        seedSource: SEED_SOURCE,
        createdAt: now,
        updatedAt: now,
      });
      zoneIds.push(String(zoneId));

      for (const branchId of zoneBranchIds) {
        for (let pc = 1; pc <= 10; pc += 1) {
          const id = await ctx.db.insert("zoneResources", {
            zoneId,
            branchId,
            kind: "seat",
            name: `QA PC ${zoneIndex}-${branchId.endsWith("1") ? 1 : 2}-${pc}`,
            assetType: "pc",
            tier: "regular",
            surface: "pc",
            roomLabel: "Synthetic QA PC Hall",
            lifecycleStatus: "available",
            isActive: true,
            isDemo: true,
            seedSource: SEED_SOURCE,
            capacity: 1,
            hourlyRate: 350,
            createdAt: now,
            updatedAt: now,
          });
          resourceIds.push(String(id));
        }
        for (const platform of ["ps5", "xbox"] as const) {
          const id = await ctx.db.insert("zoneResources", {
            zoneId,
            branchId,
            kind: "seat",
            name: `QA ${platform.toUpperCase()} ${zoneIndex}-${branchId.endsWith("1") ? 1 : 2}`,
            assetType: "console",
            tier: platform,
            surface: platform,
            roomLabel: "Synthetic QA Console Room",
            lifecycleStatus: "available",
            isActive: true,
            isDemo: true,
            seedSource: SEED_SOURCE,
            capacity: 2,
            hourlyRate: 800,
            createdAt: now,
            updatedAt: now,
          });
          resourceIds.push(String(id));
        }
      }
    }

    const teamIds: string[] = [];
    for (let teamIndex = 1; teamIndex <= 2; teamIndex += 1) {
      const captainId = playerIds[(teamIndex - 1) * 2];
      const memberId = playerIds[(teamIndex - 1) * 2 + 1];
      if (!captainId || !memberId) throw new Error("Synthetic team roster IDs are incomplete.");
      const captain = await ctx.db.get(captainId);
      const member = await ctx.db.get(memberId);
      if (!captain || !member) throw new Error("Synthetic team roster profiles are incomplete.");
      const teamName = `Stateful QA FC26 Team ${teamIndex}`;
      const teamId = await ctx.db.insert("teams", {
        name: teamName,
        nameLower: teamName.toLowerCase(),
        tag: `SQA${teamIndex}`,
        game: "fc26",
        captainUid: captain._id,
        captainUsername: captain.username,
        memberUids: [String(captain._id), String(member._id)],
        memberCount: 2,
        maxMembers: 2,
        mainRosterSize: 2,
        maxSubstitutes: 0,
        stats: { wins: 0, losses: 0, matchesPlayed: 0 },
        description: "Synthetic local-only FC26 team for stateful QA.",
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
      teamIds.push(String(teamId));
      await ctx.db.insert("teamMembers", {
        teamId,
        odxerId: captain._id,
        username: captain.username,
        role: "captain",
        rosterRole: "main",
        rosterOrder: 1,
        joinedAt: now,
      });
      await ctx.db.insert("teamMembers", {
        teamId,
        odxerId: member._id,
        username: member.username,
        role: "member",
        rosterRole: "main",
        rosterOrder: 2,
        joinedAt: now,
      });
    }

    const accountIds = accounts.map((account) => account.alias);
    const branchCount = branchIds.length;
    const resourceCount = resourceIds.length;
    const zoneCount = zoneIds.length;
    if (accountIds.length !== 18 || zoneCount !== 2 || branchCount !== 4 || resourceCount !== 48 || teamIds.length !== 2) {
      throw new Error("Provisioned fixture totals do not match the verified stateful QA inventory.");
    }
    await ctx.db.insert("qaStatefulFixtureManifests", {
      deploymentId: STATEFUL_QA_DEPLOYMENT_ID as typeof STATEFUL_QA_DEPLOYMENT_ID,
      fixtureVersion: 1,
      createdAt: now,
      accountIds,
      zoneIds,
      branchIds,
      resourceIds,
      teamIds,
      walletCreditTotal,
    });

    return {
      deploymentId: STATEFUL_QA_DEPLOYMENT_ID as typeof STATEFUL_QA_DEPLOYMENT_ID,
      fixtureVersion: 1 as const,
      accountCount: accountIds.length,
      zoneCount,
      branchCount,
      resourceCount,
      teamCount: teamIds.length,
      walletCreditTotal,
    };
  },
});
