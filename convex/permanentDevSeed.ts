import { mutation } from "./_generated/server";
import { components } from "./_generated/api";
import { v } from "convex/values";

const seedSource = "permanent_dev_manual_qa_2026";
const accountValidator = v.object({
  email: v.string(),
  fullName: v.string(),
  username: v.string(),
  kind: v.union(v.literal("super_admin"), v.literal("zone_admin"), v.literal("player")),
  ordinal: v.number(),
});

function requireDevSeed(seedKey: string) {
  if (process.env.MATCHHAI_ENV !== "development" || process.env.DEMO_SEED_ENABLED !== "true") {
    throw new Error("Permanent development fixture seeding is disabled outside the isolated development gate.");
  }
  if (process.env.MATCHHAI_PERMANENT_DEV_SEED_TARGET !== "hip-newt-300") {
    throw new Error("Permanent development fixture seeding is bound to hip-newt-300 only.");
  }
  if (!process.env.DEMO_SEED_KEY || seedKey !== process.env.DEMO_SEED_KEY) {
    throw new Error("Invalid development fixture key.");
  }
}

export const seedManualQaData = mutation({
  args: { seedKey: v.string(), accounts: v.array(accountValidator) },
  returns: v.object({
    accounts: v.number(), superAdmins: v.number(), zoneAdmins: v.number(), players: v.number(),
    zones: v.number(), resources: v.number(), pricingRules: v.number(), teams: v.number(),
    bookings: v.number(), matchrooms: v.number(), challenges: v.number(),
    walletTransactions: v.number(), tournaments: v.number(), tournamentSupport: v.string(),
  }),
  handler: async (ctx, args) => {
    requireDevSeed(args.seedKey);
    if (args.accounts.length !== 9) throw new Error("The approved nine-account manual QA roster is required.");
    const emails = new Set<string>();
    const userIds = new Map<string, any>();
    const now = Date.now();
    const counts = { superAdmins: 0, zoneAdmins: 0, players: 0 };

    for (const account of args.accounts) {
      const email = account.email.trim().toLowerCase();
      const username = account.username.trim();
      if (!email.endsWith("@matchhai.demo") || !username || emails.has(email)) {
        throw new Error("Synthetic roster identities must be unique and use @matchhai.demo.");
      }
      emails.add(email);
      const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
        model: "user", where: [{ field: "email", operator: "eq", value: email }],
      });
      const verifiedId = String((authUser as any)?.id || (authUser as any)?._id || "");
      if (!authUser || !verifiedId) throw new Error(`Fresh Better Auth signup is required for ${email}.`);

      const existing = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).unique();
      if (existing && (
        existing.authId !== verifiedId
        || existing.isDemo !== true
        || existing.seedSource !== seedSource
      )) {
        throw new Error(`Refusing to modify a profile not created by the permanent QA fixture for ${email}.`);
      }
      const roleFields = account.kind === "super_admin"
        ? { accountType: "super_admin" as const, role: "super_admin", isSystemAdminAccount: true, hiddenFromPublic: true, isHiddenFromDiscovery: true }
        : account.kind === "zone_admin"
          ? { accountType: "zone" as const, role: undefined, isSystemAdminAccount: false }
          : { accountType: "player" as const, role: undefined, isSystemAdminAccount: false };
      const profile = {
        authId: verifiedId, email, fullName: account.fullName, username, usernameLower: username.toLowerCase(),
        accountType: roleFields.accountType, role: roleFields.role, isSystemAdminAccount: roleFields.isSystemAdminAccount,
        ...(account.kind === "super_admin" ? { hiddenFromPublic: true, isHiddenFromDiscovery: true } : {}),
        isOnline: false, isDemo: true, seedSource,
        accountStatus: "active" as const,
        isVerified: false, onboardingCompleted: true, onboardingStep: 4,
        ...(account.kind === "player" || account.kind === "zone_admin"
          ? { qaVerificationExemption: "manual_qa_hip_newt_300" as const }
          : {}),
        kycVerificationStatus: "not_started" as const, phoneOtpVerified: false,
        city: "Karachi", createdAt: existing?.createdAt || now, updatedAt: now,
      };
      const userId = existing
        ? existing._id
        : await ctx.db.insert("users", { ...profile, walletBalance: 0, walletHeldBalance: 0 } as any);
      if (existing) {
        // Re-runs only mark the already-authorized fixture identity. Preserve
        // role state, verification, suspension, wallet balances and activity.
        await ctx.db.patch(userId, {
          isDemo: true,
          seedSource,
          ...(account.kind === "player" || account.kind === "zone_admin"
            ? { qaVerificationExemption: "manual_qa_hip_newt_300" as const }
            : {}),
          updatedAt: now,
        });
      }
      userIds.set(email, userId);
      if (account.kind === "super_admin") counts.superAdmins += 1;
      else if (account.kind === "zone_admin") counts.zoneAdmins += 1;
      else counts.players += 1;
    }

    const zoneAdmins = args.accounts.filter((a) => a.kind === "zone_admin").sort((a, b) => a.ordinal - b.ordinal);
    const players = args.accounts.filter((a) => a.kind === "player").sort((a, b) => a.ordinal - b.ordinal);
    if (zoneAdmins.length !== 2 || players.length !== 6 || counts.superAdmins !== 1) {
      throw new Error("Roster role counts do not match the approved development profile set.");
    }

    const zoneIds: any[] = [];
    const resourceIds: any[] = [];
    for (let i = 0; i < zoneAdmins.length; i += 1) {
      const admin = zoneAdmins[i];
      const ownerId = userIds.get(admin.email.toLowerCase());
      const branchId = `manual-qa-branch-${i + 1}`;
      const zoneName = i === 0 ? "Karachi Arena North" : "Karachi Pixel Lounge South";
      const operatingHours = {
        timezone: "Asia/Karachi",
        weekly: Array.from({ length: 7 }, (_, dayOfWeek) => ({
          dayOfWeek,
          isClosed: false,
          openTime: "12:00",
          closeTime: "23:30",
        })),
        exceptions: [],
      };
      const branches = [{ branchId, branchDisplayName: i === 0 ? "Gulshan Branch" : "DHA Branch", city: "Karachi", areaLabel: i === 0 ? "Gulshan-e-Iqbal" : "DHA Phase 5", addressLine1: i === 0 ? "University Road" : "Khayaban-e-Bahria", timezone: "Asia/Karachi", operatingHours }];
      const inventory = i === 0
        ? { regularPc: 15, premiumPc: 12, ps5: 6 }
        : { regularPc: 20, premiumPc: 15, ps5: 8 };
      const existing = await ctx.db.query("zones").withIndex("by_ownerUid", (q) => q.eq("ownerUid", ownerId)).unique();
      const zoneDoc: any = {
        ownerUid: ownerId, ownerUsername: admin.username, ownerFullName: admin.fullName,
        name: zoneName, venueBrandName: zoneName, contactEmail: admin.email,
        type: "gaming", status: "active", onboardingStep: 4,
        description: "Synthetic development venue for Matchhai manual QA.",
        address: branches[0].addressLine1, city: "Karachi", isDemo: true, seedSource,
        primaryBranch: { branchDisplayName: branches[0].branchDisplayName, city: "Karachi", areaLabel: branches[0].areaLabel, addressLine1: branches[0].addressLine1 },
        games: ["cs2", "fc26", "tekken8"], branches,
        capacity: { pcSeats: inventory.regularPc + inventory.premiumPc, consoleSeats: inventory.ps5, consolePlatform: "PS5" },
        pricing: {
          pc: { regular: { price: 3, count: inventory.regularPc }, premium: { price: 5, count: inventory.premiumPc } },
          console: { ps5: { price1v1: 3, price2v2: 5, count: inventory.ps5 } }, currency: "PKR",
        },
        defaultPricing: { hourlyRate: 3, currency: "PKR" }, hourlyRate: 3, ps5HourlyRate: 3, approvedAt: now,
        updatedAt: now,
      };
      // Keep other manual-QA branches and their resources attached to the zone.
      // The fixture owns only its named branch and must not replace the branch list.
      zoneDoc.branches = [
        ...(existing?.branches || []).filter((branch: any) => branch.branchId !== branchId),
        ...branches,
      ];
      if (existing && (existing.isDemo !== true || existing.seedSource !== seedSource)) {
        throw new Error(`Refusing to modify a non-fixture venue owned by ${admin.email}.`);
      }
      const zoneId = existing?._id || await ctx.db.insert("zones", { ...zoneDoc, createdAt: now });
      if (existing) await ctx.db.patch(zoneId, zoneDoc);
      zoneIds.push(zoneId);
      const pcSeed = `${seedSource}:zone:${i + 1}:pc`;
      const consoleSeed = `${seedSource}:zone:${i + 1}:console`;
      const branchResources = await ctx.db.query("zoneResources").withIndex("by_zoneId_and_branchId", (q) => q.eq("zoneId", zoneId).eq("branchId", branchId)).collect();
      const usedResourceIds = new Set<string>();
      const specs = [
        ...Array.from({ length: inventory.regularPc }, (_, index) => ({
          key: `${pcSeed}:regular:${index + 1}`, name: `Regular PC ${String(index + 1).padStart(2, "0")}`,
          kind: "pc", assetType: "pc", tier: "regular", hourlyRate: 3, lifecycleStatus: index === inventory.regularPc - 1 ? "maintenance" as const : "available" as const,
        })),
        ...Array.from({ length: inventory.premiumPc }, (_, index) => ({
          key: `${pcSeed}:premium:${index + 1}`, name: `Premium PC ${String(index + 1).padStart(2, "0")}`,
          kind: "pc", assetType: "pc", tier: "premium", hourlyRate: 5, lifecycleStatus: "available" as const,
        })),
        ...Array.from({ length: inventory.ps5 }, (_, index) => ({
          key: `${consoleSeed}:ps5:${index + 1}`, name: `PS5 Station ${String(index + 1).padStart(2, "0")}`,
          kind: "console", assetType: "console", tier: "ps5", hourlyRate: 3, lifecycleStatus: "available" as const,
        })),
      ];
      for (const spec of specs) {
        const keyed = await ctx.db.query("zoneResources").withIndex("by_seedSource", (q) => q.eq("seedSource", spec.key)).unique();
        // Only reuse a resource with this exact fixture key. A same-tier row
        // may belong to unrelated manual QA even when it is in the same zone.
        const prior = keyed;
        if (prior && prior.zoneId !== zoneId) {
          throw new Error(`Refusing to reuse a resource outside this synthetic venue: ${spec.key}.`);
        }
        if (prior && prior.isDemo !== true) {
          throw new Error(`Refusing to modify a non-fixture resource in the synthetic venue: ${spec.key}.`);
        }
        if (prior) usedResourceIds.add(String(prior._id));
        const values: any = {
          zoneId, branchId, kind: spec.kind, name: spec.name, assetType: spec.assetType, tier: spec.tier,
          lifecycleStatus: prior && (prior.lifecycleStatus === "held" || prior.lifecycleStatus === "booked")
            ? prior.lifecycleStatus : spec.lifecycleStatus,
          isActive: true, isDemo: true, seedSource: spec.key,
          capacity: 1, hourlyRate: spec.hourlyRate, updatedAt: now,
        };
        const resourceId = prior?._id || await ctx.db.insert("zoneResources", { ...values, createdAt: now });
        usedResourceIds.add(String(resourceId));
        if (prior) await ctx.db.patch(resourceId, { ...values,
          lifecycleStatus: prior.lifecycleStatus === "held" || prior.lifecycleStatus === "booked"
            ? prior.lifecycleStatus : spec.lifecycleStatus,
        });
        if (!prior) branchResources.push({ _id: resourceId, ...values } as any);
        resourceIds.push(resourceId);
      }
      const targetCounts = new Map<string, number>();
      for (const spec of specs) targetCounts.set(`${spec.assetType}:${spec.tier}`, (targetCounts.get(`${spec.assetType}:${spec.tier}`) || 0) + 1);
      for (const [category, target] of targetCounts) {
        const [assetType, tier] = category.split(":");
        const active = branchResources.filter((resource) => resource.isDemo === true
          && String(resource.seedSource || "").startsWith(`${seedSource}:`)
          && resource.isActive !== false && resource.assetType === assetType && resource.tier === tier
          && ["seat", "pc", "console"].includes(resource.kind));
        for (const surplus of active.slice(target)) {
          if (surplus.bookingRequestId || surplus.matchroomId || surplus.lifecycleStatus === "held" || surplus.lifecycleStatus === "booked") {
            throw new Error(`Synthetic inventory has a referenced surplus resource requiring manual reconciliation: ${surplus.name}.`);
          }
          await ctx.db.patch(surplus._id, { isActive: false, updatedAt: now });
        }
      }
      const rules = [
        { assetType: "pc", tier: "regular", flatRate: 3, name: "Manual QA regular PC hourly rate" },
        { assetType: "pc", tier: "premium", flatRate: 5, name: "Manual QA premium PC hourly rate" },
      ];
      const existingZoneRules = await ctx.db.query("pricingRules").withIndex("by_zoneId", (q) => q.eq("zoneId", zoneId)).collect();
      for (const legacyName of ["PC hourly rate", "Console hourly rate", "Manual QA PS5 1v1 hourly rate"]) {
        for (const legacy of existingZoneRules.filter((entry) => entry.name === legacyName && entry.isEnabled)) {
          await ctx.db.patch(legacy._id, { isEnabled: false, updatedAt: now });
        }
      }
      for (const rule of rules) {
        const existingRules = await ctx.db.query("pricingRules").withIndex("by_zoneId_and_assetType", (q) => q.eq("zoneId", zoneId).eq("assetType", rule.assetType)).collect();
        const prior = existingRules.find((entry) => entry.name === rule.name);
        const values: any = { zoneId, branchId, assetType: rule.assetType, tier: rule.tier, isEnabled: true, priority: 1, ruleType: "fixed_override", flatRate: rule.flatRate, name: rule.name, description: "Synthetic QA pricing in PKR/hour; no payment request is created.", createdByUid: String(ownerId), updatedAt: now };
        if (prior) await ctx.db.patch(prior._id, values);
        else await ctx.db.insert("pricingRules", { ...values, createdAt: now });
      }
    }

    const teamIds: any[] = [];
    for (let i = 0; i < 2; i += 1) {
      const teamPlayers = players.slice(i * 3, i * 3 + 3);
      const captain = teamPlayers[0];
      const members = teamPlayers.map((p) => userIds.get(p.email.toLowerCase()));
      const name = `Manual QA ${i === 0 ? "CS2 Alpha" : "CS2 Bravo"}`;
      const existing = await ctx.db.query("teams").withIndex("by_nameLower", (q) => q.eq("nameLower", name.toLowerCase())).unique();
      const teamValues: any = {
        name, nameLower: name.toLowerCase(), tag: i === 0 ? "MQA" : "MQB", game: "cs2",
        captainUid: members[0], captainUsername: captain.username, memberUids: members.map(String),
        memberCount: members.length, maxMembers: 5, mainRosterSize: 2, maxSubstitutes: 1,
        description: "Synthetic Matchhai manual QA team.", stats: { wins: 0, losses: 0, matchesPlayed: 0 }, status: "active", updatedAt: now,
      };
      const teamId = existing?._id || await ctx.db.insert("teams", { ...teamValues, createdAt: now });
      teamIds.push(teamId);
      if (!existing) {
        for (let j = 0; j < members.length; j += 1) {
          await ctx.db.insert("teamMembers", { teamId, odxerId: members[j], username: teamPlayers[j].username, role: j === 0 ? "captain" : "member", rosterRole: j < 2 ? "main" : "substitute", rosterOrder: j, joinedAt: now });
        }
      }
      // Synthetic eligibility only: no KYC, phone, Steam, or FACEIT claims.
      // Restrict profile updates to fixture-owned players and preserve all
      // existing wallet, membership, and financial history fields.
      for (const memberId of members) {
        const player: any = await ctx.db.get(memberId);
        if (!player || player.isDemo !== true || player.seedSource !== seedSource || player.accountType !== "player") {
          throw new Error("Refusing to grant CS2 fixture eligibility to a non-fixture account.");
        }
        await ctx.db.patch(memberId, { playsCs2: true, updatedAt: now });
      }
    }

    const primaryPlayerId = userIds.get(players[0].email.toLowerCase());
    const bookingMarker = `${seedSource}:booking:1`;
    const priorBooking = await ctx.db.query("bookingRequests").withIndex("by_userId", (q) => q.eq("userId", primaryPlayerId)).filter((q) => q.eq(q.field("notes"), bookingMarker)).first();
    const startsAt = now + 3 * 24 * 60 * 60 * 1000;
    const bookingValues: any = { userId: primaryPlayerId, gameKey: "cs2", zoneId: zoneIds[0], userName: players[0].fullName, title: "CS2 PC session", description: "Synthetic QA booking request", maxPlayers: 2, format: "2v2", durationHours: 2, teamMode: "solo", status: "open", preferredDate: startsAt, preferredTime: "19:00", scheduledStartAt: startsAt, locationMode: "zone", playerCount: 1, paymentStatus: "unpaid", paymentAmount: 1000, currency: "PKR", notes: bookingMarker, createdAt: now, updatedAt: now };
    if (!priorBooking) await ctx.db.insert("bookingRequests", bookingValues);

    const roomCode = `${seedSource.toUpperCase()}_ROOM_01`;
    const priorRoom = await ctx.db.query("matchrooms").withIndex("by_matchCode", (q) => q.eq("matchCode", roomCode)).unique();
    const roomValues: any = { hostUid: String(primaryPlayerId), hostName: players[0].fullName, game: "cs2", title: "Karachi Weekend CS2 Tournament Scrim", description: "Tournament-style synthetic scrim for manual QA.", status: "open", maxPlayers: 5, currentPlayers: 1, players: [{ uid: String(primaryPlayerId), username: players[0].username, joinedAt: now }], playerUids: [String(primaryPlayerId)], slotsA: [{ slotId: "A1", status: "confirmed", uid: String(primaryPlayerId), user: { uid: String(primaryPlayerId), username: players[0].username } }], slotsB: [{ slotId: "B1", status: "open" }], locationMode: "zone", zoneId: String(zoneIds[0]), branchId: "manual-qa-branch-1", resourceIds: [resourceIds[0]], scheduledStartAt: startsAt, scheduledDate: new Date(startsAt).toISOString().slice(0, 10), scheduledTime: "19:00", durationMinutes: 120, pricing: { perPlayer: 500, currency: "PKR" }, format: "tournament_scrim", bookingSource: "seed", matchCode: roomCode, createdAt: now, updatedAt: now };
    if (!priorRoom) await ctx.db.insert("matchrooms", roomValues);

    const priorChallenge = await ctx.db.query("teamChallenges").withIndex("by_challengerTeamId", (q) => q.eq("challengerTeamId", teamIds[0])).filter((q) => q.eq(q.field("opponentTeamId"), teamIds[1])).first();
    const challengeValues: any = { challengerTeamId: teamIds[0], challengerTeamName: "Manual QA CS2 Alpha", opponentTeamId: teamIds[1], opponentTeamName: "Manual QA CS2 Bravo", game: "cs2", gameKey: "cs2", status: "pending", captainAUid: userIds.get(players[0].email.toLowerCase()), captainAName: players[0].fullName, captainBUid: userIds.get(players[3].email.toLowerCase()), captainBName: players[3].fullName, format: "2v2", seriesType: "bo1", maxPlayers: 4, scheduledDate: new Date(startsAt).toISOString().slice(0, 10), scheduledTime: "20:00", pricePerPlayer: 500, teamAPaymentAmount: 1000, teamBPaymentAmount: 1000, paymentMode: "paid", teamAPaymentState: "unpaid", teamBPaymentState: "unpaid", message: "Synthetic development challenge; checkout must use the application payment engine.", createdAt: now, updatedAt: now };
    if (!priorChallenge) {
      await ctx.db.insert("teamChallenges", challengeValues);
    }

    // Financial history and balances are never manufactured by fixture seeding.
    // Exercise wallet funding through the isolated synthetic payment engine.
    const walletTransactions = 0;

    return {
      accounts: args.accounts.length, ...counts, zones: 2, resources: 15 + 12 + 6 + 20 + 15 + 8, pricingRules: 4, teams: 2,
      bookings: 1, matchrooms: 1, challenges: 1, walletTransactions, tournaments: 0,
      tournamentSupport: "No tournament table or tournament API exists in this Convex schema; the seeded matchroom is labeled as a tournament scrim. Wallet balances and ledger rows are not seeded.",
    };
  },
});
