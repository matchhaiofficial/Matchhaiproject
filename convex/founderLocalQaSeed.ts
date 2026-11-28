import { v } from "convex/values";
import { hashPassword } from "better-auth/crypto";

import { components, internal } from "./_generated/api";
import { action, internalMutation } from "./_generated/server";

const PLAYER_FIXTURES = [
  { alias: "Player 01", email: "demo.player001@matchhai.demo" },
  { alias: "Player 02", email: "demo.player002@matchhai.demo" },
] as const;

type PlayerFixtureResult = {
  alias: string;
  email: string;
  userId: string;
  walletBalance: number;
  syntheticKycState: "verified_fixture_no_provider_evidence";
};

function requireLocalSeedKey(seedKey: string) {
  const runtime = String(process.env.MATCHHAI_ENV || "").trim().toLowerCase();
  const deployment = String(process.env.CONVEX_DEPLOYMENT || "").trim();
  const siteUrl = String(process.env.CONVEX_SITE_URL || "").trim();
  const expected = String(process.env.DEMO_SEED_KEY || "");
  const localSite = /^http:\/\/(?:localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}):\d+$/.test(siteUrl);
  const anonymousLocal = !deployment || /^anonymous:[A-Za-z0-9_-]+$/.test(deployment);
  if (runtime !== "local" || !anonymousLocal || !localSite) {
    throw new Error("Founder fixture preparation is restricted to an anonymous local Convex deployment.");
  }
  if (process.env.DEMO_SEED_ENABLED !== "true" || !expected || seedKey !== expected) {
    throw new Error("Founder fixture seed key is invalid or disabled.");
  }
}

export const preparePlayerAccess = internalMutation({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    walletBalance: v.number(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args): Promise<PlayerFixtureResult[]> => {
    requireLocalSeedKey(args.seedKey);
    const results: PlayerFixtureResult[] = [];
    for (const fixture of PLAYER_FIXTURES) {
      const user = await ctx.db.query("users")
        .withIndex("by_email", (q) => q.eq("email", fixture.email))
        .unique();
      if (!user || !user.authId || user.accountType !== "player") {
        throw new Error(`The seeded player account is not ready: ${fixture.email}`);
      }
      if (user.seedSource !== "founder_local_qa_2026" && Number(user.walletBalance || 0) !== 5000) {
        throw new Error(`Unexpected starting wallet balance for ${fixture.email}; refusing to alter financial state.`);
      }
      await ctx.db.patch(user._id, {
        isDemo: true,
        seedSource: "founder_local_qa_2026",
        kycVerificationStatus: "verified",
        kycVerifiedAt: user.kycVerifiedAt ?? Date.now(),
        kycFixtureSource: "synthetic_local_qa",
        updatedAt: Date.now(),
      });
      results.push({
        alias: fixture.alias,
        email: fixture.email,
        userId: String(user._id),
        walletBalance: Number(user.walletBalance || 0),
        syntheticKycState: "verified_fixture_no_provider_evidence" as const,
      });
    }
    return results;
  },
});

export const prepareFounderPlayers = action({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    walletBalance: v.number(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args): Promise<PlayerFixtureResult[]> => {
    const results: PlayerFixtureResult[] = await ctx.runMutation(
      internal.founderLocalQaSeed.preparePlayerAccess,
      args,
    );
    return results;
  },
});

const ZONE_ADMIN_FIXTURES = [
  { alias: "Zone Admin 01", email: "demo.zone001@matchhai.demo" },
  { alias: "Zone Admin 02", email: "demo.zone002@matchhai.demo" },
] as const;

export const preparePlayerKycMarkers = internalMutation({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    walletBalance: v.number(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args) => {
    requireLocalSeedKey(args.seedKey);
    const fixtures = [] as Array<{
      alias: string;
      email: string;
      userId: string;
      walletBalance: number;
      syntheticKycState: "verified_fixture_no_provider_evidence";
    }>;
    for (const fixture of PLAYER_FIXTURES) {
      const user = await ctx.db.query("users")
        .withIndex("by_email", (q) => q.eq("email", fixture.email))
        .unique();
      if (!user || !user.authId || user.accountType !== "player" || user.kycVerificationStatus !== "verified") {
        throw new Error(`The verified seeded player account is not ready: ${fixture.email}`);
      }
      const verificationRows = await ctx.db.query("identityVerifications")
        .withIndex("by_userId_and_status", (q) => q.eq("userId", user._id))
        .take(21);
      if (verificationRows.length > 0) {
        throw new Error(`Identity verification records exist for ${fixture.email}; refusing to relabel provider state as synthetic.`);
      }
      fixtures.push({
        alias: fixture.alias,
        email: fixture.email,
        userId: String(user._id),
        walletBalance: Number(user.walletBalance || 0),
        syntheticKycState: "verified_fixture_no_provider_evidence",
      });
    }
    for (const fixture of fixtures) {
      const user = await ctx.db.query("users")
        .withIndex("by_email", (q) => q.eq("email", fixture.email))
        .unique();
      if (!user) throw new Error(`The seeded player account disappeared: ${fixture.email}`);
      await ctx.db.patch(user._id, {
        isDemo: true,
        seedSource: "founder_local_qa_2026",
        kycFixtureSource: "synthetic_local_qa",
        updatedAt: Date.now(),
      });
    }
    return fixtures;
  },
});

export const prepareFounderPlayerKycMarkers = action({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    walletBalance: v.number(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args): Promise<Array<{
    alias: string;
    email: string;
    userId: string;
    walletBalance: number;
    syntheticKycState: "verified_fixture_no_provider_evidence";
  }>> => await ctx.runMutation(internal.founderLocalQaSeed.preparePlayerKycMarkers, args),
});

export const prepareZoneAdminAccess = internalMutation({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    zoneId: v.string(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args) => {
    requireLocalSeedKey(args.seedKey);
    const results = [] as Array<{
      alias: string;
      email: string;
      userId: string;
      zoneId: string;
      syntheticKycState: "verified_fixture_no_provider_evidence";
    }>;
    for (const fixture of ZONE_ADMIN_FIXTURES) {
      const user = await ctx.db.query("users")
        .withIndex("by_email", (q) => q.eq("email", fixture.email))
        .unique();
      if (!user || !user.authId || user.accountType !== "zone") {
        throw new Error(`The seeded Zone Admin account is not ready: ${fixture.email}`);
      }
      const zone = await ctx.db.query("zones")
        .withIndex("by_ownerUid", (q) => q.eq("ownerUid", user._id))
        .unique();
      if (!zone || String(zone.status || "") !== "active") {
        throw new Error(`The active venue fixture is not ready for ${fixture.email}`);
      }
      await ctx.db.patch(user._id, {
        isDemo: true,
        seedSource: "founder_local_qa_2026",
        kycVerificationStatus: "verified",
        kycVerifiedAt: user.kycVerifiedAt ?? Date.now(),
        kycFixtureSource: "synthetic_local_qa",
        updatedAt: Date.now(),
      });
      results.push({
        alias: fixture.alias,
        email: fixture.email,
        userId: String(user._id),
        zoneId: String(zone._id),
        syntheticKycState: "verified_fixture_no_provider_evidence",
      });
    }
    return results;
  },
});

export const prepareFounderZoneAdmins = action({
  args: { seedKey: v.string() },
  returns: v.array(v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    zoneId: v.string(),
    syntheticKycState: v.literal("verified_fixture_no_provider_evidence"),
  })),
  handler: async (ctx, args): Promise<Array<{
    alias: string;
    email: string;
    userId: string;
    zoneId: string;
    syntheticKycState: "verified_fixture_no_provider_evidence";
  }>> => await ctx.runMutation(
    internal.founderLocalQaSeed.prepareZoneAdminAccess,
    args,
  ),
});

const UNVERIFIED_PLAYER_FIXTURE = {
  alias: "Player 03 (unverified)",
  email: "demo.unverifiedplayer007@matchhai.demo",
  username: "qa_unverified_player07",
  seedSource: "founder_local_qa_unverified_2026",
} as const;

export const createUnverifiedPlayerFixture = internalMutation({
  args: {
    seedKey: v.string(),
    temporaryPassword: v.string(),
  },
  returns: v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    kycStatus: v.string(),
    walletBalance: v.number(),
  }),
  handler: async (ctx, args) => {
    requireLocalSeedKey(args.seedKey);
    if (args.temporaryPassword.length < 20 || args.temporaryPassword.length > 128) {
      throw new Error("The fixture password must contain 20–128 characters.");
    }

    const existingProfile = await ctx.db.query("users")
      .withIndex("by_email", (q) => q.eq("email", UNVERIFIED_PLAYER_FIXTURE.email))
      .unique();
    if (existingProfile) {
      if (
        existingProfile.seedSource !== UNVERIFIED_PLAYER_FIXTURE.seedSource
        || existingProfile.accountType !== "player"
        || existingProfile.kycVerificationStatus !== "not_started"
        || !existingProfile.authId
      ) {
        throw new Error("The reserved unverified-player fixture email is already in use; refusing to alter it.");
      }
      return {
        alias: UNVERIFIED_PLAYER_FIXTURE.alias,
        email: UNVERIFIED_PLAYER_FIXTURE.email,
        userId: String(existingProfile._id),
        kycStatus: "not_started",
        walletBalance: Number(existingProfile.walletBalance || 0),
      };
    }

    const existingAuthUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "email", operator: "eq", value: UNVERIFIED_PLAYER_FIXTURE.email }],
    });
    if (existingAuthUser) {
      throw new Error("The reserved auth email exists without its fixture profile; refusing to modify it.");
    }

    const now = Date.now();
    const authUser = await ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: "user",
        data: {
          email: UNVERIFIED_PLAYER_FIXTURE.email,
          name: UNVERIFIED_PLAYER_FIXTURE.alias,
          emailVerified: true,
          username: UNVERIFIED_PLAYER_FIXTURE.username,
          displayUsername: UNVERIFIED_PLAYER_FIXTURE.username,
          phoneNumberVerified: false,
          image: null,
          isAnonymous: false,
          twoFactorEnabled: false,
          createdAt: now,
          updatedAt: now,
          userId: null,
        },
      },
    });
    const authId = String((authUser as any)?.id || (authUser as any)?._id || "");
    if (!authId) throw new Error("Could not create the fixture authentication identity.");

    const passwordHash = await hashPassword(args.temporaryPassword);
    await ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: "account",
        data: {
          accountId: authId,
          providerId: "credential",
          password: passwordHash,
          userId: authId,
          createdAt: now,
          updatedAt: now,
        },
      },
    });

    const userId = await ctx.db.insert("users", {
      authId,
      email: UNVERIFIED_PLAYER_FIXTURE.email,
      fullName: UNVERIFIED_PLAYER_FIXTURE.alias,
      username: UNVERIFIED_PLAYER_FIXTURE.username,
      usernameLower: UNVERIFIED_PLAYER_FIXTURE.username,
      accountType: "player",
      isOnline: false,
      isVerified: false,
      walletBalance: 0,
      kycVerificationStatus: "not_started",
      isDemo: true,
      seedSource: UNVERIFIED_PLAYER_FIXTURE.seedSource,
      createdAt: now,
      updatedAt: now,
    });
    return {
      alias: UNVERIFIED_PLAYER_FIXTURE.alias,
      email: UNVERIFIED_PLAYER_FIXTURE.email,
      userId: String(userId),
      kycStatus: "not_started",
      walletBalance: 0,
    };
  },
});

export const createFounderUnverifiedPlayerFixture = action({
  args: {
    seedKey: v.string(),
    temporaryPassword: v.string(),
  },
  returns: v.object({
    alias: v.string(),
    email: v.string(),
    userId: v.string(),
    kycStatus: v.string(),
    walletBalance: v.number(),
  }),
  handler: async (ctx, args): Promise<{
    alias: string;
    email: string;
    userId: string;
    kycStatus: string;
    walletBalance: number;
  }> => {
    const result: {
      alias: string;
      email: string;
      userId: string;
      kycStatus: string;
      walletBalance: number;
    } = await ctx.runMutation(
      internal.founderLocalQaSeed.createUnverifiedPlayerFixture,
      args,
    );
    return result;
  },
});

export const prepareSuperAdmin01 = internalMutation({
  args: { seedKey: v.string() },
  returns: v.object({ email: v.string(), accountType: v.string(), role: v.string() }),
  handler: async (ctx, args) => {
    requireLocalSeedKey(args.seedKey);
    const email = "demo.superadmin@matchhai.demo";
    const user = await ctx.db.query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user || !user.authId || !["super-admin", "super_admin"].includes(String(user.role || ""))) {
      throw new Error("The seeded primary Super Admin account is not ready.");
    }
    await ctx.db.patch(user._id, {
      accountType: "super_admin",
      role: "super_admin",
      accountStatus: "active",
      isSystemAdminAccount: true,
      hiddenFromPublic: true,
      isHiddenFromDiscovery: true,
      mustChangePassword: false,
      isDemo: true,
      seedSource: "founder_local_qa_2026",
      walletBalance: undefined,
      updatedAt: Date.now(),
    });
    return { email, accountType: "super_admin", role: "super_admin" };
  },
});

export const prepareFounderSuperAdmin01 = action({
  args: { seedKey: v.string() },
  returns: v.object({ email: v.string(), accountType: v.string(), role: v.string() }),
  handler: async (ctx, args): Promise<{ email: string; accountType: string; role: string }> => {
    const result: { email: string; accountType: string; role: string } = await ctx.runMutation(
      internal.founderLocalQaSeed.prepareSuperAdmin01,
      args,
    );
    return result;
  },
});
