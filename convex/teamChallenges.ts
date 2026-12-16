import { v } from "convex/values";
import { isAccountSuspensionActive } from "./accountStatusPolicy";

import { api, internal } from "./_generated/api";
import { mutation, query, internalMutation, type MutationCtx } from "./_generated/server";
import { Id, type Doc } from "./_generated/dataModel";
import { KYC_VERIFICATION_REQUIRED_MESSAGE, assertKycAccessAllowed } from "./kycGate";
import { readLegacyFundedPayment } from "./legacyPaymentFunding";
import { listSuperAdminNotificationRecipients } from "./superAdminAccess";
import {
  CHALLENGE_ABANDON_TTL_MS,
  CHALLENGE_ACCEPT_TTL_MS,
  getTeamChallengeLifecycleDueAt,
  withTeamChallengeLifecycleDueAt,
} from "./maintenanceDue";
import { isMaintenanceJobEnabled } from "./runtimeEnv";
import { requireCurrentUser } from "./authz";
import { assertNewGameEntityCreationAllowed } from "./gameAvailabilityPolicy";
import { assertBranchOperatingHoursAvailable } from "./branchOperatingHours";
import { assertZoneResourceCapacityAvailable } from "./bookingConflicts";
import { assertUsersCanShareMatchroom, BLOCKED_MATCHROOM_PARTICIPANT_CODE } from "./userBlockPolicy";
import { getSafeScheduleAt } from "./schedulingSafety";

const venueChoiceValidator = v.object({
  zoneId: v.string(),
  venueName: v.string(),
  areaLabel: v.optional(v.union(v.string(), v.null())),
  branchId: v.optional(v.string()),
  branchName: v.optional(v.string()),
});

const challengeStatuses = new Set([
  "pending",
  "accepted",
  "venue_proposed",
  "venue_confirmed",
  "admin_pending",
  "completed",
  "rejected",
  "expired",
]);

async function patchTeamChallengeWithLifecycleDueAt(
  ctx: any,
  challenge: any,
  patch: Record<string, any>,
  now = Date.now(),
) {
  const lifecyclePatch = withTeamChallengeLifecycleDueAt(challenge, patch, now);
  await ctx.db.patch(challenge._id, lifecyclePatch);
  const fresh = await ctx.db.get(challenge._id);
  if (fresh) await scheduleNextTeamChallengeLifecycle(ctx, fresh);
}

async function scheduleNextTeamChallengeLifecycle(ctx: any, challenge: any) {
  const dueAt = Number(challenge?.lifecycleDueAt || 0);
  if (!challenge?._id || !Number.isFinite(dueAt) || dueAt <= 0 || dueAt === Number.MAX_SAFE_INTEGER) return;
  if (Number(challenge.lifecycleScheduledAt || 0) === dueAt && challenge.lifecycleScheduledFnId) return;
  if (challenge.lifecycleScheduledFnId) {
    // A changed deadline supersedes the previous one. It may already have
    // completed, so cancellation is deliberately best effort; the callback's
    // expectedDueAt check remains the correctness guard for stale jobs.
    try {
      await ctx.scheduler.cancel(challenge.lifecycleScheduledFnId as any);
    } catch (_error) {
      // Convex rejects cancellation of a completed/running scheduled row.
    }
  }
  const scheduledId = await ctx.scheduler.runAt(
    getSafeScheduleAt(dueAt)!,
    internal.teamChallenges.processScheduledExpiry,
    { challengeId: challenge._id, expectedDueAt: dueAt },
  );
  await ctx.db.patch(challenge._id, {
    lifecycleScheduledAt: dueAt,
    lifecycleScheduledFnId: String(scheduledId),
  });
}

const TEAM_CHALLENGE_MIN_SCHEDULE_DAYS = 2;
const TEAM_CHALLENGE_MAX_SCHEDULE_MONTHS = 2;
const TEAM_CHALLENGE_MIN_SCHEDULE_MS = TEAM_CHALLENGE_MIN_SCHEDULE_DAYS * 24 * 60 * 60 * 1000;

function addMonths(date: Date, months: number) {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
}

function validateTeamChallengeScheduledAt(scheduledAt: unknown, nowMs = Date.now()) {
  if (typeof scheduledAt !== "number" || !Number.isFinite(scheduledAt)) {
    throw new Error("Invalid challenge date/time.");
  }

  const now = new Date(nowMs);
  const minAt = nowMs + TEAM_CHALLENGE_MIN_SCHEDULE_MS;
  const maxAt = addMonths(now, TEAM_CHALLENGE_MAX_SCHEDULE_MONTHS).getTime();

  if (scheduledAt < minAt) {
    throw new Error("Team challenges must be scheduled at least 2 days in advance.");
  }
  if (scheduledAt > maxAt) {
    throw new Error("Team challenges cannot be scheduled more than 2 months in advance.");
  }
}

export function getChallengeSeriesHours(gameKey: string, seriesType?: string | null) {
  const game = String(gameKey || "").toLowerCase();
  const series = String(seriesType || "BO1").toUpperCase();
  if (["cs2", "cs16", "valorant"].includes(game)) return series === "BO3" ? 3 : series === "BO5" ? 5 : 1;
  if (["fc26", "fc25", "padel", "pickleball"].includes(game)) return series === "BO3" ? 1 : series === "BO5" ? 2 : series === "BO10" ? 3 : 1;
  if (game === "tekken8") return series === "BO20" ? 2 : series === "BO40" ? 3 : 1;
  if (game === "indoor_cricket") return 2;
  if (game === "futsal") return 1;
  return series === "BO3" ? 2 : series === "BO5" ? 3 : 1;
}

function getChallengeDurationMinutes(gameKey: string, seriesType?: string | null) {
  const game = String(gameKey || "").toLowerCase();
  const series = String(seriesType || "BO1").toUpperCase();
  if (["cs2", "cs16", "valorant"].includes(game)) return series === "BO5" ? 300 : series === "BO3" ? 180 : 60;
  if (["fc25", "fc26"].includes(game)) return series === "BO10" ? 180 : series === "BO5" ? 120 : series === "BO3" ? 60 : 30;
  if (game === "tekken8") return series === "BO40" ? 180 : series === "BO20" ? 120 : 60;
  if (game === "indoor_cricket") return 120;
  return series === "BO10" ? 180 : series === "BO5" ? 120 : 60;
}

function getChallengeResourceContext(rateKey?: string | null) {
  const [rawAssetType, tierOrSurface] = String(rateKey || "").toLowerCase().split(":");
  const assetType = rawAssetType === "cricket" ? "indoor_cricket" : rawAssetType;
  const tier = ["pc", "console"].includes(assetType) ? tierOrSurface : undefined;
  const surface = !["pc", "console"].includes(assetType) ? tierOrSurface : undefined;
  return { assetType, tier, surface };
}

async function assertChallengeVenueAvailable(ctx: any, input: {
  zone: any;
  branchId?: string | null;
  game: string;
  rateKey?: string | null;
  scheduledAt?: number | null;
  seriesType?: string | null;
}) {
  const scheduledAt = Number(input.scheduledAt || 0);
  if (!Number.isFinite(scheduledAt) || scheduledAt <= 0) throw new Error("Invalid challenge date/time.");
  const durationMinutes = getChallengeDurationMinutes(input.game, input.seriesType);
  await assertBranchOperatingHoursAvailable(ctx, {
    zoneId: input.zone._id,
    zone: input.zone,
    branchId: input.branchId,
    scheduledStartAt: scheduledAt,
    durationMinutes,
  });
  const resource = getChallengeResourceContext(input.rateKey);
  await assertZoneResourceCapacityAvailable(ctx, {
    zoneId: String(input.zone._id),
    branchId: input.branchId,
    game: input.game,
    selectedZoneRateKey: input.rateKey,
    requestedResourceAssetType: resource.assetType,
    requestedResourceTier: resource.tier,
    requestedResourceSurface: resource.surface,
    scheduledStartAt: scheduledAt,
    durationMinutes,
  });
}

function positivePrice(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function preferredConsolePrice(tier: any, maxPlayers: number) {
  const preferred = maxPlayers > 2 ? tier?.price2v2 : tier?.price1v1;
  return positivePrice(preferred)
    || positivePrice(tier?.price1v1)
    || positivePrice(tier?.price2v2)
    || positivePrice(tier?.price);
}

function resolveZoneBranch(zone: any, branchId?: string | null) {
  const branches = [
    ...(Array.isArray(zone?.branches) ? zone.branches : []),
    ...(zone?.primaryBranch ? [zone.primaryBranch] : []),
  ];
  const requested = String(branchId || "").trim();
  return requested
    ? branches.find((branch: any, index: number) => String(branch?.id || branch?.branchId || `branch_${index + 1}`) === requested)
    : branches[0];
}

function getAuthoritativeZoneRates(zone: any, gameKey: string, maxPlayers: number, branchId?: string | null) {
  const game = String(gameKey || "").toLowerCase();
  const branches = Array.isArray(zone?.branches) ? zone.branches : [];
  const selectedBranch = branchId
    ? branches.find((branch: any, index: number) => String(branch?.id || branch?.branchId || `branch_${index + 1}`) === String(branchId))
    : (branches[0] || zone?.primaryBranch);
  const sources = [selectedBranch?.pricing, zone?.pricing].filter(Boolean);
  const rates = new Map<string, { label: string; price: number }>();
  const add = (key: string, label: string, value: unknown) => {
    const price = positivePrice(value);
    if (price > 0 && !rates.has(key)) rates.set(key, { label, price });
  };
  const title = (value: string) => value.split(/[_-]/g).filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");

  for (const pricing of sources) {
    if (["cs2", "cs16", "valorant"].includes(game)) {
      add("pc:regular", "Regular", pricing?.pc?.regular?.price);
      add("pc:premium", "Premium", pricing?.pc?.premium?.price);
      add("pc:elite", "Elite", pricing?.pc?.elite?.price);
    } else if (["fc26", "fc25", "tekken8"].includes(game)) {
      const format = maxPlayers > 2 ? "2v2" : "1v1";
      for (const key of ["regular", "premium", "elite", "ps5", "xbox"] as const) {
        add(`console:${key}`, `${key === "ps5" ? "PS5" : key === "xbox" ? "Xbox" : title(key)} (${format})`, preferredConsolePrice(pricing?.console?.[key], maxPlayers));
      }
    } else {
      const sourceKey = game === "indoor_cricket" ? "cricket" : game;
      const values = game === "indoor_cricket"
        ? (pricing?.indoorCricket || pricing?.indoor_cricket || {})
        : (pricing?.[game] || {});
      for (const [key, value] of Object.entries(values)) {
        add(`${sourceKey}:${key}`, title(key), (value as any)?.price);
      }
    }
  }
  return rates;
}

async function getAuthenticatedUserId(ctx: any, expectedUid?: string | null): Promise<Id<"users">> {
  const { user } = await requireCurrentUser(ctx);
  assertKycAccessAllowed(user, KYC_VERIFICATION_REQUIRED_MESSAGE);
  if (expectedUid && String(expectedUid) !== String(user._id)) {
    throw new Error("You can only perform this action for your own account");
  }
  return user._id;
}

async function validateTeamLineup(
  ctx: any,
  team: any,
  lineupInput: unknown,
  expectedSize: number,
  label: string,
) {
  const lineup = Array.isArray(lineupInput)
    ? lineupInput.map((uid) => String(uid || "").trim()).filter(Boolean)
    : [];
  if (lineup.length !== expectedSize || new Set(lineup).size !== expectedSize) {
    throw new Error(`${label} must contain exactly ${expectedSize} unique players.`);
  }
  if (!lineup.includes(String(team.captainUid))) {
    throw new Error(`${label} must include the team captain.`);
  }

  const members = await ctx.db
    .query("teamMembers")
    .withIndex("by_teamId", (q: any) => q.eq("teamId", team._id))
    .take(100);
  const memberIds = new Set(members.map((member: any) => String(member.odxerId)));
  if (lineup.some((uid) => !memberIds.has(uid))) {
    throw new Error(`${label} contains a player who is not on this team.`);
  }

  for (const uid of lineup) {
    const member = members.find((entry: any) => String(entry.odxerId) === uid);
    const user = member ? await ctx.db.get(member.odxerId) : null;
    const suspensionIsActive = isAccountSuspensionActive(user);
    if (!user || user.deletedAt || user.accountStatus === "deleted" || suspensionIsActive) {
      throw new Error(`${label} contains an inactive player.`);
    }
  }
  return lineup;
}

async function getTeamParticipantIds(ctx: any, team: any): Promise<Id<"users">[]> {
  const members = await ctx.db
    .query("teamMembers")
    .withIndex("by_teamId", (q: any) => q.eq("teamId", team._id))
    .take(100);
  const ids = [team.captainUid, ...members.map((member: any) => member.odxerId)]
    .filter(Boolean)
    .map((id: any) => String(id));
  return Array.from(new Set(ids)).map((id) => id as Id<"users">);
}

async function assertTeamParticipantsCanShareMatchroom(ctx: any, ...teams: any[]) {
  const rosters = await Promise.all(teams.map((team) => getTeamParticipantIds(ctx, team)));
  for (let left = 0; left < rosters.length; left += 1) {
    const leftIds = new Set(rosters[left].map(String));
    for (let right = left + 1; right < rosters.length; right += 1) {
      if (rosters[right].some((id) => leftIds.has(String(id)))) {
        throw new Error("Opposing teams cannot share the same player.");
      }
    }
  }
  const participantIds = Array.from(new Set(rosters.flat().map(String))).map((id) => id as Id<"users">);
  for (let index = 0; index < participantIds.length; index += 1) {
    await assertUsersCanShareMatchroom(ctx, participantIds[index], participantIds.slice(index + 1));
  }
}

async function assertChallengeParticipantsCanShareMatchroom(
  ctx: MutationCtx,
  challenge: {
    captainAUid?: Id<"users">;
    captainBUid?: Id<"users">;
    lineupA?: unknown;
    lineupB?: unknown;
  },
  lineupA: unknown = challenge.lineupA,
  lineupB: unknown = challenge.lineupB,
) {
  const participantIds = Array.from(new Set([
    ...(Array.isArray(lineupA) ? lineupA.map(String) : []),
    ...(Array.isArray(lineupB) ? lineupB.map(String) : []),
    challenge.captainAUid ? String(challenge.captainAUid) : "",
    challenge.captainBUid ? String(challenge.captainBUid) : "",
  ].filter(Boolean))).map((uid) => uid as Id<"users">);

  for (let index = 0; index < participantIds.length; index += 1) {
    await assertUsersCanShareMatchroom(ctx, participantIds[index], participantIds.slice(index + 1));
  }
}

async function requireChallenge(ctx: any, challengeId: Id<"teamChallenges">) {
  const challenge = await ctx.db.get(challengeId);
  if (!challenge) {
    throw new Error("Challenge not found");
  }
  return challenge;
}

function isCaptain(challenge: any, userId: Id<"users">) {
  return challenge.captainAUid === userId || challenge.captainBUid === userId;
}

async function requireCaptain(ctx: any, challengeId: Id<"teamChallenges">, expectedUid?: string | null) {
  const userId = await getAuthenticatedUserId(ctx, expectedUid);
  const challenge = await requireChallenge(ctx, challengeId);
  if (!isCaptain(challenge, userId)) {
    throw new Error("Only captains can update this challenge");
  }
  return { challenge, userId };
}

function buildCaptainChoices(challenge: any, updates: Record<string, any>) {
  return {
    ...(challenge.captainVenueChoices || {}),
    ...updates,
  };
}

function toChallengeRoute(challengeId: Id<"teamChallenges">) {
  return `/teams/challenge?id=${String(challengeId)}`;
}

async function createChallengeNotification(
  ctx: any,
  args: {
    type: string;
    toUid: Id<"users">;
    fromUid: Id<"users">;
    fromUsername: string;
    challengeId: Id<"teamChallenges">;
    dedupeKey: string;
    dedupePolicy: "upsert_active" | "replace_active" | "versioned_new";
    title: string;
    body: string;
    updateKind?: string;
    extraData?: Record<string, any>;
  }
) {
  return await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
    type: args.type,
    toUid: args.toUid,
    fromUid: args.fromUid,
    fromUsername: args.fromUsername,
    dedupeKey: args.dedupeKey,
    dedupePolicy: args.dedupePolicy,
    route: toChallengeRoute(args.challengeId),
    title: args.title,
    body: args.body,
    data: {
      challengeId: String(args.challengeId),
      updateKind: args.updateKind,
      href: toChallengeRoute(args.challengeId),
      ...args.extraData,
    },
  });
}

async function refundChallengerPaymentForRejectedChallenge(ctx: MutationCtx, challengeId: Id<"teamChallenges">, challenge: Doc<"teamChallenges">): Promise<{ refunded: boolean; amount: number; created: boolean }> {
  if (challenge.teamAPaymentStatus !== "paid") return { refunded: false, amount: 0, created: false };
  const captainAUid = challenge.captainAUid;
  if (!captainAUid) throw new Error("Legacy challenge refund requires identified original payer evidence; financial review required.");

  const related = await ctx.db.query("walletTransactions")
    .withIndex("by_userId_and_metadata_challengeId", (q) => q.eq("userId", captainAUid).eq("metadata.challengeId", String(challengeId)))
    .take(513);
  if (related.length > 512) throw new Error("Legacy challenge refund history requires financial review.");
  const originals = related.filter((row) => row.type === "withdrawal" && row.status === "completed"
    && row.metadata?.flow === "team_challenge" && row.metadata?.side === "teamA");
  if (originals.length !== 1) throw new Error("Legacy challenge refund requires one unambiguous original payment; financial review required.");
  const original = originals[0];
  if (challenge.teamAPaymentAmount != null && challenge.teamAPaymentAmount !== original.amount) {
    throw new Error("Legacy challenge amount conflicts with original payment evidence; financial review required.");
  }

  // Historical paid flags, nearby timestamps and team-scoped reference prefixes
  // cannot supply missing payment authority. The shared primitive validates the
  // exact original, currency, cumulative remainder and immutable retry identity.
  const result = await ctx.runMutation(internal.wallet.refundFunds, {
    userId: captainAUid, amount: original.amount, reference: `team_challenge_refund:${String(challengeId)}:teamA`,
    metadata: {
      flow: "team_challenge", reason: "challenge_rejected", challengeId: String(challengeId),
      challengerTeamId: String(challenge.challengerTeamId), opponentTeamId: String(challenge.opponentTeamId),
      originalTransactionId: String(original._id), originalReference: original.reference || null,
      originalPaymentStatus: challenge.teamAPaymentStatus,
    },
  });
  return { refunded: true, amount: original.amount, created: !result.alreadyApplied };
}

// Get challenge by ID
export const getById = query({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.actorUid);
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge) return null;
    if (!isCaptain(challenge, userId)) {
      return null;
    }
    let confirmedVenueIsActive: boolean | null = null;
    if (challenge.confirmedVenue?.zoneId) {
      const zone = await ctx.db.get(challenge.confirmedVenue.zoneId as Id<"zones">);
      confirmedVenueIsActive = Boolean(zone && zone.status === "active");
    }
    return { ...challenge, confirmedVenueIsActive };
  },
});

// Get challenge with teams
export const getWithTeams = query({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.actorUid);
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge || !isCaptain(challenge, userId)) return null;

    const challengerTeam = await ctx.db.get(challenge.challengerTeamId);
    const opponentTeam = await ctx.db.get(challenge.opponentTeamId);

    return {
      ...challenge,
      challengerTeam,
      opponentTeam,
    };
  },
});

export const listByChallengerTeam = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx);
    const team = await ctx.db.get(args.teamId);
    if (!team || team.captainUid !== userId) return [];
    return await ctx.db
      .query("teamChallenges")
      .withIndex("by_challengerTeamId", (q) => q.eq("challengerTeamId", args.teamId))
      .order("desc")
      .collect();
  },
});

export const listByOpponentTeam = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx);
    const team = await ctx.db.get(args.teamId);
    if (!team || team.captainUid !== userId) return [];
    return await ctx.db
      .query("teamChallenges")
      .withIndex("by_opponentTeamId", (q) => q.eq("opponentTeamId", args.teamId))
      .order("desc")
      .collect();
  },
});

export const listForTeam = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx);
    const team = await ctx.db.get(args.teamId);
    if (!team || team.captainUid !== userId) return [];

    const asChallenger = await ctx.db
      .query("teamChallenges")
      .withIndex("by_challengerTeamId", (q) => q.eq("challengerTeamId", args.teamId))
      .collect();
    const asOpponent = await ctx.db
      .query("teamChallenges")
      .withIndex("by_opponentTeamId", (q) => q.eq("opponentTeamId", args.teamId))
      .collect();

    return [...asChallenger, ...asOpponent].sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listPendingForTeam = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx);
    const team = await ctx.db.get(args.teamId);
    if (!team || team.captainUid !== userId) return [];

    const challenges = await ctx.db
      .query("teamChallenges")
      .withIndex("by_opponentTeamId", (q) => q.eq("opponentTeamId", args.teamId))
      .collect();

    return challenges.filter((challenge) => challenge.status === "pending");
  },
});

export const getPendingForOpponentByCaptain = query({
  args: {
    opponentTeamId: v.id("teams"),
    actorUid: v.optional(v.id("users")),
    challengerTeamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.actorUid);
    const challengerTeams = args.challengerTeamId
      ? [await ctx.db.get(args.challengerTeamId)]
      : await ctx.db
          .query("teams")
          .withIndex("by_captainUid", (q) => q.eq("captainUid", userId))
          .collect();
    const challengerTeamIds = new Set(
      challengerTeams
        .filter((team: any) => team && team.captainUid === userId)
        .map((team: any) => String(team._id)),
    );
    if (challengerTeamIds.size === 0) return null;

    const challenges = await ctx.db
      .query("teamChallenges")
      .withIndex("by_opponentTeamId", (q) => q.eq("opponentTeamId", args.opponentTeamId))
      .collect();
    const pending = challenges
      .filter((challenge: any) => challenge.status === "pending")
      .filter((challenge: any) => String(challenge.captainAUid || "") === String(userId))
      .filter((challenge: any) => challengerTeamIds.has(String(challenge.challengerTeamId)))
      .sort((a: any, b: any) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
    if (!pending) return null;

    return {
      challengeId: pending._id,
      challengerTeamId: pending.challengerTeamId,
      opponentTeamId: pending.opponentTeamId,
      status: pending.status,
    };
  },
});

export const create = mutation({
  args: {
    challengerTeamId: v.id("teams"),
    challengerTeamName: v.optional(v.string()),
    opponentTeamId: v.id("teams"),
    opponentTeamName: v.optional(v.string()),
    game: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const challenger = await ctx.db.get(args.challengerTeamId);
    const opponent = await ctx.db.get(args.opponentTeamId);
    if (!challenger || challenger.deletedAt || challenger.status === "deleted") {
      throw new Error("Challenging team not found");
    }
    if (!opponent || opponent.deletedAt || opponent.status === "deleted") {
      throw new Error("Opponent team not found");
    }
    if (String(challenger._id) === String(opponent._id)) {
      throw new Error("Choose another team to challenge");
    }

    const actorId = await getAuthenticatedUserId(ctx, challenger.captainUid);
    if (String(challenger.captainUid) !== String(actorId)) {
      throw new Error("Only the challenging captain can create this challenge");
    }
    assertNewGameEntityCreationAllowed(challenger.game);
    if (
      String(challenger.game || "").toLowerCase() !== String(opponent.game || "").toLowerCase()
      || String(args.game || "").toLowerCase() !== String(challenger.game || "").toLowerCase()
    ) {
      throw new Error("Both teams and the challenge must use the same game");
    }
    await assertTeamParticipantsCanShareMatchroom(ctx, challenger, opponent);

    const existing = await ctx.db
      .query("teamChallenges")
      .withIndex("by_challengerTeamId", (q) => q.eq("challengerTeamId", args.challengerTeamId))
      .order("desc")
      .take(50);
    if (existing.some((row: any) =>
      String(row.opponentTeamId) === String(args.opponentTeamId)
      && ["pending", "accepted", "venue_proposed", "venue_confirmed", "admin_pending"].includes(String(row.status))
    )) {
      throw new Error("An active challenge already exists between these teams");
    }

    // Backwards-compatible free/social challenge. The legacy argument contract
    // has no schedule, venue, rate, or lineup, so it must never enter the paid
    // booking flow. Current clients use createFull for scheduled bookings.
    const now = Date.now();
    const challengeDocument = {
      challengerTeamId: challenger._id,
      challengerTeamName: challenger.name,
      opponentTeamId: opponent._id,
      opponentTeamName: opponent.name,
      game: challenger.game,
      gameKey: challenger.game,
      status: "pending" as const,
      captainAUid: challenger.captainUid,
      captainAName: challenger.captainUsername || "Captain",
      captainBUid: opponent.captainUid,
      captainBName: opponent.captainUsername || "Captain",
      message: args.message?.trim() || undefined,
      maxPlayers: 0,
      pricePerPlayer: 0,
      paymentMode: "free" as const,
      teamAPaymentStatus: "unpaid" as const,
      teamBPaymentStatus: "unpaid" as const,
      commonAreas: [],
      createdAt: now,
      updatedAt: now,
    };
    const challengeId = await ctx.db.insert(
      "teamChallenges",
      withTeamChallengeLifecycleDueAt(null, challengeDocument, now),
    );
    const inserted = await ctx.db.get(challengeId);
    if (inserted) await scheduleNextTeamChallengeLifecycle(ctx, inserted);

    await createChallengeNotification(ctx, {
      type: "team.challenge_received",
      toUid: opponent.captainUid,
      fromUid: challenger.captainUid,
      fromUsername: challenger.captainUsername || "Captain",
      challengeId,
      dedupeKey: `team.challenge_received:${String(challengeId)}:${String(opponent.captainUid)}`,
      dedupePolicy: "upsert_active",
      title: "New team challenge",
      body: `${challenger.name} challenged ${opponent.name}`,
      extraData: {
        challengerTeamId: String(challenger._id),
        opponentTeamId: String(opponent._id),
        gameKey: challenger.game,
        legacyFreeChallenge: true,
      },
    });
    return challengeId;
  },
});

export const respond = mutation({
  args: {
    challengeId: v.id("teamChallenges"),
    accept: v.boolean(),
    lineupB: v.optional(v.array(v.string())),
    teamBPaymentStatus: v.optional(v.union(v.literal("unpaid"), v.literal("pending"), v.literal("paid"))),
    teamBPaymentAmount: v.optional(v.number()),
    actorUid: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    if (challenge.status !== "pending") {
      if (!args.accept && challenge.status === "rejected") {
        // New captain-paid model: return any held captain funds to wallets.
        await releaseChallengeHolds(ctx, args.challengeId, "challenge_rejected");
        const refundResult = await refundChallengerPaymentForRejectedChallenge(ctx, args.challengeId, challenge);
        if (refundResult.refunded && challenge.teamAPaymentStatus === "paid") {
          await ctx.db.patch(args.challengeId, {
            teamAPaymentStatus: "unpaid",
            updatedAt: Date.now(),
          });
        }
        return { ok: true, status: "rejected", chatId: challenge.chatId, refund: refundResult };
      }
      throw new Error("Challenge is not pending");
    }

    if (args.accept && challenge.captainBUid && challenge.captainBUid !== userId) {
      throw new Error("Only the challenged captain can accept at this stage");
    }

    const isLegacyFreeChallenge =
      challenge.paymentMode === "free"
      && !challenge.scheduledAt
      && !challenge.zoneRateKey
      && Number(challenge.pricePerPlayer || 0) === 0;
    let acceptedLineupB = challenge.lineupB;
    if (args.accept) {
      const opponent: any = await ctx.db.get(challenge.opponentTeamId);
      if (!opponent) throw new Error("Opponent team not found");
      if (isLegacyFreeChallenge) {
        const challenger = await ctx.db.get(challenge.challengerTeamId);
        if (!challenger) throw new Error("Challenging team not found");
        await assertTeamParticipantsCanShareMatchroom(ctx, challenger, opponent);
      } else {
        const expectedSize = Number(opponent.mainRosterSize || 0);
        if (!Number.isInteger(expectedSize) || expectedSize <= 0) {
          throw new Error("Opponent team active-lineup size is invalid");
        }
        acceptedLineupB = await validateTeamLineup(
          ctx,
          opponent,
          args.lineupB,
          expectedSize,
          "Team B lineup",
        );
        await assertChallengeParticipantsCanShareMatchroom(ctx, challenge, challenge.lineupA, acceptedLineupB);
      }
    }

    const nextStatus = args.accept ? "accepted" : "rejected";
    const chatId = args.accept ? challenge.chatId || String(args.challengeId) : challenge.chatId;
    if (!args.accept) {
      // New captain-paid model: Team B declined → return Team A captain's held
      // funds (and any Team B hold) to their wallets.
      await releaseChallengeHolds(ctx, args.challengeId, "challenge_rejected");
    }
    const refundResult = args.accept
      ? { refunded: false, amount: 0 }
      : await refundChallengerPaymentForRejectedChallenge(ctx, args.challengeId, challenge);

    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      status: nextStatus,
      chatId,
      lineupB: args.accept ? acceptedLineupB : challenge.lineupB,
      teamAPaymentStatus: !args.accept && refundResult.refunded ? "unpaid" : challenge.teamAPaymentStatus,
      // Payment state is server-owned: never trust a client-asserted "paid"
      // status or amount during acceptance.
      teamBPaymentStatus: args.accept ? "unpaid" : challenge.teamBPaymentStatus,
      teamBPaymentAmount: args.accept ? undefined : challenge.teamBPaymentAmount,
      updatedAt: Date.now(),
    });

    const recipientUid = challenge.captainAUid === userId ? challenge.captainBUid : challenge.captainAUid;
    const senderName =
      challenge.captainAUid === userId ? challenge.captainAName : challenge.captainBName;

    if (recipientUid) {
      await createChallengeNotification(ctx, {
        type: "team.challenge_updated",
        toUid: recipientUid,
        fromUid: userId,
        fromUsername: senderName || "Captain",
        challengeId: args.challengeId,
        dedupeKey: `team.challenge_updated:${String(args.challengeId)}:${String(recipientUid)}:${nextStatus}`,
        dedupePolicy: "versioned_new",
        title: args.accept ? "Challenge accepted" : "Challenge declined",
        body: args.accept
          ? `${challenge.opponentTeamName || "Opponent"} accepted the team challenge.`
          : refundResult.refunded && recipientUid === challenge.captainAUid
            ? `${challenge.opponentTeamName || "Opponent"} declined the team challenge. PKR ${refundResult.amount} was refunded to your wallet.`
            : `${challenge.opponentTeamName || "Opponent"} declined the team challenge.`,
        updateKind: nextStatus,
        extraData: !args.accept && refundResult.refunded
          ? {
              refundAmount: refundResult.amount,
              refundReference: `team_challenge_refund:${String(args.challengeId)}:teamA`,
            }
          : undefined,
      });
    }

    if (args.accept && !isLegacyFreeChallenge) {
      const freshChallenge = await ctx.db.get(args.challengeId);
      await notifyChallengePaymentRequired(ctx, freshChallenge || challenge, "teamB", "challenge_accepted");
    }

    return { ok: true, status: nextStatus, chatId };
  },
});

export const repairRejectedRefundsForCaptain = mutation({
  args: { actorUid: v.optional(v.id("users")) },
  returns: v.object({ ok: v.literal(true), repairedCount: v.number(), creditedAmount: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.actorUid);
    // A command processes bounded work; completed repairs leave this paid-only
    // index so the next explicit command progresses without a historical cursor.
    const batchSize = 10;
    const rejectedChallenges = await ctx.db
      .query("teamChallenges")
      .withIndex("by_captainAUid_status_teamAPaymentStatus", (q) =>
        q.eq("captainAUid", userId).eq("status", "rejected").eq("teamAPaymentStatus", "paid"),
      )
      .take(batchSize + 1);

    let repairedCount = 0;
    let creditedMinorUnits = 0;

    for (const challenge of rejectedChallenges.slice(0, batchSize)) {

      const refundResult = await refundChallengerPaymentForRejectedChallenge(ctx, challenge._id, challenge);
      if (!refundResult.refunded) continue;

      await ctx.db.patch(challenge._id, {
        teamAPaymentStatus: "unpaid",
        updatedAt: Date.now(),
      });

      repairedCount += 1;
      if (refundResult.created) {
        creditedMinorUnits += Math.round(refundResult.amount * 100);
        if (!Number.isSafeInteger(creditedMinorUnits)) throw new Error("Refund summary exceeds the supported monetary range.");
      }
    }

    return { ok: true as const, repairedCount, creditedAmount: creditedMinorUnits / 100, hasMore: rejectedChallenges.length > batchSize };
  },
});

export const proposeVenue = mutation({
  args: {
    challengeId: v.id("teamChallenges"),
    zoneId: v.id("zones"),
    zoneName: v.optional(v.string()),
    areaLabel: v.optional(v.union(v.string(), v.null())),
    branchId: v.optional(v.string()),
    branchName: v.optional(v.string()),
    actorUid: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    let recoveringUnavailableVenue = false;
    if (challenge.status === "venue_confirmed" && !challenge.matchroomId && challenge.confirmedVenue?.zoneId) {
      const currentZone = await ctx.db.get(challenge.confirmedVenue.zoneId as Id<"zones">);
      recoveringUnavailableVenue = !currentZone || currentZone.status !== "active";
    }
    if (!["accepted", "venue_proposed"].includes(challenge.status) && !recoveringUnavailableVenue) {
      throw new Error("Challenge is not in venue proposal state");
    }

    const zone = await ctx.db.get(args.zoneId);
    if (!zone || zone.status !== "active") {
      throw new Error("The selected venue is unavailable");
    }
    const selectedBranch = resolveZoneBranch(zone, args.branchId);
    const rates = getAuthoritativeZoneRates(
      zone,
      challenge.gameKey || challenge.game,
      Number(challenge.maxPlayers || 0),
      args.branchId,
    );
    const selectedRate = challenge.zoneRateKey ? rates.get(challenge.zoneRateKey) : null;
    if (!selectedRate) {
      throw new Error("The selected venue does not offer the challenge's selected rate");
    }
    const authoritativePricePerPlayer = Math.ceil(
      selectedRate.price * getChallengeSeriesHours(challenge.gameKey || challenge.game, challenge.seriesType),
    );
    await assertChallengeVenueAvailable(ctx, {
      zone,
      branchId: args.branchId,
      game: challenge.gameKey || challenge.game,
      rateKey: challenge.zoneRateKey,
      scheduledAt: challenge.scheduledAt,
      seriesType: challenge.seriesType,
    });
    if (
      Number(challenge.pricePerPlayer || 0) > 0
      && authoritativePricePerPlayer !== Number(challenge.pricePerPlayer)
    ) {
      throw new Error("This venue's price differs from the agreed challenge price. Create a new challenge for this venue.");
    }
    const venue = {
      zoneId: String(args.zoneId),
      venueName: zone.venueBrandName || zone.name,
      areaLabel: selectedBranch?.areaLabel || null,
      branchId: args.branchId,
      branchName: selectedBranch?.branchDisplayName || selectedBranch?.name || args.branchName,
    };

    const isCaptainAActor = challenge.captainAUid === userId;
    const captainVenueChoices = buildCaptainChoices(challenge, {
      [String(userId)]: venue,
    });
    const captainAChoice = isCaptainAActor ? venue : captainVenueChoices[String(challenge.captainAUid)];
    const captainBChoice = !isCaptainAActor ? venue : captainVenueChoices[String(challenge.captainBUid)];
    const bothConfirmed =
      captainAChoice &&
      captainBChoice &&
      captainAChoice.zoneId === captainBChoice.zoneId &&
      String(captainAChoice.branchId || "") === String(captainBChoice.branchId || "");

    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      status: bothConfirmed ? "venue_confirmed" : "venue_proposed",
      zoneId: bothConfirmed ? args.zoneId : undefined,
      zoneName: bothConfirmed ? venue.venueName : undefined,
      proposedVenueByCaptainA: isCaptainAActor ? venue : challenge.proposedVenueByCaptainA,
      alternativeVenueByCaptainB: !isCaptainAActor ? venue : challenge.alternativeVenueByCaptainB,
      captainVenueChoices,
      confirmedVenue: bothConfirmed ? venue : undefined,
      zoneRateLabel: selectedRate.label,
      zoneRatePrice: selectedRate.price,
      pricePerPlayer: authoritativePricePerPlayer,
      updatedAt: Date.now(),
    });

    const recipientUid = challenge.captainAUid === userId ? challenge.captainBUid : challenge.captainAUid;
    const senderName =
      challenge.captainAUid === userId ? challenge.captainAName : challenge.captainBName;

    if (recipientUid) {
      await createChallengeNotification(ctx, {
        type: "team.challenge_updated",
        toUid: recipientUid,
        fromUid: userId,
        fromUsername: senderName || "Captain",
        challengeId: args.challengeId,
        dedupeKey: `team.challenge_updated:${String(args.challengeId)}:${String(recipientUid)}:${bothConfirmed ? "venue_confirmed" : "venue_proposed"}`,
        dedupePolicy: "versioned_new",
        title: bothConfirmed ? "Venue confirmed" : "Alternative zone proposed",
        body: bothConfirmed
          ? `${venue.venueName} has been confirmed for the team challenge.`
          : `${venue.venueName} was proposed for the team challenge.`,
        updateKind: bothConfirmed ? "venue_confirmed" : "venue_proposed",
        extraData: {
          proposedVenueByCaptainA: isCaptainAActor ? venue : challenge.proposedVenueByCaptainA,
          alternativeVenueByCaptainB: !isCaptainAActor ? venue : challenge.alternativeVenueByCaptainB,
          confirmedVenue: bothConfirmed ? venue : undefined,
        },
      });
    }

    if (bothConfirmed) {
      // If both captains have already paid, this confirmation is the last gate
      // before the linked matchroom is created + sent to the zone admin.
      const latest = await ctx.db.get(args.challengeId);
      await maybeFinalizeChallengeBooking(ctx, latest);
    }

    return {
      ok: true,
      confirmedVenue: bothConfirmed ? venue : null,
      status: bothConfirmed ? "venue_confirmed" : "venue_proposed",
    };
  },
});

export const suggestAlternativeVenue = mutation({
  args: {
    challengeId: v.id("teamChallenges"),
    zoneId: v.id("zones"),
    branchId: v.optional(v.string()),
    branchName: v.optional(v.string()),
    actorUid: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    let recoveringUnavailableVenue = false;
    if (challenge.status === "venue_confirmed" && !challenge.matchroomId && challenge.confirmedVenue?.zoneId) {
      const currentZone = await ctx.db.get(challenge.confirmedVenue.zoneId as Id<"zones">);
      recoveringUnavailableVenue = !currentZone || currentZone.status !== "active";
    }
    if (!["accepted", "venue_proposed"].includes(challenge.status) && !recoveringUnavailableVenue) {
      throw new Error("Accept the challenge before suggesting an alternative venue");
    }
    if (String(challenge.captainBUid || "") !== String(userId)) {
      throw new Error("Only the challenged captain can suggest an alternative venue");
    }
    const zone = await ctx.db.get(args.zoneId);
    if (!zone || zone.status !== "active") {
      throw new Error("The selected venue is unavailable");
    }
    const selectedBranch = resolveZoneBranch(zone, args.branchId);
    const rates = getAuthoritativeZoneRates(
      zone,
      challenge.gameKey || challenge.game,
      Number(challenge.maxPlayers || 0),
      args.branchId,
    );
    const selectedRate = challenge.zoneRateKey ? rates.get(challenge.zoneRateKey) : null;
    if (!selectedRate) {
      throw new Error("The selected venue does not offer the challenge's selected rate");
    }
    const authoritativePricePerPlayer = Math.ceil(
      selectedRate.price * getChallengeSeriesHours(challenge.gameKey || challenge.game, challenge.seriesType),
    );
    if (authoritativePricePerPlayer !== Number(challenge.pricePerPlayer || 0)) {
      throw new Error("This venue's price differs from the agreed challenge price. Create a new challenge for this venue.");
    }
    await assertChallengeVenueAvailable(ctx, {
      zone,
      branchId: args.branchId,
      game: challenge.gameKey || challenge.game,
      rateKey: challenge.zoneRateKey,
      scheduledAt: challenge.scheduledAt,
      seriesType: challenge.seriesType,
    });
    const venue = {
      zoneId: String(zone._id),
      venueName: zone.venueBrandName || zone.name,
      areaLabel: selectedBranch?.areaLabel || null,
      branchId: args.branchId,
      branchName: selectedBranch?.branchDisplayName || selectedBranch?.name || args.branchName,
    };
    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      status: "venue_proposed",
      message: `Alternative venue proposed: ${venue.venueName}`,
      alternativeVenueByCaptainB: venue,
      confirmedVenue: undefined,
      zoneId: undefined,
      zoneName: undefined,
      captainVenueChoices: buildCaptainChoices(challenge, {
        [String(userId)]: venue,
      }),
      zoneRateLabel: selectedRate.label,
      zoneRatePrice: selectedRate.price,
      updatedAt: Date.now(),
    });
    return { ok: true, venue };
  },
});

export const confirmVenue = mutation({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const { challenge } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    if (challenge.status !== "venue_confirmed" || !challenge.confirmedVenue?.zoneId) {
      throw new Error("Both captains must agree on an active venue before it can be finalized");
    }

    const choices = buildCaptainChoices(challenge, {});
    const captainAChoice = choices[String(challenge.captainAUid)];
    const captainBChoice = choices[String(challenge.captainBUid)];
    if (
      !captainAChoice?.zoneId
      || captainAChoice.zoneId !== captainBChoice?.zoneId
      || captainAChoice.zoneId !== challenge.confirmedVenue.zoneId
      || String(captainAChoice.branchId || "") !== String(captainBChoice?.branchId || "")
      || String(captainAChoice.branchId || "") !== String(challenge.confirmedVenue.branchId || "")
    ) {
      throw new Error("The captains' venue choices no longer match");
    }
    const zone = await ctx.db.get(challenge.confirmedVenue.zoneId as Id<"zones">);
    if (!zone || zone.status !== "active") {
      throw new Error("The confirmed venue is no longer available");
    }
    await assertChallengeVenueAvailable(ctx, {
      zone,
      branchId: challenge.confirmedVenue.branchId,
      game: challenge.gameKey || challenge.game,
      rateKey: challenge.zoneRateKey,
      scheduledAt: challenge.scheduledAt,
      seriesType: challenge.seriesType,
    });

    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      status: "venue_confirmed",
      zoneName: challenge.confirmedVenue.venueName,
      updatedAt: Date.now(),
    });

    const latest = await ctx.db.get(args.challengeId);
    await maybeFinalizeChallengeBooking(ctx, latest);

    return true;
  },
});

export const complete = mutation({
  args: {
    challengeId: v.id("teamChallenges"),
    winnerId: v.id("teams"),
    score: v.optional(v.string()),
    actorUid: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    if (!challenge.matchroomId) {
      throw new Error("This challenge has no matchroom result workflow.");
    }
    const winner = String(args.winnerId) === String(challenge.challengerTeamId)
      ? "team1" as const
      : String(args.winnerId) === String(challenge.opponentTeamId)
        ? "team2" as const
        : null;
    if (!winner) throw new Error("Winner must be one of the challenged teams.");

    // Compatibility adapter: the old endpoint used to finalize immediately.
    // It now submits this captain's report to the same consensus workflow used
    // by current clients; the second captain/vote/admin path remains authoritative.
    await ctx.runMutation(api.matchrooms.submitCaptainReport, {
      matchroomId: challenge.matchroomId,
      captainUid: String(userId),
      winner,
    });
    return true;
  },
});

export const cancel = mutation({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    if (String(challenge.captainAUid) !== String(userId)) {
      throw new Error("Only the challenging captain can cancel");
    }
    if (challenge.matchroomId || challenge.status === "admin_pending") {
      throw new Error("This challenge is already linked to a booking and cannot be cancelled here.");
    }
    if (!["pending", "accepted", "venue_proposed", "venue_confirmed"].includes(String(challenge.status))) {
      throw new Error("This challenge is no longer cancellable.");
    }
    // Return holds and retain the terminal record for audit/reconciliation.
    await releaseChallengeHolds(ctx, args.challengeId, "challenge_cancelled");
    const fresh = await ctx.db.get(args.challengeId);
    if (!fresh) throw new Error("Challenge not found after releasing payment holds.");
    await patchTeamChallengeWithLifecycleDueAt(ctx, fresh, {
      status: "rejected",
      message: "Cancelled by the challenging captain",
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const createFull = mutation({
  args: {
    challengerTeamId: v.id("teams"),
    challengerTeamName: v.string(),
    opponentTeamId: v.id("teams"),
    opponentTeamName: v.string(),
    game: v.string(),
    status: v.string(),
    message: v.optional(v.string()),
    captainAUid: v.id("users"),
    captainAName: v.string(),
    captainBUid: v.id("users"),
    captainBName: v.string(),
    gameKey: v.string(),
    format: v.optional(v.union(v.string(), v.null())),
    seriesType: v.optional(v.union(v.string(), v.null())),
    maxPlayers: v.number(),
    scheduledDate: v.optional(v.string()),
    scheduledTime: v.optional(v.string()),
    scheduledAt: v.optional(v.number()),
    pricePerPlayer: v.optional(v.number()),
    zoneRateKey: v.optional(v.string()),
    zoneRateLabel: v.optional(v.string()),
    zoneRatePrice: v.optional(v.number()),
    teamAPaymentStatus: v.optional(v.union(v.literal("unpaid"), v.literal("pending"), v.literal("paid"))),
    teamBPaymentStatus: v.optional(v.union(v.literal("unpaid"), v.literal("pending"), v.literal("paid"))),
    teamAPaymentAmount: v.optional(v.number()),
    teamBPaymentAmount: v.optional(v.number()),
    proposedVenueByCaptainA: v.optional(venueChoiceValidator),
    commonAreas: v.optional(v.array(v.string())),
    lineupA: v.optional(v.array(v.string())),
    lineupB: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    if (!challengeStatuses.has(args.status) || args.status !== "pending") {
      throw new Error("Unsupported challenge status");
    }

    const challenger = await ctx.db.get(args.challengerTeamId);
    const opponent = await ctx.db.get(args.opponentTeamId);
    if (!challenger || !opponent) {
      throw new Error("Team not found");
    }
    // Existing challenges must still be finalizable so paid holds are never
    // stranded, but no new challenge may bypass the current game catalogue.
    assertNewGameEntityCreationAllowed(challenger.game);

    const actorId = await getAuthenticatedUserId(ctx, args.captainAUid);

    if (String(actorId) !== String(args.captainAUid)) {
      throw new Error("Only the challenging captain can create this challenge");
    }
    if (challenger.captainUid !== actorId) {
      throw new Error("Only the challenging captain can create this challenge");
    }
    if (opponent.captainUid !== args.captainBUid) {
      throw new Error("Opponent captain does not match this challenge");
    }
    if (String(challenger.game).toLowerCase() !== String(opponent.game).toLowerCase()) {
      throw new Error("Both teams must play the same game");
    }
    if (String(args.gameKey).toLowerCase() !== String(challenger.game).toLowerCase()) {
      throw new Error("Challenge game does not match the selected teams");
    }

    const teamASize = Number(challenger.mainRosterSize || 0);
    const teamBSize = Number(opponent.mainRosterSize || 0);
    if (!Number.isInteger(teamASize) || teamASize <= 0 || teamASize !== teamBSize) {
      throw new Error("Both teams must have the same configured active-lineup size");
    }
    const authoritativeMaxPlayers = teamASize + teamBSize;
    const lineupA = await validateTeamLineup(ctx, challenger, args.lineupA, teamASize, "Team A lineup");

    await assertChallengeParticipantsCanShareMatchroom(ctx, {
      captainAUid: args.captainAUid,
      captainBUid: args.captainBUid,
    }, lineupA, undefined);

    if (!args.proposedVenueByCaptainA?.zoneId) {
      throw new Error("Select a venue before creating the challenge");
    }
    let zone: any = null;
    try {
      zone = await ctx.db.get(args.proposedVenueByCaptainA.zoneId as Id<"zones">);
    } catch {
      zone = null;
    }
    if (!zone || zone.status !== "active") {
      throw new Error("The selected venue is unavailable");
    }
    const scheduledAt = typeof args.scheduledAt === "number" ? args.scheduledAt : undefined;
    validateTeamChallengeScheduledAt(scheduledAt, Date.now());
    const branchId = args.proposedVenueByCaptainA.branchId;
    const selectedBranch = resolveZoneBranch(zone, branchId);
    const rates = getAuthoritativeZoneRates(zone, args.gameKey, authoritativeMaxPlayers, branchId);
    const selectedRate = args.zoneRateKey ? rates.get(args.zoneRateKey) : null;
    if (!selectedRate) {
      throw new Error("The selected venue rate is unavailable");
    }
    const authoritativePricePerPlayer = Math.ceil(
      selectedRate.price * getChallengeSeriesHours(args.gameKey, args.seriesType),
    );
    if (!Number.isFinite(authoritativePricePerPlayer) || authoritativePricePerPlayer <= 0) {
      throw new Error("The selected venue does not have valid pricing for this challenge");
    }
    await assertChallengeVenueAvailable(ctx, {
      zone,
      branchId,
      game: args.gameKey,
      rateKey: args.zoneRateKey,
      scheduledAt,
      seriesType: args.seriesType,
    });

    // Never trust client-asserted payment state. The canonical wallet/provider
    // flow records captain holds after challenge creation.
    const safeTeamAPaymentStatus = "unpaid" as const;
    const safeTeamBPaymentStatus = "unpaid" as const;

    const now = Date.now();

    // Prevent spamming the same opponent team with duplicate pending challenges until the proposed time passes.
    if (args.status === "pending" && scheduledAt && scheduledAt > now) {
      const existing = await ctx.db
        .query("teamChallenges")
        .withIndex("by_challengerTeamId", (q) => q.eq("challengerTeamId", args.challengerTeamId))
        .order("desc")
        .take(50);

      const active = existing.find((row: any) =>
        String(row.opponentTeamId) === String(args.opponentTeamId)
        && row.status === "pending"
        && typeof row?.scheduledAt === "number"
        && row.scheduledAt > now
      );
      if (active) {
        throw new Error("You already have a pending challenge for this team. Wait until the scheduled time passes before challenging again.");
      }
    }

    const canonicalCaptainAVenue = {
      zoneId: String(zone._id),
      venueName: zone.venueBrandName || zone.name,
      areaLabel: selectedBranch?.areaLabel || null,
      branchId,
      branchName: selectedBranch?.branchDisplayName || selectedBranch?.name || args.proposedVenueByCaptainA.branchName,
    };
    const challengeDocument = {
      challengerTeamId: args.challengerTeamId,
      challengerTeamName: challenger.name,
      opponentTeamId: args.opponentTeamId,
      opponentTeamName: opponent.name,
      game: challenger.game,
      gameKey: challenger.game,
      status: "pending" as const,
      message: args.message,
      captainAUid: args.captainAUid,
      captainAName: challenger.captainUsername || args.captainAName,
      captainBUid: args.captainBUid,
      captainBName: opponent.captainUsername || args.captainBName,
      format: args.format ?? undefined,
      seriesType: args.seriesType ?? undefined,
      maxPlayers: authoritativeMaxPlayers,
      scheduledDate: args.scheduledDate,
      scheduledTime: args.scheduledTime,
      scheduledAt,
      pricePerPlayer: authoritativePricePerPlayer,
      zoneRateKey: args.zoneRateKey,
      zoneRateLabel: selectedRate.label,
      zoneRatePrice: selectedRate.price,
      teamAPaymentStatus: safeTeamAPaymentStatus,
      teamBPaymentStatus: safeTeamBPaymentStatus,
      teamAPaymentAmount: undefined,
      teamBPaymentAmount: undefined,
      proposedVenueByCaptainA: canonicalCaptainAVenue,
      alternativeVenueByCaptainB: undefined,
      captainVenueChoices: {
        [String(args.captainAUid)]: canonicalCaptainAVenue,
      },
      commonAreas: args.commonAreas || [],
      adminReviewStatus: null,
      lineupA,
      lineupB: undefined,
      createdAt: now,
      updatedAt: now,
    };
    const challengeId = await ctx.db.insert(
      "teamChallenges",
      withTeamChallengeLifecycleDueAt(null, challengeDocument, now),
    );
    const insertedChallenge = await ctx.db.get(challengeId);
    if (insertedChallenge) await scheduleNextTeamChallengeLifecycle(ctx, insertedChallenge);

    await createChallengeNotification(ctx, {
      type: "team.challenge_received",
      toUid: args.captainBUid,
      fromUid: args.captainAUid,
      fromUsername: args.captainAName || "Captain",
      challengeId,
      dedupeKey: `team.challenge_received:${String(challengeId)}:${String(args.captainBUid)}`,
      dedupePolicy: "upsert_active",
      title: "New team challenge",
      body: `${challengeDocument.challengerTeamName} challenged ${challengeDocument.opponentTeamName || "your team"}`,
      extraData: {
        challengerTeamId: String(args.challengerTeamId),
        challengerTeamName: challengeDocument.challengerTeamName,
        opponentTeamId: String(args.opponentTeamId),
        opponentTeamName: challengeDocument.opponentTeamName,
        gameKey: challengeDocument.gameKey,
        scheduledDate: args.scheduledDate,
        scheduledTime: args.scheduledTime,
        scheduledAt,
        pricePerPlayer: authoritativePricePerPlayer,
        zoneRateLabel: selectedRate.label,
        teamAPaymentStatus: safeTeamAPaymentStatus,
        teamBPaymentStatus: safeTeamBPaymentStatus,
        seriesType: args.seriesType ?? null,
        proposedVenueByCaptainA: challengeDocument.proposedVenueByCaptainA,
      },
    });

    const freshChallenge = await ctx.db.get(challengeId);
    await notifyChallengePaymentRequired(ctx, freshChallenge || { _id: challengeId, ...args }, "teamA", "challenge_created");

    return challengeId;
  },
});

export const update = mutation({
  args: {
    challengeId: v.id("teamChallenges"),
    status: v.optional(v.string()),
    zoneId: v.optional(v.id("zones")),
    zoneName: v.optional(v.string()),
    scheduledAt: v.optional(v.number()),
    message: v.optional(v.string()),
    adminReviewStatus: v.optional(
      v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.null())
    ),
    proposedVenueByCaptainA: v.optional(venueChoiceValidator),
    alternativeVenueByCaptainB: v.optional(venueChoiceValidator),
    confirmedVenue: v.optional(venueChoiceValidator),
    chatId: v.optional(v.string()),
    matchroomId: v.optional(v.id("matchrooms")),
    actorUid: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { challenge } = await requireCaptain(ctx, args.challengeId, args.actorUid);
    const { challengeId, actorUid: _actorUid, ...updates } = args;
    const privilegedKeys = [
      "status",
      "zoneId",
      "zoneName",
      "scheduledAt",
      "adminReviewStatus",
      "proposedVenueByCaptainA",
      "alternativeVenueByCaptainB",
      "confirmedVenue",
      "chatId",
      "matchroomId",
    ];
    const suppliedPrivilegedKeys = privilegedKeys.filter((key) => (updates as any)[key] !== undefined);
    if (suppliedPrivilegedKeys.length) {
      const isLegacyFreeMatchroomLink =
        suppliedPrivilegedKeys.every((key) => ["status", "confirmedVenue", "matchroomId"].includes(key))
        && updates.status === "venue_confirmed"
        && !!updates.confirmedVenue
        && !!updates.matchroomId;
      if (!isLegacyFreeMatchroomLink) {
        throw new Error("Use the dedicated challenge action for lifecycle, venue, and matchroom changes");
      }
      if (challenge.matchroomId || challenge.status !== "venue_confirmed" || !challenge.confirmedVenue) {
        throw new Error("This challenge cannot be linked through the legacy free-match path.");
      }
      if (
        String(updates.confirmedVenue!.zoneId) !== String(challenge.confirmedVenue.zoneId)
        || String(updates.confirmedVenue!.venueName) !== String(challenge.confirmedVenue.venueName)
      ) {
        throw new Error("The linked venue must match the captains' confirmed venue.");
      }
      const hasPaidState =
        Number(challenge.pricePerPlayer || 0) > 0
        || Number(challenge.teamAPaymentAmount || 0) > 0
        || Number(challenge.teamBPaymentAmount || 0) > 0
        || challenge.teamAPaymentStatus === "paid"
        || challenge.teamBPaymentStatus === "paid";
      if (hasPaidState) {
        throw new Error("Paid challenges are linked only by the canonical booking workflow.");
      }
      const room = await ctx.db.get(updates.matchroomId!);
      if (
        !room
        || room.bookingSource !== "challenge"
        || room.teamMode !== "team"
        || String(room.zoneId || "") !== String(challenge.confirmedVenue.zoneId)
        || String(room.captainUidA || "") !== String(challenge.captainAUid)
        || String(room.captainUidB || "") !== String(challenge.captainBUid)
        || String(room.teamId || "") !== String(challenge.challengerTeamId)
        || Number(room.pricing?.perPlayer || 0) > 0
        || room.paymentStatus === "paid"
      ) {
        throw new Error("The legacy matchroom does not match this free challenge.");
      }
      await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
        matchroomId: updates.matchroomId,
        updatedAt: Date.now(),
      });
      return true;
    }
    if (updates.message === undefined) return true;
    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      message: String(updates.message).trim().slice(0, 500),
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const listForCaptain = query({
  args: { captainUid: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.captainUid);
    const [asCaptainA, asCaptainB] = await Promise.all([
      ctx.db
        .query("teamChallenges")
        .withIndex("by_captainAUid_and_createdAt", (q) => q.eq("captainAUid", userId))
        .order("desc")
        .take(100),
      ctx.db
        .query("teamChallenges")
        .withIndex("by_captainBUid_and_createdAt", (q) => q.eq("captainBUid", userId))
        .order("desc")
        .take(100),
    ]);

    const unique = new Map(
      [...asCaptainA, ...asCaptainB].map((challenge) => [String(challenge._id), challenge]),
    );
    return Array.from(unique.values())
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 100);
  },
});

// ============================================================================
// CAPTAIN-PAID PAYMENT MODEL (server-owned hold / capture / release)
// ============================================================================
// Only the captain of each team pays the FULL team amount. Funds are HELD on
// create (Team A) / accept (Team B), CAPTURED when the challenge becomes final,
// or RELEASED to the captain's wallet on any failure. Reuses the same wallet
// hold primitives and deterministic-reference idempotency as solo matchrooms.
//
// IMPORTANT: this model intentionally does NOT write the legacy
// `teamAPaymentStatus`/`teamBPaymentStatus` fields. They remain "unpaid" so the
// legacy `refundChallengerPaymentForRejectedChallenge` path (which only fires
// when that status === "paid") stays dormant and can never double-credit
// alongside `releaseChallengeSide`. UI reads the new `*PaymentState` fields.

type ChallengeSide = "teamA" | "teamB";

function challengeTeamSize(challenge: any): number {
  const max = Number(challenge?.maxPlayers || 0);
  if (Number.isFinite(max) && max >= 2) return Math.max(1, Math.floor(max / 2));
  return 1;
}

function challengeSideAmount(challenge: any): number {
  const perPlayer = Number(challenge?.pricePerPlayer || 0);
  if (!Number.isFinite(perPlayer) || perPlayer <= 0) return 0;
  return Math.max(0, Math.ceil(perPlayer * challengeTeamSize(challenge)));
}

async function assertChallengeLineupReady(ctx: any, challenge: any, side: ChallengeSide) {
  const teamId = side === "teamA" ? challenge.challengerTeamId : challenge.opponentTeamId;
  const team = await ctx.db.get(teamId);
  if (!team) throw new Error("Team not found");
  const expectedSize = challengeTeamSize(challenge);
  if (Number(team.mainRosterSize || 0) !== expectedSize) {
    throw new Error("The challenge lineup size no longer matches the team roster");
  }
  return await validateTeamLineup(
    ctx,
    team,
    side === "teamA" ? challenge.lineupA : challenge.lineupB,
    expectedSize,
    side === "teamA" ? "Team A lineup" : "Team B lineup",
  );
}

function sideState(challenge: any, side: ChallengeSide): string {
  return String((side === "teamA" ? challenge.teamAPaymentState : challenge.teamBPaymentState) || "unpaid");
}
function sidePayerUid(challenge: any, side: ChallengeSide): Id<"users"> | undefined {
  return (side === "teamA" ? challenge.teamAPayerUid : challenge.teamBPayerUid) || undefined;
}
function sideAmountDue(challenge: any, side: ChallengeSide): number {
  return Number((side === "teamA" ? challenge.teamAAmountDue : challenge.teamBAmountDue) || 0);
}
function sideCaptainUid(challenge: any, side: ChallengeSide): Id<"users"> | undefined {
  return (side === "teamA" ? challenge.captainAUid : challenge.captainBUid) || undefined;
}
function sideHoldRef(challengeId: any, side: ChallengeSide) {
  return `team_challenge_hold:${String(challengeId)}:${side}`;
}
function sideCaptureRef(challengeId: any, side: ChallengeSide) {
  return `team_challenge_capture:${String(challengeId)}:${side}`;
}
function sideReleaseRef(challengeId: any, side: ChallengeSide) {
  return `team_challenge_release:${String(challengeId)}:${side}`;
}

// Maps generic side values to the concrete teamA*/teamB* schema fields.
function buildSidePatch(side: ChallengeSide, values: {
  paymentState?: string;
  payerUid?: Id<"users">;
  amountDue?: number;
  holdReference?: string | null;
  providerOrderRef?: string | null;
  heldAt?: number;
  capturedAt?: number;
  releasedAt?: number;
}): Record<string, any> {
  const p: Record<string, any> = {};
  const set = (a: string, b: string, val: any) => {
    if (val !== undefined) p[side === "teamA" ? a : b] = val;
  };
  set("teamAPaymentState", "teamBPaymentState", values.paymentState);
  set("teamAPayerUid", "teamBPayerUid", values.payerUid);
  set("teamAAmountDue", "teamBAmountDue", values.amountDue);
  set("teamAHoldReference", "teamBHoldReference", values.holdReference);
  set("teamAProviderOrderRef", "teamBProviderOrderRef", values.providerOrderRef);
  set("teamAHeldAt", "teamBHeldAt", values.heldAt);
  set("teamACapturedAt", "teamBCapturedAt", values.capturedAt);
  set("teamAReleasedAt", "teamBReleasedAt", values.releasedAt);
  return p;
}

async function notifySuperAdminsChallengePayment(
  ctx: any,
  args: { challenge: any; title: string; body: string; dedupeKey: string },
) {
  const superAdmins = await listSuperAdminNotificationRecipients(ctx);
  for (const admin of superAdmins) {
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "operations.general",
      toUid: admin._id,
      recipientRole: "super_admin",
      status: "pending",
      dedupeKey: `${args.dedupeKey}:${String(admin._id)}`,
      dedupePolicy: "replace_active",
      route: toChallengeRoute(args.challenge._id),
      title: args.title,
      body: args.body,
      data: {
        challengeId: String(args.challenge._id),
        href: toChallengeRoute(args.challenge._id),
      },
    });
  }
}

async function notifyChallengeWalletCredit(
  ctx: any,
  challenge: any,
  side: ChallengeSide,
  amount: number,
  reason: string,
) {
  const captainUid = sideCaptainUid(challenge, side);
  if (captainUid) {
    await createChallengeNotification(ctx, {
      type: "team.challenge_updated",
      toUid: captainUid,
      fromUid: captainUid,
      fromUsername: "MatchHai",
      challengeId: challenge._id,
      dedupeKey: `team.challenge_payment_returned:${String(challenge._id)}:${side}`,
      dedupePolicy: "versioned_new",
      title: "Payment returned to wallet",
      body: `Your Team Challenge payment of PKR ${amount} was added back to your MatchHai wallet.`,
      updateKind: "payment_released",
      extraData: { side, amount, reason },
    });
  }
  await notifySuperAdminsChallengePayment(ctx, {
    challenge,
    title: "Team Challenge payment returned",
    body: `PKR ${amount} (${side}) was returned to a captain's wallet (${reason}).`,
    dedupeKey: `team.challenge_payment_returned_admin:${String(challenge._id)}:${side}:${reason}`,
  });
}

async function notifyChallengePaymentHeld(ctx: any, challenge: any, side: ChallengeSide, amount: number) {
  const captainUid = sideCaptainUid(challenge, side);
  if (!captainUid) return;
  await createChallengeNotification(ctx, {
    type: "team.challenge_updated",
    toUid: captainUid,
    fromUid: captainUid,
    fromUsername: "MatchHai",
    challengeId: challenge._id,
    dedupeKey: `team.challenge_payment_held:${String(challenge._id)}:${side}`,
    dedupePolicy: "versioned_new",
    title: "Team payment held",
    body: `PKR ${amount} is held for your team. It will be charged only once the challenge is confirmed, and returned to your wallet if it is cancelled or expires.`,
    updateKind: "payment_held",
    extraData: { side, amount },
  });
}

async function notifyChallengePaymentRequired(
  ctx: any,
  challenge: any,
  side: ChallengeSide,
  reason: "challenge_created" | "challenge_accepted",
) {
  const captainUid = sideCaptainUid(challenge, side);
  if (!captainUid) return;

  const amount = challengeSideAmount(challenge);
  if (amount <= 0) return;

  const state = sideState(challenge, side);
  if (!["unpaid", "payment_required", "failed"].includes(state)) return;

  await createChallengeNotification(ctx, {
    type: "team.challenge_payment_required",
    toUid: captainUid,
    fromUid: captainUid,
    fromUsername: "MatchHai",
    challengeId: challenge._id,
    dedupeKey: `team.challenge_payment_required:${String(challenge._id)}:${side}`,
    dedupePolicy: "upsert_active",
    title: "Team Challenge payment required",
    body: `Pay PKR ${amount} for your team to continue this Team Challenge.`,
    updateKind: "payment_required",
    extraData: {
      side,
      amount,
      reason,
      paymentState: state,
    },
  });
}

// Places the captain's hold for a side. Idempotent: re-running while already
// held/captured is a no-op. holdFunds throws on insufficient balance (surfaced
// to the caller). When `providerOrderRef` is set the wallet has already been
// topped up by the provider flow, so the hold cannot fail on balance.
async function holdChallengeSide(
  ctx: any,
  challenge: any,
  side: ChallengeSide,
  payerUid: Id<"users">,
  amount: number,
  opts?: { providerOrderRef?: string | null },
) {
  const state = sideState(challenge, side);
  if (state === "held" || state === "captured") {
    return { ok: true as const, alreadyApplied: true, amount: sideAmountDue(challenge, side) || amount };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false as const, reason: "no_amount" };
  }

  const holdRef = sideHoldRef(challenge._id, side);
  await ctx.runMutation(internal.wallet.holdFunds, {
    userId: payerUid,
    amount,
    reference: holdRef,
    metadata: {
      flow: "team_challenge",
      side,
      challengeId: String(challenge._id),
      provider: opts?.providerOrderRef ? "easypaisa" : "wallet",
      orderRef: opts?.providerOrderRef || null,
    },
  });

  const now = Date.now();
  await ctx.db.patch(challenge._id, {
    paymentMode: "paid",
    ...buildSidePatch(side, {
      paymentState: "held",
      payerUid,
      amountDue: amount,
      holdReference: holdRef,
      providerOrderRef: opts?.providerOrderRef ?? undefined,
      heldAt: now,
    }),
    updatedAt: now,
  });

  const fresh = await ctx.db.get(challenge._id);
  await notifyChallengePaymentHeld(ctx, fresh || challenge, side, amount);
  return { ok: true as const, alreadyApplied: false, amount };
}

async function releaseChallengeSide(ctx: any, challenge: any, side: ChallengeSide, reason: string) {
  if (sideState(challenge, side) !== "held") return { released: false as const };
  const amount = sideAmountDue(challenge, side);
  const payerUid = sidePayerUid(challenge, side);
  if (!payerUid || !Number.isFinite(amount) || amount <= 0) return { released: false as const };

  await ctx.runMutation(internal.wallet.releaseHeldFunds, {
    userId: payerUid,
    amount,
    reference: sideReleaseRef(challenge._id, side),
    originalHoldReference: sideHoldRef(challenge._id, side),
    metadata: { source: "team_challenge_release", side, challengeId: String(challenge._id), reason },
  });

  const now = Date.now();
  await ctx.db.patch(challenge._id, {
    ...buildSidePatch(side, { paymentState: "released", releasedAt: now }),
    updatedAt: now,
  });
  await notifyChallengeWalletCredit(ctx, challenge, side, amount, reason);
  return { released: true as const, amount };
}

async function captureChallengeSide(ctx: any, challenge: any, side: ChallengeSide, reason: string) {
  if (sideState(challenge, side) !== "held") return { captured: false as const };
  const amount = sideAmountDue(challenge, side);
  const payerUid = sidePayerUid(challenge, side);
  if (!payerUid || !Number.isFinite(amount) || amount <= 0) return { captured: false as const };

  await ctx.runMutation(internal.wallet.captureHeldFunds, {
    userId: payerUid,
    amount,
    reference: sideCaptureRef(challenge._id, side),
    originalHoldReference: sideHoldRef(challenge._id, side),
    metadata: { source: "team_challenge_capture", side, challengeId: String(challenge._id), reason },
  });

  const now = Date.now();
  await ctx.db.patch(challenge._id, {
    ...buildSidePatch(side, { paymentState: "captured", capturedAt: now }),
    updatedAt: now,
  });
  return { captured: true as const, amount };
}

// Releases any held challenge holds (both sides). Safe to call from challenge
// reject/cancel/expire paths before a linked matchroom exists.
export async function releaseChallengeHolds(ctx: any, challengeId: Id<"teamChallenges">, reason: string) {
  for (const side of ["teamA", "teamB"] as const) {
    const fresh = await ctx.db.get(challengeId);
    if (!fresh) break;
    await releaseChallengeSide(ctx, fresh, side, reason);
  }
}

async function maybeMarkChallengeFundsReady(ctx: any, challenge: any) {
  if (!challenge) return;
  const bothHeld = sideState(challenge, "teamA") === "held" && sideState(challenge, "teamB") === "held";
  if (!bothHeld) return;
  // Both captains have paid. Notify both that funds are reserved.
  for (const side of ["teamA", "teamB"] as const) {
    const captainUid = sideCaptainUid(challenge, side);
    if (!captainUid) continue;
    await createChallengeNotification(ctx, {
      type: "team.challenge_updated",
      toUid: captainUid,
      fromUid: captainUid,
      fromUsername: "MatchHai",
      challengeId: challenge._id,
      dedupeKey: `team.challenge_both_paid:${String(challenge._id)}:${side}`,
      dedupePolicy: "versioned_new",
      title: "Both teams paid",
      body: "Both captains' payments are held. The challenge will proceed to venue confirmation.",
      updateKind: "both_paid",
    });
  }
  await maybeFinalizeChallengeBooking(ctx, challenge);
}

// Once both captains are held AND a venue is confirmed, create the linked,
// zone-owned matchroom server-side and enter the zone-admin approval pipeline.
// Idempotent: no-op if already linked or preconditions unmet.
async function maybeFinalizeChallengeBooking(ctx: any, challenge: any) {
  if (!challenge || challenge.matchroomId) return;
  const bothHeld = sideState(challenge, "teamA") === "held" && sideState(challenge, "teamB") === "held";
  if (!bothHeld) return;
  if (!challenge.confirmedVenue?.zoneId) return;
  const choices = buildCaptainChoices(challenge, {});
  const captainAChoice = choices[String(challenge.captainAUid)];
  const captainBChoice = choices[String(challenge.captainBUid)];
  if (
    challenge.status !== "venue_confirmed"
    || !captainAChoice?.zoneId
    || captainAChoice.zoneId !== captainBChoice?.zoneId
    || captainAChoice.zoneId !== challenge.confirmedVenue.zoneId
  ) {
    return;
  }
  const zone = await ctx.db.get(challenge.confirmedVenue.zoneId as Id<"zones">);
  if (!zone || zone.status !== "active") {
    const now = Date.now();
    await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
      status: "venue_proposed",
      zoneId: undefined,
      zoneName: undefined,
      confirmedVenue: undefined,
      proposedVenueByCaptainA: undefined,
      alternativeVenueByCaptainB: undefined,
      captainVenueChoices: {},
      updatedAt: now,
    }, now);
    for (const captainUid of [challenge.captainAUid, challenge.captainBUid]) {
      if (!captainUid) continue;
      await createChallengeNotification(ctx, {
        type: "team.challenge_updated",
        toUid: captainUid,
        fromUid: captainUid,
        fromUsername: "MatchHai",
        challengeId: challenge._id,
        dedupeKey: `team.challenge_venue_unavailable:${String(challenge._id)}:${String(captainUid)}:${String(challenge.confirmedVenue.zoneId)}`,
        dedupePolicy: "versioned_new",
        title: "Choose another venue",
        body: "The agreed venue is no longer available. Your payment remains held while both captains choose another venue.",
        updateKind: "venue_unavailable",
      });
    }
    return;
  }
  const result: any = await ctx.runMutation(internal.matchrooms.createTeamChallengeMatchroom, {
    challengeId: challenge._id,
  });
  if (result?.ok !== false || !["zone_unavailable", "venue_time_unavailable"].includes(String(result?.reason))) {
    return;
  }

  const now = Date.now();
  await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
    status: "venue_proposed",
    zoneId: undefined,
    zoneName: undefined,
    confirmedVenue: undefined,
    proposedVenueByCaptainA: undefined,
    alternativeVenueByCaptainB: undefined,
    captainVenueChoices: {},
    updatedAt: now,
  }, now);
  for (const captainUid of [challenge.captainAUid, challenge.captainBUid]) {
    if (!captainUid) continue;
    await createChallengeNotification(ctx, {
      type: "team.challenge_updated",
      toUid: captainUid,
      fromUid: captainUid,
      fromUsername: "MatchHai",
      challengeId: challenge._id,
      dedupeKey: `team.challenge_slot_unavailable:${String(challenge._id)}:${String(captainUid)}:${String(challenge.confirmedVenue.zoneId)}`,
      dedupePolicy: "versioned_new",
      title: "Choose another venue or time",
      body: result?.message || "The agreed venue can no longer host this time slot. Your payment remains held while both captains choose again.",
      updateKind: "venue_unavailable",
    });
  }
}

// Public: captain pays their team's full amount from MatchHai wallet (escrow hold).
export const payTeamChallengeSideFromWallet = mutation({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const { challenge, userId } = await requireCaptain(ctx, args.challengeId, args.actorUid);

    const side: ChallengeSide | null =
      String(challenge.captainAUid || "") === String(userId)
        ? "teamA"
        : String(challenge.captainBUid || "") === String(userId)
          ? "teamB"
          : null;
    if (!side) throw new Error("Only a team captain can pay for their team.");

    if (["rejected", "expired", "completed"].includes(String(challenge.status))) {
      throw new Error("This challenge is no longer active.");
    }

    if (side === "teamB") {
      if (!["accepted", "venue_proposed", "venue_confirmed", "admin_pending"].includes(String(challenge.status))) {
        throw new Error("Accept the challenge before paying for your team.");
      }
      const teamAState = sideState(challenge, "teamA");
      if (teamAState !== "held" && teamAState !== "captured") {
        throw new Error("Waiting for the challenging captain's payment before you can pay.");
      }
    }

    await assertChallengeLineupReady(ctx, challenge, side);

    const current = sideState(challenge, side);
    if (current === "held" || current === "captured") {
      return { ok: true, side, state: current, amount: sideAmountDue(challenge, side), alreadyApplied: true };
    }

    await assertChallengeParticipantsCanShareMatchroom(ctx, challenge);

    const amount = challengeSideAmount(challenge);
    if (amount <= 0) {
      await ctx.db.patch(challenge._id, {
        paymentMode: "free",
        ...buildSidePatch(side, { paymentState: "unpaid" }),
        updatedAt: Date.now(),
      });
      return { ok: true, side, state: "unpaid", amount: 0, free: true };
    }

    const result = await holdChallengeSide(ctx, challenge, side, userId, amount);
    if (!result.ok) throw new Error("Could not place the team payment hold.");

    const fresh = await ctx.db.get(challenge._id);
    await maybeMarkChallengeFundsReady(ctx, fresh);

    return { ok: true, side, state: "held", amount };
  },
});

// Public: per-side payment summary for the challenge UI (captain-gated).
export const getChallengePaymentSummary = query({
  args: { challengeId: v.id("teamChallenges"), actorUid: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const userId = await getAuthenticatedUserId(ctx, args.actorUid);
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge || !isCaptain(challenge, userId)) return null;

    const amount = challengeSideAmount(challenge);
    const mySide: ChallengeSide | null =
      String(challenge.captainAUid || "") === String(userId)
        ? "teamA"
        : String(challenge.captainBUid || "") === String(userId)
          ? "teamB"
          : null;

    return {
      paymentMode: challenge.paymentMode || (Number(challenge.pricePerPlayer || 0) > 0 ? "paid" : "free"),
      perPlayer: Number(challenge.pricePerPlayer || 0),
      teamSize: challengeTeamSize(challenge),
      amountDuePerCaptain: amount,
      mySide,
      teamA: {
        state: sideState(challenge, "teamA"),
        amountDue: sideAmountDue(challenge, "teamA") || amount,
        captainUid: challenge.captainAUid || null,
      },
      teamB: {
        state: sideState(challenge, "teamB"),
        amountDue: sideAmountDue(challenge, "teamB") || amount,
        captainUid: challenge.captainBUid || null,
      },
    };
  },
});

// Internal: capture or release both sides for a linked matchroom (driven by the
// matchroom lifecycle — completion captures, cancel/expire/zone-reject releases).
export const settleForMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    action: v.union(v.literal("capture"), v.literal("release")),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const challenge = await ctx.db
      .query("teamChallenges")
      .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", args.matchroomId))
      .first();
    if (!challenge) return { ok: true, found: false };

    for (const side of ["teamA", "teamB"] as const) {
      const fresh = await ctx.db.get(challenge._id);
      if (!fresh) break;
      if (args.action === "capture") {
        await captureChallengeSide(ctx, fresh, side, args.reason);
      } else {
        await releaseChallengeSide(ctx, fresh, side, args.reason);
      }
    }
    return { ok: true, found: true };
  },
});

// Internal: place a captain hold from a provider (Easypaisa) payment. Called by
// applyProviderUpdate AFTER the wallet has been topped up with the paid amount.
// DEFENSIVE BY DESIGN: never throws on a recoverable condition — if the hold
// cannot be placed (challenge gone / wrong captain / inactive), the captain
// simply keeps the credited amount as MatchHai wallet credit (the provider top-up
// already committed) and Super Admin is alerted, rather than rolling back the
// credited payment.
export const holdSideFromProvider = internalMutation({
  args: {
    challengeId: v.id("teamChallenges"),
    side: v.union(v.literal("teamA"), v.literal("teamB")),
    userId: v.id("users"),
    amount: v.number(),
    orderRefNum: v.optional(v.string()),
    receiptId: v.optional(v.id("paymentReceipts")),
  },
  returns: v.object({ held: v.boolean(), reason: v.optional(v.string()), amount: v.optional(v.number()),
    amountDue: v.optional(v.number()), alreadyApplied: v.optional(v.boolean()) }),
  handler: async (ctx, args) => {
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge) {
      return { held: false as const, reason: "challenge_not_found" };
    }
    const captainUid = sideCaptainUid(challenge, args.side);
    if (!captainUid || String(captainUid) !== String(args.userId)) {
      return { held: false as const, reason: "not_side_captain" };
    }
    const user = await ctx.db.get(args.userId);
    try {
      assertKycAccessAllowed(user, KYC_VERIFICATION_REQUIRED_MESSAGE);
    } catch {
      return { held: false as const, reason: "current_kyc_required" };
    }
    let fundingMatches = false;
    let fundingReference = args.orderRefNum || "";
    if (args.receiptId) {
      const receipt = await ctx.db.get(args.receiptId);
      if (receipt?.provider === "payfast" && receipt.applicationState === "pending" && receipt.fulfillmentState === "pending"
        && receipt.walletTransactionId && receipt.userId === args.userId && receipt.amountMinor === Math.round(args.amount * 100)) {
        const [intent, attempt, ledger] = await Promise.all([
          ctx.db.get(receipt.intentId), ctx.db.get(receipt.attemptId), ctx.db.get(receipt.walletTransactionId),
        ]);
        fundingMatches = Boolean(intent && attempt && ledger && attempt.paymentIntentId === intent._id
          && attempt.userId === args.userId && attempt.status === "paid" && attempt.receiptId === receipt._id
          && intent.userId === args.userId && intent.purpose.kind === "team_challenge_hold"
          && intent.purpose.challengeId === args.challengeId && intent.purpose.side === args.side
          && intent.quote.source === "team_challenge" && intent.quote.challengeId === args.challengeId
          && intent.quote.side === args.side && intent.quote.amountMinor === receipt.amountMinor
          && intent.quote.currency === "PKR" && ledger.userId === args.userId && ledger.type === "deposit"
          && ledger.status === "completed" && Math.round(ledger.amount * 100) === receipt.amountMinor);
        fundingReference = receipt.reference;
      }
    } else if (args.orderRefNum) {
      const payment = await readLegacyFundedPayment(ctx, args.orderRefNum, args.userId, "wallet_topup");
      const purpose = payment?.providerPayload?.checkoutContext?.teamChallengeHold;
      fundingMatches = Boolean(payment && payment.amount === args.amount && purpose
        && purpose.challengeId === String(args.challengeId) && purpose.side === args.side
        && (purpose.captainUid == null || purpose.captainUid === args.userId)
        && (purpose.amount == null || purpose.amount === payment.amount));
    }
    if (!fundingMatches || Boolean(args.receiptId) === Boolean(args.orderRefNum)) {
      return { held: false as const, reason: "funding_purpose_unverified" };
    }
    if (["rejected", "expired", "completed"].includes(String(challenge.status))) {
      await notifySuperAdminsChallengePayment(ctx, {
        challenge,
        title: "Team Challenge payment kept as wallet credit",
        body: `A provider payment (${args.side}) could not be held because the challenge is ${challenge.status}; the amount stays in their MatchHai wallet.`,
        dedupeKey: `team.challenge_provider_credit_only:${String(challenge._id)}:${args.side}`,
      });
      return { held: false as const, reason: "challenge_inactive" };
    }
    if (args.side === "teamB") {
      const aState = sideState(challenge, "teamA");
      if (aState !== "held" && aState !== "captured") {
        return { held: false as const, reason: "teamA_not_held" };
      }
    }
    const current = sideState(challenge, args.side);
    if (current === "held" || current === "captured") {
      const holdReference = sideHoldRef(challenge._id, args.side);
      const holds = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", holdReference)).take(2);
      const hold = holds[0];
      const payer = sidePayerUid(challenge, args.side);
      const storedAmount = sideAmountDue(challenge, args.side);
      if (holds.length !== 1 || hold.userId !== args.userId || hold.type !== "hold" || hold.status !== "completed"
        || !Number.isFinite(hold.amount) || hold.amount <= 0 || (storedAmount > 0 && storedAmount !== hold.amount)
        || (payer && payer !== args.userId) || (hold.metadata?.currency != null && hold.metadata.currency !== "PKR")
        || hold.metadata?.flow !== "team_challenge" || hold.metadata?.challengeId !== String(challenge._id) || hold.metadata?.side !== args.side) {
        return { held: false as const, reason: "hold_history_requires_review" };
      }
      if (current === "held") {
        const resolutions = await ctx.db.query("walletTransactions")
          .withIndex("by_metadata_originalHoldReference", (q) => q.eq("metadata.originalHoldReference", holdReference)).take(1);
        if (resolutions.length) return { held: false as const, reason: "hold_history_requires_review" };
      } else {
        const captures = await ctx.db.query("walletTransactions")
          .withIndex("by_reference", (q) => q.eq("reference", sideCaptureRef(challenge._id, args.side))).take(2);
        const capture = captures[0];
        if (captures.length !== 1 || capture.userId !== args.userId || capture.type !== "hold_capture" || capture.status !== "completed"
          || capture.amount !== hold.amount || capture.metadata?.originalHoldReference !== holdReference
          || (capture.metadata?.currency != null && capture.metadata.currency !== "PKR")) {
          return { held: false as const, reason: "hold_history_requires_review" };
        }
        const resolutions = await ctx.db.query("walletTransactions")
          .withIndex("by_metadata_originalHoldReference", (q) => q.eq("metadata.originalHoldReference", holdReference)).take(2);
        if (resolutions.length !== 1 || resolutions[0]._id !== capture._id) {
          return { held: false as const, reason: "hold_history_requires_review" };
        }
      }
      return { held: true as const, alreadyApplied: true, amount: hold.amount };
    }

    try {
      await assertChallengeLineupReady(ctx, challenge, args.side);
    } catch {
      return { held: false as const, reason: "lineup_invalid" };
    }

    try {
      await assertChallengeParticipantsCanShareMatchroom(ctx, challenge);
    } catch (error: any) {
      return {
        held: false as const,
        reason: error?.data?.code === BLOCKED_MATCHROOM_PARTICIPANT_CODE
          ? "participants_blocked"
          : "participant_check_failed",
      };
    }

    const amount = challengeSideAmount(challenge);
    const paidAmount = args.amount;
    if (amount <= 0 || paidAmount !== amount) {
      await notifySuperAdminsChallengePayment(ctx, {
        challenge,
        title: "Team Challenge payment amount mismatch",
        body: `A provider payment for ${args.side} did not match the server-owned challenge amount. Funds remain as wallet credit for review.`,
        dedupeKey: `team.challenge_provider_amount_mismatch:${String(challenge._id)}:${args.side}:${fundingReference}`,
      });
      return { held: false as const, reason: "amount_mismatch", amountDue: amount };
    }
    const result = await holdChallengeSide(ctx, challenge, args.side, args.userId, amount, {
      providerOrderRef: fundingReference,
    });
    if (!result.ok) {
      return { held: false as const, reason: "hold_failed" };
    }
    const fresh = await ctx.db.get(args.challengeId);
    await maybeMarkChallengeFundsReady(ctx, fresh);
    return { held: true as const, amount };
  },
});

export const processScheduledExpiry = internalMutation({
  args: { challengeId: v.id("teamChallenges"), expectedDueAt: v.number() },
  handler: async (ctx, args) => {
    const challenge = await ctx.db.get(args.challengeId);
    if (!challenge) return { changed: false, missing: true };
    if (Number(challenge.lifecycleScheduledAt || 0) !== args.expectedDueAt) {
      return { changed: false, stale: true };
    }
    await ctx.db.patch(challenge._id, { lifecycleScheduledAt: undefined, lifecycleScheduledFnId: undefined });
    if (challenge.matchroomId || ["admin_pending", "completed", "rejected", "expired"].includes(challenge.status)) {
      if (challenge.lifecycleDueAt !== undefined) {
        await ctx.db.patch(challenge._id, { lifecycleDueAt: undefined });
      }
      return { changed: false, terminal: true };
    }
    const now = Date.now();
    const scheduledAt = Number(challenge.scheduledAt || 0);
    const createdAt = Number(challenge.createdAt || 0);
    const pastSchedule = scheduledAt > 0 && scheduledAt <= now;
    const acceptTimedOut = challenge.status === "pending" && createdAt > 0 && createdAt + CHALLENGE_ACCEPT_TTL_MS <= now;
    const abandoned = scheduledAt <= 0 && createdAt > 0 && createdAt + CHALLENGE_ABANDON_TTL_MS <= now;
    if (!pastSchedule && !acceptTimedOut && !abandoned) {
      const lifecycleDueAt = getTeamChallengeLifecycleDueAt(challenge, now);
      await ctx.db.patch(challenge._id, { lifecycleDueAt });
      const fresh = await ctx.db.get(challenge._id);
      if (fresh) await scheduleNextTeamChallengeLifecycle(ctx, fresh);
      return { changed: false, early: true };
    }

    const reason = pastSchedule ? "challenge_expired" : "challenge_abandoned";
    await releaseChallengeHolds(ctx, challenge._id, reason);
    const fresh = await ctx.db.get(challenge._id);
    if (!fresh) return { changed: false, missing: true };
    await patchTeamChallengeWithLifecycleDueAt(ctx, fresh, { status: "expired", updatedAt: now }, now);
    for (const captainUid of [fresh.captainAUid, fresh.captainBUid]) {
      if (!captainUid) continue;
      await createChallengeNotification(ctx, {
        type: "team.challenge_updated",
        toUid: captainUid,
        fromUid: captainUid,
        fromUsername: "MatchHai",
        challengeId: fresh._id,
        dedupeKey: `team.challenge_expired:${String(fresh._id)}:${String(captainUid)}`,
        dedupePolicy: "versioned_new",
        title: "Team Challenge expired",
        body: "This team challenge expired before it was confirmed. Any held payment was added back to your MatchHai wallet.",
        updateKind: "expired",
      });
    }
    return { changed: true, status: "expired" as const };
  },
});

// Cron: expire stale Team Challenges that never reached a linked matchroom and
// RELEASE any held captain funds back to their wallets. Without this, a
// paid-but-unaccepted challenge (Team A held, Team B never accepts) would strand
// the captain's escrow forever. Challenges that already have a linked matchroom
// are owned by the matchroom lifecycle sweep (which releases via
// settleForMatchroom), so they are skipped here.
export const expireStaleChallenges = internalMutation({
  args: { batchSize: v.optional(v.number()) },
  handler: async (ctx, args) => {
    if (!isMaintenanceJobEnabled("MATCHHAI_ENABLE_TEAM_CHALLENGE_EXPIRY_CRON")) {
      return {
        disabled: true,
        ok: true,
        expiredCount: 0,
        releasedSides: 0,
        useIndexedSweep: false,
      };
    }

    const now = Date.now();
    const batchSize = Math.min(100, Math.max(1, Number(args.batchSize || 25)));
    const nonTerminalStatuses = ["pending", "accepted", "venue_proposed", "venue_confirmed"] as const;
    const useIndexedSweep = true;

    let expiredCount = 0;
    let releasedSides = 0;
    let remaining = batchSize;

    for (const status of nonTerminalStatuses) {
      if (remaining <= 0) break;
      const rows = useIndexedSweep
        ? await ctx.db
            .query("teamChallenges")
            .withIndex("by_status_and_lifecycleDueAt", (q) =>
              q
                .eq("status", status)
                .gte("lifecycleDueAt", 0)
                .lte("lifecycleDueAt", now),
            )
            .take(remaining)
        : await ctx.db
            .query("teamChallenges")
            .withIndex("by_status", (q) => q.eq("status", status))
            .take(remaining);

      for (const challenge of rows) {
        if (remaining <= 0) break;
        remaining -= 1;
        // A linked matchroom exists → the matchroom lifecycle owns expiry/release.
        if (challenge.matchroomId) {
          if (challenge.lifecycleDueAt !== undefined) {
            await ctx.db.patch(challenge._id, { lifecycleDueAt: undefined });
          }
          continue;
        }

        const scheduledAt = Number(challenge.scheduledAt || 0);
        const createdAt = Number(challenge.createdAt || 0);
        const pastSchedule = scheduledAt > 0 && scheduledAt < now;
        const acceptTimedOut =
          status === "pending" && createdAt > 0 && createdAt + CHALLENGE_ACCEPT_TTL_MS < now;
        const abandoned = scheduledAt <= 0 && createdAt > 0 && createdAt + CHALLENGE_ABANDON_TTL_MS < now;

        if (!pastSchedule && !acceptTimedOut && !abandoned) {
          const lifecycleDueAt = getTeamChallengeLifecycleDueAt(challenge, now);
          if (challenge.lifecycleDueAt !== lifecycleDueAt) {
            await ctx.db.patch(challenge._id, { lifecycleDueAt });
          }
          continue;
        }

        const reason = pastSchedule ? "challenge_expired" : "challenge_abandoned";
        // Return any held captain funds to wallets BEFORE marking expired
        // (idempotent — releaseHeldFunds dedupes by reference).
        const aWasHeld = sideState(challenge, "teamA") === "held";
        const bWasHeld = sideState(challenge, "teamB") === "held";
        await releaseChallengeHolds(ctx, challenge._id, reason);
        if (aWasHeld) releasedSides += 1;
        if (bWasHeld) releasedSides += 1;

        await patchTeamChallengeWithLifecycleDueAt(ctx, challenge, {
          status: "expired",
          updatedAt: now,
        }, now);

        for (const captainUid of [challenge.captainAUid, challenge.captainBUid]) {
          if (!captainUid) continue;
          await createChallengeNotification(ctx, {
            type: "team.challenge_updated",
            toUid: captainUid,
            fromUid: captainUid,
            fromUsername: "MatchHai",
            challengeId: challenge._id,
            dedupeKey: `team.challenge_expired:${String(challenge._id)}:${String(captainUid)}`,
            dedupePolicy: "versioned_new",
            title: "Team Challenge expired",
            body: "This team challenge expired before it was confirmed. Any held payment was added back to your MatchHai wallet.",
            updateKind: "expired",
          });
        }

        expiredCount += 1;
      }
    }

    return { ok: true, expiredCount, releasedSides, useIndexedSweep };
  },
});
