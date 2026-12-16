import { query, mutation, internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { assertNewGameEntityCreationAllowed } from "./gameAvailabilityPolicy";
import { Doc, Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { api, internal } from "./_generated/api";
import { KYC_VERIFICATION_REQUIRED_MESSAGE, assertKycAccessAllowed } from "./kycGate";
import { requireCurrentUser, requireSuperAdmin, getCurrentUser, isSuperAdminProfile } from "./authz";
import { isUserHiddenFromPublic } from "./userVisibility";
import { isAccountSuspensionActive } from "./accountStatusPolicy";
import { syncMatchroomMembers } from "./matchroomMembers";
import { deductWalletFunds, holdPayFastBookingReceiptFundsInTransaction } from "./wallet";
import { recordMatchhaiRevenueEvent } from "./revenueAccounting";
import { getTeamACaptainUid } from "./matchroomCaptain";
import { readLegacyFundedPayment } from "./legacyPaymentFunding";
import { computeAuthoritativeMatchroomPricing } from "./matchroomPricing";
import { getSkillScoreForGame, isAutoJoinEligible, isGameEnabledForUser } from "./matchmakingEligibility";
import {
  dispatchBroadcastZoneRequestsForMatchroom,
  finalizeBroadcastFailure,
} from "./matchroomBroadcast";
import {
  INVITE_TTL_MS,
  JOIN_REQUEST_TTL_MS,
  PAYMENT_INTENT_TTL_MS,
  URGENT_REPLACEMENT_WINDOW_MS,
  capExpiryAtLockTime,
  getMatchroomLockAt,
  validateMatchroomScheduleWindow,
} from "./timing";
import {
  type MatchCategory,
  type MatchOutcome,
  average,
  applyEloDelta,
  computePlayerEloDelta,
  computeTeamEloDelta,
  deriveEloFromRating,
  deriveRatingFromElo,
  DEFAULT_ELO,
} from "./ratingEngine";
import { listSuperAdminNotificationRecipients } from "./superAdminAccess";
import {
  assertNoParticipantTimeConflict,
  assertZoneResourceCapacityAvailable,
  getZoneRateOptionsAvailability,
  reconcileResourceLegacyAssignment,
} from "./bookingConflicts";
import {
  assertBranchOperatingHoursAvailable,
  getBranchOperatingHoursAvailability,
} from "./branchOperatingHours";
import {
  getFutureLifecycleDueAt,
  getLifecycleScheduleAt,
  getLifecycleDueAt,
  isAwaitingVenueApproval,
  withLifecycleDueAt,
} from "./matchroomLifecycle";
import {
  withBookingRequestLifecycleDueAt,
  withTeamChallengeLifecycleDueAt,
} from "./maintenanceDue";
import { isMaintenanceJobEnabled } from "./runtimeEnv";
import { getKarachiDayStartMillis, parseKarachiDateTimeMillis } from "./karachiDateTime";
import {
  assertUsersCanShareMatchroom,
  BLOCKED_MATCHROOM_PARTICIPANT_CODE,
  BLOCKED_MATCHROOM_PARTICIPANT_MESSAGE,
  isEitherUserBlocked,
} from "./userBlockPolicy";

function getAuthoritativeMatchDurationMinutes(input: {
  game: string;
  seriesType?: string | null;
  overs?: string | number | null;
  durationHours?: number | null;
}) {
  const game = String(input.game || "").trim().toLowerCase();
  const series = String(input.seriesType || "BO1").trim().toUpperCase();
  if (["cs2", "cs16", "valorant"].includes(game)) return series === "BO10" ? 600 : series === "BO5" ? 300 : series === "BO3" ? 180 : 60;
  if (["fc25", "fc26"].includes(game)) return series === "BO10" ? 180 : series === "BO5" ? 120 : series === "BO3" ? 60 : 30;
  if (game === "tekken8") return series === "BO40" ? 180 : series === "BO20" ? 120 : 60;
  if (game === "indoor_cricket") return String(input.overs || "") === "6" ? 150 : 120;
  if (["padel", "pickleball"].includes(game)) return series === "BO10" ? 180 : series === "BO5" ? 120 : 60;
  if (game === "futsal") {
    const requestedHours = Number(input.durationHours || 1);
    return Math.round(Math.min(6, Math.max(0.5, Number.isFinite(requestedHours) ? requestedHours : 1)) * 60);
  }
  return 60;
}

// Constants
const ONE_DAY_MS = JOIN_REQUEST_TTL_MS;
const SKILL_JOIN_DELTA = 10;
const MATCH_JOIN_REQUEST_TYPES = new Set(["match_join_request", "match.join_request"]);
export const MATCHROOM_LOCKED_MESSAGE =
  "This matchroom is locked because it starts within 24 hours or has been confirmed by the zone. Contact support if you need help.";
const MATCHROOM_VENUE_TIME_CONFLICT_MESSAGE =
  "This venue does not have enough available resources for that time slot. Please choose a different time or venue.";
const INSUFFICIENT_WALLET_BALANCE_MESSAGE =
  "Insufficient wallet balance. Please add funds from Wallet.";
const MATCHROOM_CREATE_INSUFFICIENT_WALLET_CODE =
  "INSUFFICIENT_WALLET_BALANCE";
const NEW_MATCHROOM_AREA_NOTIFICATION_TYPE = "match.created_nearby";
const NEW_MATCHROOM_AREA_NOTIFICATION_BATCH_SIZE = 75;

function matchroomCreateFailure(message: string, code: string) {
  return {
    ok: false,
    message,
    code,
  } as const;
}

function matchroomJoinFailure(message: string, code: string) {
  return {
    ok: false,
    message,
    code,
  } as const;
}

function walkInJoinFailureFromError(error: any) {
  if (error?.data?.code === BLOCKED_MATCHROOM_PARTICIPANT_CODE) {
    return matchroomJoinFailure(BLOCKED_MATCHROOM_PARTICIPANT_MESSAGE, BLOCKED_MATCHROOM_PARTICIPANT_CODE);
  }
  const message = String(error?.message || error || "").trim();
  if (/already in/i.test(message)) {
    return matchroomJoinFailure("You are already in this matchroom.", "ALREADY_JOINED");
  }
  if (/slot/i.test(message) && /(available|found|selected)/i.test(message)) {
    return matchroomJoinFailure("This seat is no longer available. Please choose another slot.", "SLOT_UNAVAILABLE");
  }
  if (/team a has no open slots/i.test(message)) {
    return matchroomJoinFailure("Team A has no open seats.", "TEAM_FULL");
  }
  if (/team b has no open slots/i.test(message)) {
    return matchroomJoinFailure("Team B has no open seats.", "TEAM_FULL");
  }
  if (/no available slot/i.test(message)) {
    return matchroomJoinFailure("No seats are available in this walk-in matchroom.", "MATCHROOM_FULL");
  }
  if (/already started|locked/i.test(message)) {
    return matchroomJoinFailure("This walk-in matchroom is no longer accepting joins.", "MATCHROOM_LOCKED");
  }
  return matchroomJoinFailure(
    message || "Unable to join this walk-in matchroom. Please try again.",
    "WALKIN_JOIN_FAILED",
  );
}

function isMatchroomCreateFailureResult(value: any) {
  return Boolean(value && typeof value === "object" && value.ok === false);
}

function getHostWalletCreateFailure(args: any, hostUser: any) {
  const paymentAmount = Math.max(0, Math.ceil(Number(args.paymentAmount || 0)));
  if (String(args.paymentStatus || "") !== "paid" || paymentAmount <= 0) {
    return null;
  }

  const walletBalance = Number(hostUser?.walletBalance || 0);
  if (Number.isFinite(walletBalance) && walletBalance >= paymentAmount) {
    return null;
  }

  return matchroomCreateFailure(
    INSUFFICIENT_WALLET_BALANCE_MESSAGE,
    MATCHROOM_CREATE_INSUFFICIENT_WALLET_CODE,
  );
}

function getMatchroomPlayerUids(room: any): string[] {
  const fromPlayerUids = Array.isArray(room.playerUids) ? room.playerUids.map(String) : [];
  const fromPlayers = Array.isArray(room.players) ? room.players.map((player: any) => String(player?.uid || "")).filter(Boolean) : [];
  return Array.from(new Set([...fromPlayerUids, ...fromPlayers]));
}

function isCurrentRoomMember(room: any, uid: string): boolean {
  const actorId = String(uid || "");
  return Boolean(actorId && getMatchroomPlayerUids(room).some((candidate) => candidate === actorId));
}

function getMatchroomNotificationRecipientUids(room: any): string[] {
  const slotUids = getAllMatchroomSlots(room).map(getSlotUserUid).filter(Boolean);
  return Array.from(
    new Set(
      [
        ...getMatchroomPlayerUids(room),
        room?.hostUid,
        room?.captainUidA,
        room?.captainUidB,
        ...slotUids,
      ]
        .map((uid) => String(uid || "").trim())
        .filter(Boolean),
    ),
  );
}

function getSlotUserUid(slot: any): string {
  return String(slot?.uid || slot?.user?.uid || "").trim();
}

function getAllMatchroomSlots(room: any): any[] {
  return [...(room?.slotsA || []), ...(room?.slotsB || [])];
}

function isWalkInMatchroom(room: any): boolean {
  return String(room?.bookingSource || "").toLowerCase() === "walkin";
}

function getRequiredPlayerCount(room: any): number {
  const maxPlayers = Number(room?.maxPlayers || 0);
  if (Number.isFinite(maxPlayers) && maxPlayers > 0) return maxPlayers;
  const slotCount = getAllMatchroomSlots(room).length;
  return Math.max(1, slotCount || Number(room?.currentPlayers || 0) || 1);
}

function getConfirmedPlayerCount(room: any): number {
  const slots = getAllMatchroomSlots(room);
  const confirmedSlotUids = slots
    .filter((slot: any) => slot?.status === "confirmed" && getSlotUserUid(slot))
    .map(getSlotUserUid);
  if (slots.length > 0) {
    return new Set(confirmedSlotUids).size;
  }
  return getMatchroomPlayerUids(room).length;
}

function isRosterFull(room: any): boolean {
  const required = getRequiredPlayerCount(room);
  const slotsA = room?.slotsA || [];
  const slotsB = room?.slotsB || [];
  if (slotsA.length > 0 || slotsB.length > 0) {
    const teamAFilled = slotsA.length === 0 || slotsA.every((slot: any) => slot?.status === "confirmed" && getSlotUserUid(slot));
    const teamBFilled = slotsB.length === 0 || slotsB.every((slot: any) => slot?.status === "confirmed" && getSlotUserUid(slot));
    return teamAFilled && teamBFilled && getConfirmedPlayerCount(room) >= required;
  }
  return getConfirmedPlayerCount(room) >= required;
}

function getScheduleRoomStartMs(room: any): number | null {
  const candidates = [room?.startTime, room?.scheduledStartAt]
    .map((value) => Number(value || 0))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (candidates[0]) return candidates[0];
  const date = String(room?.scheduledDate || "").trim();
  const time = String(room?.scheduledTime || "").trim();
  if (!date || !time) return null;
  return parseKarachiDateTimeMillis(date, time);
}

function shouldExpireForNotFull(room: any, now = Date.now()): boolean {
  if (!room) return false;
  if (!["open", "locked"].includes(String(room.status || ""))) return false;
  if (isRosterFull(room)) return false;
  if (isWalkInMatchroom(room)) {
    const startMs = getScheduleRoomStartMs(room);
    return typeof startMs === "number" && startMs <= now;
  }
  // Joins close at lockAt (24h before start). An open/locked room that is not
  // full once its join-lock has passed can never fill, so it is dead and must
  // expire (releasing any held funds via the standard lifecycle path) rather
  // than linger as "locked" until the scheduled kickoff. This is what keeps a
  // 1/10 room from showing "locked" for 24h before disappearing.
  const lockAt = getRoomLockAtMs(room);
  if (typeof lockAt === "number" && lockAt > 0 && lockAt <= now) return true;
  // Fallback for legacy rooms missing a lock/start time: expire once the
  // scheduled start has passed without a full roster.
  const scheduledStartAt = Number(room.scheduledStartAt || room.startTime || 0);
  if (!Number.isFinite(scheduledStartAt) || scheduledStartAt <= 0) return false;
  return scheduledStartAt <= now;
}

function shouldExpireInProgressRoom(room: any, now = Date.now()): boolean {
  if (!room || String(room.status || "") !== "in-progress") return false;
  if (room.startedWithFullRoster === true) return false;
  const scheduledStartAt = Number(room.scheduledStartAt || room.startTime || 0);
  if (!Number.isFinite(scheduledStartAt) || scheduledStartAt <= 0) return false;
  return scheduledStartAt <= now && !isRosterFull(room);
}

function canStartMatchroom(room: any, now = Date.now()) {
  if (!room || !["open", "locked"].includes(String(room.status || ""))) {
    return { ok: false, reason: "invalid_status" };
  }
  const scheduledStartAt = Number(room.scheduledStartAt || 0);
  if (!Number.isFinite(scheduledStartAt) || scheduledStartAt <= 0) {
    return { ok: false, reason: "missing_start_time" };
  }
  if (isAwaitingVenueApproval(room)) {
    return { ok: false, reason: "venue_not_confirmed" };
  }
  if (scheduledStartAt > now) {
    return { ok: false, reason: "start_time_not_due" };
  }
  if (!isRosterFull(room)) {
    return { ok: false, reason: "roster_not_full" };
  }
  return { ok: true, reason: "valid" };
}

function canCompleteMatchroom(room: any, now = Date.now()) {
  if (!room || String(room.status || "") !== "in-progress") {
    return { ok: false, reason: "invalid_status" };
  }
  if (room.startedWithFullRoster !== true && !isRosterFull(room)) {
    return { ok: false, reason: "not_started_with_full_roster" };
  }
  const startMs = getScheduleRoomStartMs(room);
  if (!startMs) {
    return { ok: false, reason: "missing_start_time" };
  }
  const durationMinutes = Math.max(1, Number(room.durationMinutes || 60));
  if (startMs + durationMinutes * 60 * 1000 > now) {
    return { ok: false, reason: "duration_not_elapsed" };
  }
  return { ok: true, reason: "valid" };
}

function canEnterResultVerification(room: any) {
  if (!room || String(room.status || "") !== "completed") {
    return { ok: false, reason: "invalid_status" };
  }
  if (room.startedWithFullRoster !== true && !isRosterFull(room)) {
    return { ok: false, reason: "invalid_or_incomplete_roster" };
  }
  const captains = resolveResultCaptains(room, room.resultVerification || {});
  if (!captains.team1Captain || !captains.team2Captain) {
    return { ok: false, reason: "missing_result_captains" };
  }
  return { ok: true, reason: "valid" };
}

async function completeMatchroomForResultVerification(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  room: any,
  now = Date.now(),
) {
  const validation = canCompleteMatchroom(room, now);
  if (!validation.ok) {
    return { ok: false, changed: false, reason: validation.reason };
  }

  const captains = resolveResultCaptains(room, room.resultVerification || {});
  if (!captains.team1Captain || !captains.team2Captain) {
    return { ok: false, changed: false, reason: "missing_result_captains" };
  }

  const existingVerification = room.resultVerification || null;
  const resultVerification = existingVerification
    ? {
        ...existingVerification,
        team1Captain: existingVerification.team1Captain || captains.team1Captain,
        team2Captain: existingVerification.team2Captain || captains.team2Captain,
        captainReports: existingVerification.captainReports || {},
      }
    : {
        status: "pending" as const,
        team1Captain: captains.team1Captain,
        team2Captain: captains.team2Captain,
        captainReports: {},
      };

  await ctx.db.patch(matchroomId, {
    status: "completed",
    completedAt: now,
    resultVerification,
    lifecycleDueAt: now,
    updatedAt: now,
  });

  await releaseAllocatedResourcesForMatchroom(ctx, matchroomId, room);
  await captureHeldBookingIntentsForMatchroom(ctx, matchroomId);
  await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
    matchroomId,
    action: "capture",
    reason: "matchroom_completed",
  });
  const challenge = await ctx.db
    .query("teamChallenges")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .first();
  if (challenge?.teamAPaymentState === "held" || challenge?.teamBPaymentState === "held") {
    throw new Error("Team Challenge funds remain uncaptured; result completion requires financial review.");
  }

  return { ok: true, changed: true, status: "completed" as const };
}

function getActorUidCandidates(actor: any) {
  return Array.from(
    new Set(
      [
        actor?.user?._id,
        actor?.user?.authId,
        actor?.identity?.tokenIdentifier,
        actor?.identity?.subject,
      ]
        .filter(Boolean)
        .map(String),
    ),
  );
}

async function getRecentRoomsForUidCandidates(
  ctx: any,
  uidCandidates: string[],
  statuses: Set<string>,
  perUidLimit = 40,
) {
  const rooms: any[] = [];
  const seen = new Set<string>();

  const addRoom = async (roomId: Id<"matchrooms">) => {
    const key = String(roomId);
    if (seen.has(key)) return;
    const room = await ctx.db.get(roomId);
    if (!room || !statuses.has(String(room.status || ""))) return;
    seen.add(key);
    rooms.push(room);
  };

  for (const uid of uidCandidates) {
    const memberRows = await ctx.db
      .query("matchroomMembers")
      .withIndex("by_uid", (q: any) => q.eq("uid", uid))
      .order("desc")
      .take(perUidLimit);
    for (const row of memberRows) {
      await addRoom(row.matchroomId);
    }

    const hostedRooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_hostUid", (q: any) => q.eq("hostUid", uid))
      .order("desc")
      .take(perUidLimit);
    for (const room of hostedRooms) {
      if (!statuses.has(String(room.status || ""))) continue;
      const key = String(room._id);
      if (seen.has(key)) continue;
      seen.add(key);
      rooms.push(room);
    }
  }

  return rooms.sort((a, b) => {
    const left = Number(a.scheduledStartAt || a.startTime || a.updatedAt || a.createdAt || 0);
    const right = Number(b.scheduledStartAt || b.startTime || b.updatedAt || b.createdAt || 0);
    return left - right;
  });
}

function resolveResultCaptains(room: any, rv: any = {}) {
  const isResolvedHistory = rv.status === "resolved";
  const assignedTeam1 = getTeamACaptainUid(room);
  const team1Captain = isResolvedHistory
    ? String(rv.team1Captain || assignedTeam1)
    : isCurrentRoomMember(room, assignedTeam1) ? assignedTeam1 : "";
  // An old resolved record may retain its historical captain snapshot for
  // display. An unassigned side never receives captain authority from roster
  // order or a pending result snapshot.
  const assignedTeam2 = String(room.captainUidB || "");
  const team2Captain = isResolvedHistory
    ? String(rv.team2Captain || assignedTeam2)
    : isCurrentRoomMember(room, assignedTeam2) ? assignedTeam2 : "";
  return { team1Captain, team2Captain };
}

async function notifyResultFinalized(ctx: any, room: any, winner: "team1" | "team2", source: string) {
  const matchroomId = room._id;
  const now = Date.now();
  const title = "Match result finalized";
  const body = `${room.title || "Matchroom"} result finalized: ${winner === "team1" ? "Team 1" : "Team 2"} won.`;

  const recipients = new Map<string, { id: Id<"users">; role?: "zone_admin" | "super_admin" }>();
  if (room.zoneOwnerUid) {
    const zoneOwner = await resolveUserByAnyId(ctx, String(room.zoneOwnerUid));
    if (zoneOwner?._id) {
      recipients.set(String(zoneOwner._id), { id: zoneOwner._id, role: "zone_admin" });
    }
  }

  const superAdmins = await listSuperAdminNotificationRecipients(ctx);
  for (const superAdmin of superAdmins) {
    recipients.set(String(superAdmin._id), { id: superAdmin._id, role: "super_admin" });
  }

  // Also notify the match participants (players/captains) of the final result.
  for (const participantUid of getMatchroomPlayerUids(room).slice(0, 20)) {
    const participant = await resolveUserByAnyId(ctx, participantUid);
    if (participant?._id && !recipients.has(String(participant._id))) {
      recipients.set(String(participant._id), { id: participant._id });
    }
  }

  for (const [uid, meta] of recipients.entries()) {
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.result_finalized",
      toUid: meta.id,
      recipientRole: meta.role,
      status: "pending",
      dedupeKey: `match.result_finalized:${String(matchroomId)}:${uid}`,
      dedupePolicy: "upsert_active",
      matchroomId,
      route: meta.role === "super_admin" ? "/super-admin" : `/matchrooms/${String(matchroomId)}`,
      title,
      body,
      data: {
        matchroomId,
        winner,
        source,
        finalizedAt: now,
        href: meta.role === "super_admin" ? "/super-admin" : `/matchrooms/${String(matchroomId)}`,
      },
    });
  }
}

// Returns true if ANY notification (active, read or archived) already exists for
// this dedupe key. Used to make cron-driven notifications fire exactly once even
// after the recipient reads/archives them.
async function notificationExistsByDedupeKey(ctx: any, dedupeKey: string) {
  const existing = await ctx.db
    .query("notifications")
    .withIndex("by_dedupeKey", (q: any) => q.eq("dedupeKey", dedupeKey))
    .first();
  return Boolean(existing);
}

// Ordered smallest-first so the current bucket is the first window whose
// threshold the remaining time has crossed (prevents firing all three at once).
const MATCH_REMINDER_WINDOWS = [
  { key: "30m", ms: 30 * 60 * 1000, title: "Match in 30 minutes", body: "Your match starts in 30 minutes. Make sure your team is ready." },
  { key: "2h", ms: 2 * 60 * 60 * 1000, title: "Match in 2 hours", body: "Your match starts soon. Open MatchHai to review the details." },
  { key: "24h", ms: 24 * 60 * 60 * 1000, title: "Match tomorrow", body: "Your match is scheduled in about 24 hours." },
];

// Server-backed pre-match reminders. Idempotent (per uid, per window) via a
// fixed dedupe key checked before creation. Only fires for valid, future rooms.
async function maybeSendMatchroomReminders(ctx: any, room: any, now: number) {
  if (!room) return;
  const status = String(room.status || "");
  if (status === "cancelled" || status === "expired" || status === "completed" || status === "in-progress") return;
  const startAt = getScheduleRoomStartMs(room);
  if (!startAt || !Number.isFinite(startAt) || startAt <= now) return;
  const remaining = startAt - now;
  const windowToFire = MATCH_REMINDER_WINDOWS.find((w) => remaining <= w.ms);
  if (!windowToFire) return; // more than 24h away — nothing to send yet

  for (const participantUid of getMatchroomPlayerUids(room).slice(0, 20)) {
    const participant = await resolveUserByAnyId(ctx, participantUid);
    if (!participant?._id) continue;
    const dedupeKey = `match.reminder_${windowToFire.key}:${String(room._id)}:${String(participant._id)}`;
    if (await notificationExistsByDedupeKey(ctx, dedupeKey)) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: `match.reminder_${windowToFire.key}`,
      toUid: participant._id,
      recipientRole: "player",
      status: "pending",
      dedupeKey,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId: room._id,
      route: `/matchrooms/${String(room._id)}`,
      title: windowToFire.title,
      body: windowToFire.body,
      data: {
        matchroomId: room._id,
        reminderWindow: windowToFire.key,
        scheduledStartAt: startAt,
        href: `/matchrooms/${String(room._id)}`,
      },
    });
  }
}

// Tells captains they need to submit/confirm the result once a match completes.
// Fired idempotently from the lifecycle sweep while verification is still open.
async function maybeSendResultVerificationRequired(ctx: any, room: any) {
  const { team1Captain, team2Captain } = resolveResultCaptains(room, room?.resultVerification || {});
  const captainUids = Array.from(new Set([team1Captain, team2Captain].filter(Boolean)));
  for (const captainUid of captainUids) {
    const captain = await resolveUserByAnyId(ctx, captainUid);
    if (!captain?._id) continue;
    const dedupeKey = `match.result_verification_required:${String(room._id)}:${String(captain._id)}`;
    if (await notificationExistsByDedupeKey(ctx, dedupeKey)) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.result_verification_required",
      toUid: captain._id,
      recipientRole: "player",
      status: "pending",
      dedupeKey,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId: room._id,
      route: `/matchrooms/${String(room._id)}`,
      title: "Confirm your match result",
      body: "Your match has finished. Submit the result to finalize it.",
      data: { matchroomId: room._id, href: `/matchrooms/${String(room._id)}` },
    });
  }
}

// Notifies all participants when captains disagree and the result goes to a vote.
async function notifyResultDisputed(ctx: any, room: any, matchroomId: Id<"matchrooms">) {
  for (const participantUid of getMatchroomPlayerUids(room).slice(0, 20)) {
    const participant = await resolveUserByAnyId(ctx, participantUid);
    if (!participant?._id) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.result_disputed",
      toUid: participant._id,
      recipientRole: "player",
      status: "pending",
      dedupeKey: `match.result_disputed:${String(matchroomId)}:${String(participant._id)}`,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId,
      route: `/matchrooms/${String(matchroomId)}`,
      title: "Result needs your vote",
      body: "Captains disagreed on the result. Cast your vote to help resolve it.",
      data: { matchroomId, href: `/matchrooms/${String(matchroomId)}` },
    });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SKILL RATING (ELO) APPLICATION — server-authoritative, idempotent.
// Triggered ONLY from finalizeMatchroomResult (i.e. a verified, finalized
// result). All math lives in convex/ratingEngine.ts. Clients never compute or
// submit deltas/averages.
// ═══════════════════════════════════════════════════════════════════════════

// 0-100 display tier mapping (kept consistent with the client UI helper so card
// display behavior is unchanged). `elo` remains the internal source of truth.
function ratingTier(rating: number): string {
  if (rating <= 30) return "Beginner";
  if (rating <= 50) return "Casual";
  if (rating <= 70) return "Intermediate";
  if (rating <= 85) return "Advanced";
  if (rating <= 95) return "Pro";
  return "Elite";
}

// Read a stored per-game skill score, tolerating the legacy fc25/tekken aliases.
function getStoredScoreForGame(scores: any, game: string): any {
  if (!scores) return undefined;
  if (scores[game] !== undefined) return scores[game];
  if (game === "fc26") return scores.fc25;
  if (game === "tekken8") return scores.tekken;
  return undefined;
}

// Current ELO for a player: stored elo if present, else seeded from the 0-100
// rating (default rating 45 when nothing exists).
function getPlayerElo(score: any): number {
  if (score && typeof score.elo === "number") {
    return applyEloDelta(score.elo, 0); // clamp into valid range
  }
  const rating = score && typeof score.rating === "number" ? score.rating : 45;
  return deriveEloFromRating(rating);
}

function collectSideSlotUids(slots: any[]): string[] {
  if (!Array.isArray(slots)) return [];
  return slots
    .map((slot) => getSlotUserUid(slot))
    .filter((uid) => Boolean(uid));
}

// Resolve a list of slot uids to canonical, de-duplicated real-user ids.
// Unresolved entries (bots / walk-in placeholders) are excluded and flagged.
async function resolveRealUserIds(ctx: any, uids: string[]) {
  const realIds: Id<"users">[] = [];
  const seen = new Set<string>();
  let hadNonUser = false;
  for (const uid of uids) {
    const user = await resolveUserByAnyId(ctx, uid);
    if (user?._id) {
      const key = String(user._id);
      if (!seen.has(key)) {
        seen.add(key);
        realIds.push(user._id);
      }
    } else {
      hadNonUser = true;
    }
  }
  return { realIds, hadNonUser };
}

function resolveMatchCategory(
  room: any,
  source: string,
  info: { hadNonUser: boolean; realACount: number; realBCount: number },
): MatchCategory {
  const teamMode = String(room?.teamMode || "");
  const bookingSource = String(room?.bookingSource || "").toLowerCase();
  const shortTeam =
    teamMode === "team" && (info.realACount < 2 || info.realBCount < 2);
  if (info.hadNonUser || shortTeam) return "bot_short";
  if (bookingSource.includes("walkin") || bookingSource.includes("walk_in") || bookingSource.includes("walk-in")) {
    return "walkin";
  }
  if (source === "admin_resolved") return "admin";
  // Coin-flip resolutions carry low confidence → reduced movement.
  if (source === "two_player_random_tiebreak" || source === "participant_random_tiebreak") {
    return "casual";
  }
  // captain_agreement / participant_majority / participant_all_votes
  return "normal";
}

async function markRatingApplied(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  source: string,
  reason: string,
) {
  await ctx.db.patch(matchroomId, {
    skillRatingAppliedAt: Date.now(),
    skillRatingAppliedBy: `${source}:${reason}`,
    skillRatingVersion: 1,
  });
}

async function applyTeamRatingsForChallenge(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  game: string,
  challenge: any,
  winner: "team1" | "team2",
  source: string,
  memberAvgA: number,
  memberAvgB: number,
) {
  const teamA = await ctx.db.get(challenge.challengerTeamId);
  const teamB = await ctx.db.get(challenge.opponentTeamId);
  if (!teamA || !teamB) return;

  // slotsA (team1) is hosted by the challenger; team2 is the opponent.
  const teamAWon = winner === "team1";
  const now = Date.now();

  const getTeamElo = (team: any, seedAvg: number): number => {
    const stored = team?.eloByGame?.[game];
    if (typeof stored === "number") return applyEloDelta(stored, 0);
    return applyEloDelta(seedAvg || DEFAULT_ELO, 0);
  };

  const eloA = getTeamElo(teamA, memberAvgA);
  const eloB = getTeamElo(teamB, memberAvgB);
  const outcomeA: MatchOutcome = teamAWon ? "win" : "loss";
  const outcomeB: MatchOutcome = teamAWon ? "loss" : "win";

  const dA = computeTeamEloDelta(eloA, eloB, outcomeA);
  const dB = computeTeamEloDelta(eloB, eloA, outcomeB);
  const newEloA = applyEloDelta(eloA, dA.delta);
  const newEloB = applyEloDelta(eloB, dB.delta);

  const patchTeam = async (team: any, won: boolean, newElo: number) => {
    const stats = team.stats || { wins: 0, losses: 0, matchesPlayed: 0 };
    await ctx.db.patch(team._id, {
      stats: {
        wins: stats.wins + (won ? 1 : 0),
        losses: stats.losses + (won ? 0 : 1),
        matchesPlayed: stats.matchesPlayed + 1,
      },
      eloByGame: { ...(team.eloByGame || {}), [game]: newElo },
      updatedAt: now,
    });
  };

  await patchTeam(teamA, teamAWon, newEloA);
  await patchTeam(teamB, !teamAWon, newEloB);

  await ctx.db.insert("ratingHistory", {
    matchroomId,
    game,
    subjectType: "team" as const,
    teamId: teamA._id,
    teamSide: "team1" as const,
    oldElo: eloA,
    newElo: newEloA,
    delta: dA.delta,
    teamAverageElo: eloA,
    opponentAverageElo: eloB,
    expectedScore: dA.expected,
    actualScore: dA.actual,
    kFactor: dA.kFactor,
    resultSource: source,
    appliedAt: now,
  });
  await ctx.db.insert("ratingHistory", {
    matchroomId,
    game,
    subjectType: "team" as const,
    teamId: teamB._id,
    teamSide: "team2" as const,
    oldElo: eloB,
    newElo: newEloB,
    delta: dB.delta,
    teamAverageElo: eloB,
    opponentAverageElo: eloA,
    expectedScore: dB.expected,
    actualScore: dB.actual,
    kFactor: dB.kFactor,
    resultSource: source,
    appliedAt: now,
  });

  // Record the challenge outcome if not already set (was previously never set).
  if (!challenge.result) {
    await ctx.db.patch(challenge._id, {
      result: { winnerId: teamAWon ? teamA._id : teamB._id },
      updatedAt: now,
    });
  }
}

// Applies player (and, for team-vs-team challenges, team) ELO updates for a
// finalized verified result. Idempotent via the matchroom rating marker.
async function applyRatingsForFinalizedMatch(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  winner: "team1" | "team2",
  source: string,
) {
  const room = await ctx.db.get(matchroomId);
  if (!room) return;
  // Idempotency: never apply twice for the same match.
  if (room.skillRatingAppliedAt) return;
  // Never rate cancelled/expired/no-contest matches.
  if (["cancelled", "expired"].includes(String(room.status || ""))) {
    await markRatingApplied(ctx, matchroomId, source, "ineligible_status");
    return;
  }

  const game = normalizeGameKey(room.game);
  if (!game) {
    await markRatingApplied(ctx, matchroomId, source, "no_game");
    return;
  }

  // Canonical sides: slotsA = team1, slotsB = team2.
  const sideA = await resolveRealUserIds(ctx, collectSideSlotUids(room.slotsA));
  const sideB = await resolveRealUserIds(ctx, collectSideSlotUids(room.slotsB));

  // Need at least one real user on each side for a meaningful exchange.
  if (sideA.realIds.length === 0 || sideB.realIds.length === 0) {
    await markRatingApplied(ctx, matchroomId, source, "insufficient_real_players");
    return;
  }

  const category = resolveMatchCategory(room, source, {
    hadNonUser: sideA.hadNonUser || sideB.hadNonUser,
    realACount: sideA.realIds.length,
    realBCount: sideB.realIds.length,
  });

  // Load docs + current elo for every real participant.
  const docs = new Map<string, any>();
  const eloByUser = new Map<string, number>();
  for (const id of [...sideA.realIds, ...sideB.realIds]) {
    const user = await ctx.db.get(id);
    if (!user) continue;
    docs.set(String(id), user);
    const score = getStoredScoreForGame(user.skillScores, game);
    eloByUser.set(String(id), getPlayerElo(score));
  }

  const elosA = sideA.realIds.map((id) => eloByUser.get(String(id)) ?? DEFAULT_ELO);
  const elosB = sideB.realIds.map((id) => eloByUser.get(String(id)) ?? DEFAULT_ELO);
  const avgA = average(elosA);
  const avgB = average(elosB);
  const roomAvg = average([...elosA, ...elosB]);
  const now = Date.now();

  const applySide = async (
    ids: Id<"users">[],
    side: "A" | "B",
    won: boolean,
  ) => {
    const teamAvg = side === "A" ? avgA : avgB;
    const oppAvg = side === "A" ? avgB : avgA;
    const teamSide = side === "A" ? "team1" : "team2";
    const outcome: MatchOutcome = won ? "win" : "loss";
    for (const id of ids) {
      const user = docs.get(String(id));
      if (!user) continue;
      const existingScores = (user.skillScores || {}) as Record<string, any>;
      const existing = getStoredScoreForGame(existingScores, game);
      const oldElo = eloByUser.get(String(id)) ?? DEFAULT_ELO;
      const matchesPlayed = Number(existing?.matchesPlayed || 0);

      const result = computePlayerEloDelta({
        playerElo: oldElo,
        teamAverageElo: teamAvg,
        opponentAverageElo: oppAvg,
        matchroomAverageElo: roomAvg,
        outcome,
        category,
        matchesPlayed,
      });

      const newElo = applyEloDelta(oldElo, result.delta);
      const newRating = deriveRatingFromElo(newElo);

      const nextScore = {
        rating: newRating,
        tier: ratingTier(newRating),
        elo: newElo,
        matchesPlayed: matchesPlayed + 1,
        wins: Number(existing?.wins || 0) + (won ? 1 : 0),
        losses: Number(existing?.losses || 0) + (won ? 0 : 1),
        initialSource: existing?.initialSource,
        initialRating: existing?.initialRating,
        lastMatchDate: now,
        lastUpdated: now,
      };

      await ctx.db.patch(id, {
        skillScores: { ...existingScores, [game]: nextScore },
        updatedAt: now,
      });

      await ctx.db.insert("ratingHistory", {
        matchroomId,
        game,
        subjectType: "player" as const,
        userId: id,
        teamSide: teamSide as "team1" | "team2",
        oldElo,
        newElo,
        delta: result.delta,
        teamAverageElo: teamAvg,
        opponentAverageElo: oppAvg,
        matchroomAverageElo: roomAvg,
        expectedScore: result.expected,
        actualScore: result.actual,
        kFactor: result.kFactor,
        adjustmentFactors: {
          individual: result.individualFactor,
          matchroom: result.matchroomFactor,
        },
        resultSource: source,
        appliedAt: now,
      });
    }
  };

  const sideAWon = winner === "team1";
  await applySide(sideA.realIds, "A", sideAWon);
  await applySide(sideB.realIds, "B", !sideAWon);

  // Team-vs-team challenge? Update team stats + team ELO (idempotent via marker).
  const challenge = await ctx.db
    .query("teamChallenges")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .first();
  if (challenge && challenge.challengerTeamId && challenge.opponentTeamId) {
    await applyTeamRatingsForChallenge(
      ctx,
      matchroomId,
      game,
      challenge,
      winner,
      source,
      avgA,
      avgB,
    );
  }

  await markRatingApplied(ctx, matchroomId, source, "applied");
}

async function finalizeMatchroomResult(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  room: any,
  rv: any,
  winner: "team1" | "team2",
  source: string,
) {
  const now = Date.now();
  const captains = resolveResultCaptains(room, rv);
  const nextVerification = {
    status: "resolved" as const,
    team1Captain: captains.team1Captain,
    team2Captain: captains.team2Captain,
    captainReports: rv.captainReports,
    participantVotes: rv.participantVotes,
    deadline: rv.deadline,
    votes: rv.votes,
    finalWinner: winner,
    resolvedAt: now,
    resolutionSource: source,
  };

  const venuePayoutEligibleAt = now + ONE_DAY_MS;
  // Mark venue earnings as pending as soon as the result resolves. The amount
  // is deliberately calculated at settlement time (rather than frozen here)
  // so a pilot-rate boundary is handled by the same backend-time rule as the
  // eventual wallet credit.
  const venuePayoutScheduledFnId = room.zoneOwnerUid
    ? await ctx.scheduler.runAt(
        venuePayoutEligibleAt,
        internal.matchrooms.settleVenuePayoutAfterResult,
        { matchroomId },
      )
    : null;
  await ctx.db.patch(matchroomId, {
    resultVerification: nextVerification,
    venuePayoutEligibleAt: room.zoneOwnerUid ? venuePayoutEligibleAt : undefined,
    venuePayoutScheduledFnId: venuePayoutScheduledFnId ? String(venuePayoutScheduledFnId) : undefined,
    venuePayoutStatus: room.zoneOwnerUid ? "pending" : undefined,
    lifecycleDueAt: undefined,
    updatedAt: now,
  });
  await notifyResultFinalized(ctx, { ...room, _id: matchroomId }, winner, source);

  // Keep result finalization, every player/team rating update, ledger writes,
  // and the idempotency marker in one atomic transaction. If rating application
  // fails, the whole result submission rolls back and can be retried safely.
  await applyRatingsForFinalizedMatch(ctx, matchroomId, winner, source);

  return { ok: true, status: "resolved", winner, source };
}

// Compatibility target for the former client-calculated rating mutation.
// Supplied ratings are never trusted; this only reapplies the already-finalized
// server result and is idempotent through the rating history marker.
export const reconcileFinalizedRatings = internalMutation({
  args: { matchroomId: v.id("matchrooms") },
  handler: async (ctx, args) => {
    const room: any = await ctx.db.get(args.matchroomId);
    const winner = room?.resultVerification?.finalWinner;
    if (!room || room.status !== "completed" || !["team1", "team2"].includes(String(winner))) {
      throw new Error("Match result must be finalized before ratings can be reconciled.");
    }
    await applyRatingsForFinalizedMatch(
      ctx,
      args.matchroomId,
      winner as "team1" | "team2",
      String(room.resultVerification?.resolutionSource || "legacy_reconciliation"),
    );
    return true;
  },
});

export async function resolveUserByAnyId(ctx: any, value?: string | null) {
  if (!value) return null;

  try {
    const directUser = await ctx.db.get(value as Id<"users">);
    if (directUser) {
      return directUser;
    }
  } catch {
    // Not a valid Convex id, fall through to auth lookup.
  }

  return await ctx.db
    .query("users")
    .withIndex("by_authId", (q: any) => q.eq("authId", value))
    .unique();
}

async function assertUserCanJoinRoom(ctx: any, userId: Id<"users">, room: any) {
  const participants: Id<"users">[] = [];
  // The host remains a protected relationship even when a room is hosted by a
  // non-playing account and is not present in the player roster.
  const rawParticipantIds = Array.from(new Set([
    ...getMatchroomPlayerUids(room),
    String(room?.hostUid || ""),
  ].filter(Boolean)));
  for (const rawUid of rawParticipantIds) {
    const participant = await resolveUserByAnyId(ctx, rawUid);
    if (participant && String(participant._id) !== String(userId)) {
      participants.push(participant._id);
    }
  }
  await assertUsersCanShareMatchroom(ctx, userId, participants);
}

async function assertRosterHasNoBlockedPair(ctx: any, rawUserIds: string[]) {
  const users = (await Promise.all(rawUserIds.map((uid) => resolveUserByAnyId(ctx, uid))))
    .filter(Boolean);
  for (let index = 0; index < users.length; index += 1) {
    await assertUsersCanShareMatchroom(
      ctx,
      users[index]._id,
      users.slice(index + 1).map((user: any) => user._id),
    );
  }
}

async function requireVerifiedActor(ctx: any, expectedUid?: string) {
  const actor = await requireCurrentUser(ctx);
  const expectedUser = await resolveUserByAnyId(ctx, expectedUid);

  assertKycAccessAllowed(actor.user, KYC_VERIFICATION_REQUIRED_MESSAGE);

  if (expectedUid && !expectedUser) {
    throw new Error("The requested account could not be verified");
  }
  if (expectedUser && expectedUser._id !== actor.user._id) {
    throw new Error("You can only perform this action for your own account");
  }

  return {
    userId: actor.user.authId || String(actor.user._id),
    kycVerified: true,
    email: actor.authUser?.email ?? actor.identity?.email ?? null,
    convexUser: actor.user,
  };
}

async function requireRoomActor(ctx: any, room: any, allowed: Array<"host" | "captain" | "participant" | "zoneOwner">) {
  const actor = await requireCurrentUser(ctx);
  const actorId = String(actor.user._id);
  const isHost = String(room.hostUid || "") === actorId;
  const isParticipant = Array.isArray(room.playerUids) && room.playerUids.map(String).includes(actorId);
  const isCaptain = isParticipant && (
    String(room.captainUidA || "") === actorId || String(room.captainUidB || "") === actorId ||
    (!room.captainUidA && isHost && getTeamACaptainUid(room) === actorId)
  );
  let isZoneOwner = false;
  if (room.zoneId) {
    const zone = await ctx.db.get(room.zoneId as Id<"zones">);
    isZoneOwner = String(zone?.ownerUid || "") === actorId;
  }
  if (
    (allowed.includes("host") && isHost) ||
    (allowed.includes("captain") && isCaptain) ||
    (allowed.includes("participant") && isParticipant) ||
    (allowed.includes("zoneOwner") && isZoneOwner)
  ) {
    assertKycAccessAllowed(actor.user, KYC_VERIFICATION_REQUIRED_MESSAGE);
    return actor;
  }
  throw new Error("Not authorized");
}

// Helper: Check if room is expired
export function isRoomExpired(room: any): boolean {
  if (!room) return false;
  if (room.status === "expired" || room.status === "cancelled") return true;
  const now = Date.now();
  if (shouldExpireForNotFull(room, now)) return true;
  const expiresAt = Number(room.expiresAt || 0);
  return Number.isFinite(expiresAt) && expiresAt > 0 && expiresAt <= now && !isRosterFull(room);
}

// Helper: Check if room is locked
function getRoomLockAtMs(room: any) {
  const explicitLockAt = Number(room?.lockAt || 0);
  if (Number.isFinite(explicitLockAt) && explicitLockAt > 0) return explicitLockAt;
  return getMatchroomLockAt(room?.scheduledStartAt || room?.startTime);
}

export function isJoinLocked(room: any, now = Date.now()): boolean {
  if (!room || room.status === "cancelled" || room.status === "expired") return true;
  if (isRosterFull(room)) return true;
  if (isWalkInMatchroom(room)) {
    const startMs = getScheduleRoomStartMs(room);
    return typeof startMs === "number" && startMs <= now;
  }
  if (
    room.status === "locked" ||
    room.isLocked === true ||
    room.venueConfirmedAt ||
    room.confirmedZoneId ||
    room.zoneAdminApproved === true
  ) {
    return true;
  }
  const lockAt = getRoomLockAtMs(room);
  return typeof lockAt === "number" && lockAt <= now;
}

export function isLeaveLocked(room: any, now = Date.now()): boolean {
  if (!room) return false;
  if (room.status === "cancelled" || room.status === "expired") return true;
  if (room.venueConfirmedAt || room.confirmedZoneId || room.zoneAdminApproved === true) return true;
  const lockAt = getRoomLockAtMs(room);
  return typeof lockAt === "number" && lockAt <= now;
}

// Legacy alias for call sites not yet split by intent.
export function isRoomLocked(room: any): boolean {
  return isJoinLocked(room);
}

function getCappedMatchroomExpiryOrThrow(
  room: any,
  ttlMs: number,
  label: string,
  now = Date.now(),
) {
  const desiredExpiry = now + ttlMs;
  const expiry = capExpiryAtLockTime(now, desiredExpiry, room?.scheduledStartAt || room?.startTime);
  if (!expiry) {
    throw new Error(`${label} cannot be created because this matchroom is locked.`);
  }
  return expiry;
}

function getPaymentIntentExpiryOrThrow(
  room: any,
  ttlMs: number,
  label: string,
  now = Date.now(),
) {
  if (!isWalkInMatchroom(room)) {
    return getCappedMatchroomExpiryOrThrow(room, ttlMs, label, now);
  }

  const desiredExpiry = now + ttlMs;
  const startMs = getScheduleRoomStartMs(room);
  const expiry = typeof startMs === "number"
    ? Math.min(desiredExpiry, startMs)
    : desiredExpiry;
  if (expiry > now) return expiry;
  throw new Error(`${label} cannot be created because this walk-in matchroom has already started.`);
}

// Slot validator (matching new schema)
const slotValidator = v.object({
  slotId: v.string(),
  uid: v.optional(v.string()),
  user: v.optional(v.object({
    uid: v.string(),
    username: v.string(),
    photoURL: v.optional(v.string()),
    skillTier: v.optional(v.string()),
  })),
  status: v.union(v.literal("open"), v.literal("reserved"), v.literal("confirmed")),
  reservedFor: v.optional(v.object({
    uid: v.string(),
    username: v.string(),
    photoURL: v.optional(v.string()),
  })),
  reservedForUid: v.optional(v.string()),
  role: v.optional(v.string()),
});

// Player validator
const playerValidator = v.object({
  uid: v.string(),
  username: v.string(),
  joinedAt: v.number(),
  role: v.optional(v.string()),
  skillTier: v.optional(v.string()),
  character: v.optional(v.string()),
  favouriteClub: v.optional(v.string()),
  formation: v.optional(v.string()),
});

function normalizeGameKey(value?: string | null) {
  const normalized = String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  switch (normalized) {
    case "cs2":
      return "cs2";
    case "cs16":
    case "cs1.6":
    case "counterstrike1.6":
      return "cs16";
    case "valorant":
      return "valorant";
    case "fc25":
    case "fc26":
      return "fc26";
    case "tekken8":
    case "tekken":
      return "tekken8";
    case "futsal":
      return "futsal";
    case "cricket":
    case "indoorcricket":
    case "indoor_cricket":
      return "indoor_cricket";
    case "padel":
      return "padel";
    case "pickleball":
      return "pickleball";
    default:
      return normalized || null;
  }
}

function getGameLabel(game?: string | null) {
  switch (normalizeGameKey(game)) {
    case "cs2":
      return "CS2";
    case "cs16":
      return "CS 1.6";
    case "valorant":
      return "Valorant";
    case "fc26":
      return "FC26";
    case "tekken8":
      return "Tekken 8";
    case "futsal":
      return "Futsal";
    case "indoor_cricket":
      return "Indoor Cricket";
    case "padel":
      return "Padel";
    case "pickleball":
      return "Pickleball";
    default:
      return String(game || "game").trim() || "game";
  }
}

function normalizeAudienceToken(value?: string | null) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function getCanonicalGameLabel(game?: string | null) {
  switch (normalizeGameKey(game)) {
    case "cs2":
      return "CS2";
    case "cs16":
      return "CS 1.6";
    case "valorant":
      return "Valorant";
    case "fc25":
    case "fc26":
      return "FC26";
    case "tekken8":
      return "Tekken 8";
    case "futsal":
      return "Futsal";
    case "indoor_cricket":
      return "Indoor Cricket";
    case "padel":
      return "Padel";
    case "pickleball":
      return "Pickleball";
    default:
      return String(game || "Matchroom").trim() || "Matchroom";
  }
}

function formatMatchroomScheduleLabel(room: any) {
  const dateText = String(room?.scheduledDate || "").trim();
  const timeText = String(room?.scheduledTime || "").trim();
  if (dateText) {
    const parsed = new Date(`${dateText}T00:00:00`);
    const dateLabel = Number.isNaN(parsed.getTime())
      ? dateText
      : parsed.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        });
    return timeText ? `${dateLabel} at ${timeText}` : dateLabel;
  }
  const scheduledStartAt = Number(room?.scheduledStartAt || 0);
  if (Number.isFinite(scheduledStartAt) && scheduledStartAt > 0) {
    return new Date(scheduledStartAt).toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return "Date TBD";
}

function pickZoneBranch(zone: any, branchId?: string | null) {
  const branches = Array.isArray(zone?.branches) ? zone.branches : [];
  const wantedBranchId = String(branchId || "").trim();
  if (wantedBranchId) {
    const matched = branches.find((branch: any) => String(branch?.id || "") === wantedBranchId);
    if (matched) return matched;
  }
  return zone?.primaryBranch || branches[0] || null;
}

function addAudienceLabel(targets: Map<string, string>, value?: string | null) {
  const label = String(value || "").trim();
  const key = normalizeAudienceToken(label);
  if (key && !targets.has(key)) targets.set(key, label);
}

async function buildNewMatchroomAreaNotificationContext(ctx: any, room: any, args: any) {
  if (!room || room.isPrivate === true || String(room.bookingSource || "").toLowerCase() === "walkin") {
    return null;
  }

  const targetAreas = new Map<string, string>();
  let targetCity = "";
  let venueLabel = String(room.location || "").trim();

  if (String(room.locationMode || "") === "broadcast") {
    for (const area of args.broadcastAreas || room.broadcastAreas || []) {
      addAudienceLabel(targetAreas, area);
    }
    venueLabel = venueLabel || "a venue in your area";
  } else if (String(room.locationMode || "") === "zone" && room.zoneId) {
    const zone = await ctx.db.get(String(room.zoneId) as Id<"zones">);
    const branch = pickZoneBranch(zone, args.branchId || room.branchId || room.confirmedBranchId);
    addAudienceLabel(targetAreas, branch?.areaLabel || zone?.primaryBranch?.areaLabel);
    targetCity = String(branch?.city || zone?.city || zone?.primaryBranch?.city || "").trim();
    venueLabel =
      String(branch?.branchDisplayName || branch?.name || "").trim() ||
      String(zone?.venueBrandName || zone?.name || "").trim() ||
      venueLabel ||
      "the selected venue";
  }

  const areaLabels = Array.from(targetAreas.values());
  if (areaLabels.length === 0) return null;

  return {
    targetAreas: areaLabels,
    targetCity: targetCity || undefined,
    venueLabel,
    gameLabel: getCanonicalGameLabel(room.game),
    scheduleLabel: formatMatchroomScheduleLabel(room),
  };
}

async function scheduleNewMatchroomAreaNotifications(ctx: any, matchroomId: Id<"matchrooms">, room: any, args: any) {
  const context = await buildNewMatchroomAreaNotificationContext(ctx, room, args);
  if (!context) return;

  await ctx.scheduler.runAfter(0, internal.matchrooms.notifyAreaPlayersOfNewMatchroomBatch, {
    matchroomId,
    ...context,
    cursor: null,
  });
}

async function notifyMatchroomCancelledPlayers(
  ctx: any,
  room: any,
  matchroomId: Id<"matchrooms">,
  reason: string,
  note?: string,
  cancelledByUid?: string,
) {
  const recipients = getMatchroomNotificationRecipientUids(room);
  let notified = 0;
  const errors: Array<{ uid: string; message: string }> = [];
  for (const rawUid of recipients) {
    try {
      const user = await resolveUserByAnyId(ctx, rawUid);
      if (!user) continue;
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.cancelled",
        toUid: user._id,
        status: "pending",
        dedupeKey: `match.cancelled:${String(matchroomId)}:${String(user._id)}`,
        dedupePolicy: "upsert_active",
        pushPolicy: "force",
        matchroomId,
        route: `/matchrooms/${String(matchroomId)}`,
        title: "Matchroom cancelled",
        body: `The matchroom "${room.title || "Matchroom"}" was cancelled. Reason: ${reason}`,
        data: {
          matchroomId,
          matchroomTitle: room.title || "Matchroom",
          reason,
          note: note || "",
          cancelledByUid: cancelledByUid || null,
          href: `/matchrooms/${String(matchroomId)}`,
        },
      });
      notified += 1;
    } catch (error: any) {
      errors.push({
        uid: rawUid,
        message: String(error?.message || error || "Failed to notify player."),
      });
    }
  }
  return { notified, errors };
}

function getDefaultResourceAssetType(game?: string | null) {
  switch (normalizeGameKey(game)) {
    case "cs2":
    case "cs16":
    case "valorant":
      return "pc";
    case "fc26":
    case "tekken8":
      return "console";
    default:
      return undefined;
  }
}

function getZoneRequestPreferredDate(room: any) {
  if (room.scheduledDate) {
    const timestamp = getKarachiDayStartMillis(room.scheduledDate);
    if (timestamp) return timestamp;
  }
  return typeof room.scheduledStartAt === "number" ? room.scheduledStartAt : undefined;
}

function getConfirmedSlotCount(room: any) {
  return [...(room?.slotsA || []), ...(room?.slotsB || [])].filter((slot: any) =>
    slot?.status === "confirmed" && (slot?.uid || slot?.user?.uid),
  ).length;
}

function getExpectedPaidPlayerCount(room: any) {
  return Math.max(1, Number(room?.maxPlayers || room?.currentPlayers || getConfirmedSlotCount(room) || 1));
}

async function getMatchroomGrossAmount(ctx: any, room: any) {
  const merchantSettlementAmount = Number(room?.merchantSettlementAmount || 0);
  const hostPaymentAmount = Number(room?.paymentAmount || 0);
  const capturedIntents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", room._id))
    // A matchroom's paid roster is bounded; keep the defensive cap so a
    // malformed room cannot turn settlement into an unbounded read.
    .take(100);
  const capturedSeatAmount = capturedIntents.reduce((sum: number, intent: any) => {
    if (intent?.heldStatus !== "captured") return sum;
    const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
    const refunded = Number(intent.bookingSupportRefundedAmount || 0);
    return Number.isFinite(amount) && amount > 0 ? sum + Math.max(0, amount - (Number.isFinite(refunded) ? refunded : 0)) : sum;
  }, 0);

  // `paymentAmount` is the host's direct create payment for player-created
  // rooms. Joining seats are separate booking-intent holds and must be added
  // only after capture. Team challenges and walk-ins have no booking intents;
  // their existing room paymentAmount therefore remains the complete gross.
  const capturedGross = (hostPaymentAmount > 0 ? hostPaymentAmount : 0) + capturedSeatAmount;
  const explicitGross = Math.max(merchantSettlementAmount, hostPaymentAmount);
  if (capturedGross > 0 || explicitGross > 0) return Math.max(capturedGross, explicitGross);
  const perPlayer = Number(room?.pricing?.perPlayer || 0);
  return Math.max(0, perPlayer * getExpectedPaidPlayerCount(room));
}

function isFullPaidZoneRoom(room: any) {
  if (!room || room.locationMode !== "zone" || !room.zoneId) return false;
  if (room.zoneAdminApproved !== true) return false;
  const maxPlayers = getExpectedPaidPlayerCount(room);
  return Number(room.currentPlayers || 0) >= maxPlayers && getConfirmedSlotCount(room) >= maxPlayers;
}

async function markMerchantCapturedForMatchroom(ctx: any, matchroomId: Id<"matchrooms">, roomInput?: any) {
  const room = roomInput || await ctx.db.get(matchroomId);
  if (!isFullPaidZoneRoom(room)) return null;
  const amount = await getMatchroomGrossAmount(ctx, room);
  if (room.merchantSettlementStatus === "captured" && Number(room.merchantSettlementAmount || 0) >= amount) {
    return {
      status: "captured",
      reference: room.merchantSettlementReference || null,
      amount: Number(room.merchantSettlementAmount || amount),
      capturedAt: room.merchantSettlementAt || null,
    };
  }

  const now = Date.now();
  const reference = `merchant_capture:${String(matchroomId)}`;
  await ctx.db.patch(matchroomId, {
    merchantSettlementStatus: "captured",
    merchantSettlementAt: now,
    merchantSettlementAmount: amount,
    merchantSettlementReference: reference,
    updatedAt: now,
  });
  console.log("[settlement] merchant_capture.marked", {
    matchroomId: String(matchroomId),
    amount,
    reference,
  });
  return { status: "captured", reference, amount, capturedAt: now };
}

async function payVenueWalletForCompletedMatchroom(ctx: any, matchroomId: Id<"matchrooms">, roomInput?: any) {
  const room = roomInput || await ctx.db.get(matchroomId);
  if (!room || room.status !== "completed") return null;
  if (!room.zoneOwnerUid) return null;
  if (room.venuePayoutStatus === "paid") {
    return {
      status: "paid",
      reference: room.venuePayoutReference || null,
      amount: Number(room.venuePayoutAmount || 0),
      paidAt: room.venuePayoutAt || null,
    };
  }
  if (room.resultVerification?.status !== "resolved") {
    return { status: "pending", reason: "result_not_resolved" };
  }
  const eligibleAt = Number(
    room.venuePayoutEligibleAt
      || (Number(room.resultVerification?.resolvedAt || 0) + ONE_DAY_MS),
  );
  if (!Number.isFinite(eligibleAt) || eligibleAt > Date.now()) {
    return { status: "pending", reason: "clearing_window", eligibleAt };
  }

  const owner = await resolveUserByAnyId(ctx, String(room.zoneOwnerUid));
  if (!owner) return null;

  const now = Date.now();
  let zone: any = null;
  if (room.zoneId) {
    try {
      zone = await ctx.db.get(room.zoneId as Id<"zones">);
    } catch {
      zone = null;
    }
  }
  const payoutBranchId = String(room.branchId || room.confirmedBranchId || "").trim() || null;
  const payoutBranch = Array.isArray(zone?.branches) && payoutBranchId
    ? zone.branches.find((branch: any, index: number) => {
        const id = String(branch?.id || branch?.branchId || `branch_${index + 1}`).trim();
        return id === payoutBranchId;
      })
    : null;
  const payoutBranchName = payoutBranchId
    ? String(
        payoutBranch?.branchDisplayName ||
        payoutBranch?.name ||
        payoutBranch?.areaLabel ||
        room.branchName ||
        "",
      ).trim() || null
    : null;
  const grossAmount = await getMatchroomGrossAmount(ctx, room);
  const normalPayoutRate = Number.isFinite(Number(zone?.normalPayoutRate)) ? Number(zone.normalPayoutRate) : 0.9;
  const pilotPayoutRate = Number.isFinite(Number(zone?.pilotPayoutRate)) ? Number(zone.pilotPayoutRate) : 1.0;
  // Pilot eligibility is decided at payout calculation time using backend time, not client-sent data.
  const pilotApplied = zone?.pilotStatus === "active" && typeof zone?.pilotEndsAt === "number" && now <= zone.pilotEndsAt;
  const payoutRateRaw = pilotApplied ? pilotPayoutRate : normalPayoutRate;
  const payoutRate = Math.min(1, Math.max(0, payoutRateRaw));
  const platformRate = Math.round((1 - payoutRate) * 10000) / 10000;
  const payoutAmount = Math.round(grossAmount * payoutRate * 100) / 100;
  const platformShareAmount = Math.round((grossAmount - payoutAmount) * 100) / 100;
  if (payoutAmount <= 0) return null;

  const reference = `venue_payout:${String(matchroomId)}`;
  await ctx.runMutation(internal.wallet.addFunds, {
    userId: owner._id,
    amount: payoutAmount,
    reference,
    metadata: {
      source: "matchroom_completion_payout",
      zoneId: room.zoneId ? String(room.zoneId) : null,
      branchId: payoutBranchId,
      branchName: payoutBranchName,
      matchroomId: String(matchroomId),
      grossAmount,
      platformShareAmount,
      payoutRate,
      platformRate,
      pilotApplied,
      pilotStartedAt: zone?.pilotStartedAt || null,
      pilotEndsAt: zone?.pilotEndsAt || null,
    },
  });
  await ctx.db.patch(matchroomId, {
    venuePayoutStatus: "paid",
    venuePayoutAt: now,
    venuePayoutAmount: payoutAmount,
    venuePayoutReference: reference,
    // A joiner hold can be captured after the first merchant marker was
    // written. Reconcile the persisted gross here as metadata only; wallet
    // movement remains protected by the deterministic venue payout reference.
    ...(room.merchantSettlementStatus === "captured" &&
      Number(room.merchantSettlementAmount || 0) < grossAmount
      ? { merchantSettlementAmount: grossAmount }
      : {}),
    updatedAt: now,
  });
  console.log("[settlement] venue_payout.completed", {
    matchroomId: String(matchroomId),
    zoneOwnerUid: String(owner._id),
    grossAmount,
    payoutAmount,
    payoutRate,
    platformRate,
    pilotApplied,
    reference,
  });
  return { status: "paid", reference, amount: payoutAmount, paidAt: now };
}

export const settleVenuePayoutAfterResult = internalMutation({
  args: { matchroomId: v.id("matchrooms") },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { ok: false, reason: "matchroom_not_found" };
    const result = await payVenueWalletForCompletedMatchroom(ctx, args.matchroomId, room);
    return { ok: true, result };
  },
});

function getBookingHoldReference(intentId: Id<"bookingIntents">, sourceReference?: string | null) {
  const source = String(sourceReference || "wallet").replace(/[^a-zA-Z0-9:_-]/g, "_");
  return `hold:booking_intent:${String(intentId)}:${source}`;
}

function getBookingCaptureReference(intentId: Id<"bookingIntents">) {
  return `capture:booking_intent:${String(intentId)}`;
}

function getBookingReleaseReference(intentId: Id<"bookingIntents">, reason: string) {
  return `release:booking_intent:${String(intentId)}`;
}

function getBookingRefundReference(intentId: Id<"bookingIntents">, reason: string) {
  return `refund:booking_intent:${String(intentId)}`;
}

function getHoldCaptureAt(room: any) {
  const candidates = [
    Number(room?.scheduledStartAt || 0),
    Number(room?.startTime || 0),
  ].filter((value) => Number.isFinite(value) && value > 0);
  return candidates[0] || Date.now();
}

async function scheduleBookingHoldCapture(ctx: any, intentId: Id<"bookingIntents">, room: any) {
  const captureScheduledAt = getHoldCaptureAt(room);
  const delayMs = Math.max(0, captureScheduledAt - Date.now());
  const captureScheduledFnId = await ctx.scheduler.runAfter(
    delayMs,
    internal.matchrooms.captureBookingIntentHold,
    { intentId },
  );
  return { captureScheduledAt, captureScheduledFnId: String(captureScheduledFnId) };
}

async function releaseBookingIntentHold(ctx: any, intent: any, reason: string) {
  if (!intent || intent.heldStatus !== "held" || !intent.heldReference) {
    return { released: false, reason: "not_held" };
  }

  const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { released: false, reason: "invalid_amount" };
  }

  const releaseReference = getBookingReleaseReference(intent._id, reason);
  await ctx.runMutation(internal.wallet.releaseHeldFunds, {
    userId: intent.createdByUid,
    amount,
    reference: releaseReference,
    originalHoldReference: intent.heldReference,
    metadata: {
      source: "booking_hold_release",
      intentId: String(intent._id),
      matchroomId: String(intent.matchroomId),
      reason,
    },
  });

  await ctx.db.patch(intent._id, {
    heldStatus: "released",
    heldReleasedAt: Date.now(),
    updatedAt: Date.now(),
  });

  await notifyBookingWalletCredit(ctx, { intent, amount, kind: "released", reason });

  return { released: true, reference: releaseReference, amount };
}

async function releaseHeldBookingIntentsForMatchroom(ctx: any, matchroomId: Id<"matchrooms">, reason: string) {
  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();

  let releasedCount = 0;
  const errors: Array<{ intentId: string; message: string }> = [];
  for (const intent of intents) {
    try {
      const result = await releaseBookingIntentHold(ctx, intent, reason);
      if (result.released) releasedCount += 1;
    } catch (error: any) {
      errors.push({
        intentId: String(intent._id),
        message: String(error?.message || error || "Failed to release booking hold."),
      });
    }
  }

  return { releasedCount, errors };
}

async function refundCapturedBookingIntentHold(ctx: any, intent: any, reason: string) {
  if (!intent || intent.heldStatus !== "captured") {
    return { refunded: false, reason: "not_captured" };
  }

  const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { refunded: false, reason: "invalid_amount" };
  }

  const refundReference = getBookingRefundReference(intent._id, reason);
  await ctx.runMutation(internal.wallet.refundFunds, {
    userId: intent.createdByUid,
    amount,
    reference: refundReference,
    metadata: {
      source: "booking_hold_capture_refund",
      intentId: String(intent._id),
      matchroomId: String(intent.matchroomId),
      originalHoldReference: intent.heldReference || null,
      originalCaptureReference: getBookingCaptureReference(intent._id),
      reason,
    },
  });

  await ctx.db.patch(intent._id, {
    heldStatus: "refunded",
    heldReleasedAt: Date.now(),
    updatedAt: Date.now(),
  });

  await notifyBookingWalletCredit(ctx, { intent, amount, kind: "refunded", reason });

  return { refunded: true, reference: refundReference, amount };
}

async function refundCapturedBookingIntentsForMatchroom(ctx: any, matchroomId: Id<"matchrooms">, reason: string) {
  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();

  let refundedCount = 0;
  const errors: Array<{ intentId: string; message: string }> = [];
  for (const intent of intents) {
    try {
      const result = await refundCapturedBookingIntentHold(ctx, intent, reason);
      if (result.refunded) refundedCount += 1;
    } catch (error: any) {
      errors.push({
        intentId: String(intent._id),
        message: String(error?.message || error || "Failed to refund captured booking hold."),
      });
    }
  }

  return { refundedCount, errors };
}

async function assertMatchroomCancellationFundsSettled(ctx: any, matchroomId: Id<"matchrooms">) {
  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();
  if (intents.some((intent: any) => intent.heldStatus === "held" || intent.heldStatus === "captured")) {
    throw new Error("Booking funds remain unsettled.");
  }

  const challenge = await ctx.db
    .query("teamChallenges")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .first();
  if (challenge?.teamAPaymentState === "held" || challenge?.teamBPaymentState === "held") {
    throw new Error("Team Challenge funds remain held.");
  }
}

type MatchroomCreateRefundResult = {
  refunded: boolean;
  reason?: string;
  alreadyApplied?: boolean;
  reference?: string;
  amount?: number;
  usedFallback?: boolean;
};

function isRefundableCreatePaymentTransaction(transaction: Doc<"walletTransactions">, matchroomId: Id<"matchrooms">) {
  const amount = Number(transaction?.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (transaction?.status !== "completed") return false;
  if (transaction?.type !== "withdrawal" && transaction?.type !== "booking_payment") return false;

  const reference = String(transaction?.reference || "");
  const metadataMatchroomId = String(transaction?.metadata?.matchroomId || "");
  return reference === `matchroom_create:${String(matchroomId)}` || metadataMatchroomId === String(matchroomId);
}

async function getMatchroomCreateRefundContext(ctx: MutationCtx | QueryCtx, matchroomId: Id<"matchrooms">) {
  const room = await ctx.db.get(matchroomId);
  const createReference = `matchroom_create:${String(matchroomId)}`;
  const refundReference = `matchroom_create_refund:${String(matchroomId)}`;
  const exactCreateTransactions = await ctx.db
    .query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", createReference))
    .take(2);
  const existingRefunds = await ctx.db
    .query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", refundReference))
    .take(2);

  if (exactCreateTransactions.length > 1 || existingRefunds.length > 1) {
    throw new Error("Ambiguous room payment history requires financial review.");
  }

  let hostUser: Doc<"users"> | null = null;
  let hostRecentTransactions: Doc<"walletTransactions">[] = [];
  let originalPayment: Doc<"walletTransactions"> | undefined;

  if (room?.hostUid) {
    hostUser = await resolveUserByAnyId(ctx, String(room.hostUid));
  }

  if (exactCreateTransactions.length) {
    const payment = exactCreateTransactions[0];
    if (!hostUser || payment.userId !== hostUser._id || !isRefundableCreatePaymentTransaction(payment, matchroomId)) {
      throw new Error("Room payment identity requires financial review.");
    }
    originalPayment = payment;
  }

  if (!originalPayment && hostUser?._id) {
    hostRecentTransactions = await ctx.db
      .query("walletTransactions")
      .withIndex("by_userId_and_metadata_matchroomId", (q) => q.eq("userId", hostUser!._id).eq("metadata.matchroomId", String(matchroomId)))
      .take(513);
    if (hostRecentTransactions.length > 512) throw new Error("Room payment history requires financial review.");
    const payments = hostRecentTransactions.filter((transaction) =>
      isRefundableCreatePaymentTransaction(transaction, matchroomId),
    );
    if (payments.length > 1) throw new Error("Multiple room payments require financial review.");
    originalPayment = payments[0];
  }

  return {
    room,
    hostUser,
    originalPayment,
    exactCreateTransactions,
    existingRefunds,
    hostRecentTransactions,
    createReference,
    refundReference,
  };
}

async function refundDirectMatchroomCreatePayment(
  ctx: MutationCtx,
  matchroomId: Id<"matchrooms">,
  reason: string,
  // Retained for legacy repair callers; a flag never substitutes for ledger evidence.
  _options?: { allowFallback?: boolean },
): Promise<MatchroomCreateRefundResult> {
  const context = await getMatchroomCreateRefundContext(ctx, matchroomId);
  if (!context.originalPayment) {
    if (context.existingRefunds.length || (context.room?.paymentStatus === "paid" && Number(context.room.paymentAmount) > 0)) {
      throw new Error("Original room payment evidence is missing; financial review required.");
    }
    return { refunded: false, reason: "create_payment_not_found" };
  }
  const amount = context.originalPayment.amount;
  const refundUserId = context.originalPayment.userId;
  const usedFallback = false;

  const result: { alreadyApplied?: boolean } = await ctx.runMutation(internal.wallet.refundFunds, {
    userId: refundUserId,
    amount,
    reference: context.refundReference,
    metadata: {
      source: "matchroom_create_refund",
      matchroomId: String(matchroomId),
      originalTransactionId: context.originalPayment?._id ? String(context.originalPayment._id) : null,
      originalReference: context.originalPayment?.reference || context.createReference,
      usedFallback,
      reason,
    },
  });

  return {
    refunded: !result?.alreadyApplied,
    alreadyApplied: Boolean(result?.alreadyApplied),
    reference: context.refundReference,
    amount,
    usedFallback,
  };
}

const PLAYER_WALLET_ROUTE = "/(player)/wallet";

// User-facing reason text. Deliberately avoids the word "refund" so it does not
// read like a bank refund — funds are returned as MatchHai wallet credit.
function getBookingWalletCreditReasonText(reason: string): string {
  switch (reason) {
    case "left_before_lock":
      return "because you left the matchroom before it locked";
    case "matchroom_expired":
    case "expired":
      return "because the matchroom expired before it became final";
    case "matchroom_cancelled":
    case "cancelled":
      return "because the matchroom was cancelled";
    case "zone_rejected":
    case "zone_admin_rejected":
      return "because the venue could not confirm the booking";
    case "zone_schedule_rejected":
      return "because the proposed venue schedule was rejected";
    case "missing_matchroom":
      return "because the matchroom is no longer available";
    default:
      return "because the matchroom did not become final";
  }
}

function getBookingWalletCreditAdminReasonText(reason: string): string {
  switch (reason) {
    case "left_before_lock":
      return "because the player left before the matchroom locked";
    case "matchroom_expired":
    case "expired":
      return "because the matchroom expired before it became final";
    case "matchroom_cancelled":
    case "cancelled":
      return "because the matchroom was cancelled";
    case "zone_rejected":
    case "zone_admin_rejected":
      return "because the venue could not confirm the booking";
    case "zone_schedule_rejected":
      return "because the proposed venue schedule was rejected";
    case "missing_matchroom":
      return "because the matchroom is no longer available";
    default:
      return "because the matchroom did not become final";
  }
}

// Notifies the payer (wallet credited) and super admins (settlement visibility)
// whenever a held/captured booking amount is returned to a player's MatchHai
// wallet. Idempotent per intent + kind via deterministic dedupe keys so repeated
// release/refund attempts or Convex retries never spam.
async function notifyBookingWalletCredit(
  ctx: any,
  input: { intent: any; amount: number; kind: "released" | "refunded"; reason: string },
) {
  const { intent, amount, kind, reason } = input;
  if (!intent) return;
  const creditAmount = Math.round(Number(amount || 0));
  if (!Number.isFinite(creditAmount) || creditAmount <= 0) return;

  const intentId = String(intent._id);
  const matchroomId = intent.matchroomId as Id<"matchrooms">;
  const playerUid = intent.createdByUid as Id<"users">;
  const reasonText = getBookingWalletCreditReasonText(reason);

  const playerDedupe = `wallet.booking_credit:${intentId}:${kind}`;
  if (!(await notificationExistsByDedupeKey(ctx, playerDedupe))) {
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "wallet.booking_credit",
      toUid: playerUid,
      recipientRole: "player",
      status: "accepted",
      dedupeKey: playerDedupe,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId,
      route: PLAYER_WALLET_ROUTE,
      title: "Wallet credited",
      body: `PKR ${creditAmount} was added back to your MatchHai wallet ${reasonText}. You can use it for your next MatchHai booking.`,
      data: {
        intentId,
        matchroomId: String(matchroomId),
        amount: creditAmount,
        reason,
        kind,
        href: PLAYER_WALLET_ROUTE,
      },
    });
  }

  const superAdmins = await listSuperAdminNotificationRecipients(ctx);
  const adminRoute = `/super-admin/matchroom/${encodeURIComponent(String(matchroomId))}`;
  const adminReasonText = getBookingWalletCreditAdminReasonText(reason);
  const playerName = intent.createdByUsername || "a player";
  for (const superAdmin of superAdmins) {
    const adminDedupe = `payments.booking_credit:${intentId}:${kind}:${String(superAdmin._id)}`;
    if (await notificationExistsByDedupeKey(ctx, adminDedupe)) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "payments.booking_credit",
      toUid: superAdmin._id,
      recipientRole: "super_admin",
      status: "pending",
      dedupeKey: adminDedupe,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId,
      route: adminRoute,
      title: kind === "refunded" ? "Booking payment returned to wallet" : "Booking hold released to wallet",
      body: `PKR ${creditAmount} was returned to ${playerName}'s MatchHai wallet ${adminReasonText}.`,
      data: {
        intentId,
        matchroomId: String(matchroomId),
        playerUid: String(playerUid),
        playerName,
        amount: creditAmount,
        reason,
        reasonText: adminReasonText,
        kind,
        href: adminRoute,
      },
    });
  }
}

async function expireBookingIntentsForMatchroom(ctx: any, matchroomId: Id<"matchrooms">, reason: string) {
  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();

  const terminalStatuses = new Set(["expired", "cancelled", "rejected"]);
  const now = Date.now();
  let expiredCount = 0;
  for (const intent of intents) {
    if (terminalStatuses.has(String(intent.status || ""))) continue;
    await ctx.db.patch(intent._id, {
      status: "expired",
      updatedAt: now,
    });
    expiredCount += 1;
  }

  return { expiredCount, reason };
}

async function expirePendingMatchroomNotifications(ctx: any, matchroomId: Id<"matchrooms">, reason: string) {
  const notifications = await ctx.db
    .query("notifications")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();
  const expirableTypes = new Set(["match.join_request", "match_join_request", "match.payment_required", "match.seat_invite"]);
  const now = Date.now();
  let expiredCount = 0;
  for (const notification of notifications) {
    if (notification.status !== "pending") continue;
    if (!expirableTypes.has(String(notification.type || ""))) continue;
    await ctx.db.patch(notification._id, {
      status: "expired",
      updatedAt: now,
      data: {
        ...(notification.data || {}),
        expiredReason: reason,
      },
    });
    expiredCount += 1;
  }
  return { expiredCount };
}

async function releaseAllocatedResourcesForMatchroom(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  roomInput?: any,
) {
  const room = roomInput || await ctx.db.get(matchroomId);
  const resourceIds = Array.isArray(room?.resourceIds) ? room.resourceIds : [];
  let releasedCount = 0;
  const now = Date.now();
  for (const resourceId of resourceIds) {
    const resource = await ctx.db.get(resourceId).catch(() => null);
    if (!resource || String(resource.matchroomId || "") !== String(matchroomId)) continue;
    await reconcileResourceLegacyAssignment(ctx, {
      resourceId: resource._id,
      excludeBookingRequestId: resource.bookingRequestId ? String(resource.bookingRequestId) : null,
      excludeMatchroomId: String(matchroomId),
      now,
    });
    releasedCount += 1;
  }
  return releasedCount;
}

async function expireMatchroomForInvalidLifecycle(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  roomInput: any,
  reason: string,
) {
  const room = roomInput || await ctx.db.get(matchroomId);
  if (!room) return { changed: false, reason: "missing_room" };
  if (room.status === "cancelled") return { changed: false, reason: "already_cancelled" };
  const alreadyExpired = room.status === "expired";

  const now = Date.now();
  if (!alreadyExpired) {
    await ctx.db.patch(matchroomId, {
      status: "expired",
      isLocked: true,
      cancelReason: reason,
      resultVerification:
        room.resultVerification && room.resultVerification.status !== "resolved"
          ? {
              ...room.resultVerification,
              status: "admin_review",
              adminReviewReason: reason,
              validationError: "Matchroom expired before a valid full roster could start.",
            }
          : room.resultVerification,
      updatedAt: now,
      lifecycleDueAt: undefined,
    });
  }
  await releaseAllocatedResourcesForMatchroom(ctx, matchroomId, room);
  const linkedRequests = await ctx.db
    .query("bookingRequests")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .take(20);
  for (const request of linkedRequests) {
    if (["expired", "cancelled"].includes(String(request.status || ""))) continue;
    await ctx.db.patch(request._id, {
      status: "cancelled",
      lifecycleStatus: "matchroom_expired",
      lifecycleDueAt: undefined,
      closedReason: reason,
      updatedAt: now,
    });
    const offers = await ctx.db.query("zoneOffers")
      .withIndex("by_requestId", (q: any) => q.eq("requestId", request._id))
      .take(10);
    for (const offer of offers) {
      if (offer.status === "pending") await ctx.db.patch(offer._id, { status: "expired", updatedAt: now });
    }
    const requestResources = Array.isArray(request.allocatedResourceIds) ? request.allocatedResourceIds : [];
    for (const resourceId of requestResources) {
      await reconcileResourceLegacyAssignment(ctx, {
        resourceId,
        excludeBookingRequestId: String(request._id),
        excludeMatchroomId: String(matchroomId),
        now,
      });
    }
  }
  await expireBookingIntentsForMatchroom(ctx, matchroomId, reason);
  await expirePendingMatchroomNotifications(ctx, matchroomId, reason);
  await releaseHeldBookingIntentsForMatchroom(ctx, matchroomId, reason);
  await refundCapturedBookingIntentsForMatchroom(ctx, matchroomId, reason);
  // Team Challenge: return both captains' held funds to their wallets.
  await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
    matchroomId,
    action: "release",
    reason,
  });
  await assertMatchroomCancellationFundsSettled(ctx, matchroomId);
  if (!alreadyExpired) {
    await notifyMatchroomCancelledPlayers(ctx, room, matchroomId, reason);
  }
  return { changed: !alreadyExpired, reason, retriedSettlement: alreadyExpired };
}

async function markInvalidResultVerificationForAdminReview(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  room: any,
  reason: string,
) {
  const now = Date.now();
  const rv = room?.resultVerification || {};
  await ctx.db.patch(matchroomId, {
    resultVerification: {
      ...rv,
      status: "admin_review",
      adminReviewReason: reason,
      validationError: "This matchroom did not pass lifecycle validation for result verification.",
    },
    updatedAt: now,
    lifecycleDueAt: undefined,
  });

  // Alert super admins that this result needs manual review.
  const superAdmins = await listSuperAdminNotificationRecipients(ctx);
  for (const superAdmin of superAdmins) {
    const dedupeKey = `match.result_admin_review:${String(matchroomId)}:${String(superAdmin._id)}`;
    if (await notificationExistsByDedupeKey(ctx, dedupeKey)) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.result_admin_review",
      toUid: superAdmin._id,
      recipientRole: "super_admin",
      status: "pending",
      dedupeKey,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      matchroomId,
      route: "/super-admin",
      title: "Match needs admin review",
      body: "A match result could not be verified automatically and needs review.",
      data: { matchroomId, reason, href: "/super-admin" },
    });
  }

  return { ok: false, status: "admin_review", reason };
}

async function captureHeldBookingIntentsForMatchroom(ctx: any, matchroomId: Id<"matchrooms">) {
  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();

  let capturedCount = 0;
  for (const intent of intents) {
    if (intent.heldStatus === "held") {
      const result: any = await ctx.runMutation(internal.matchrooms.captureBookingIntentHold, {
        intentId: intent._id,
      });
      if (result?.captured) capturedCount += 1;
    }
  }

  const remainingHeldIntent = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .filter((q: any) => q.eq(q.field("heldStatus"), "held"))
    .first();
  if (remainingHeldIntent) {
    throw new Error("Booking funds remain uncaptured; match progression requires financial review.");
  }

  return { capturedCount };
}

async function maybeMarkMerchantCapturedAfterHoldCapture(ctx: any, matchroomId: Id<"matchrooms">) {
  const room = await ctx.db.get(matchroomId);
  if (!room) return null;

  const intents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .collect();
  const hasUncapturedHold = intents.some((intent: any) => intent.heldStatus === "held");
  if (hasUncapturedHold) return null;

  return await markMerchantCapturedForMatchroom(ctx, matchroomId, room);
}

async function dispatchZoneAdminRequestForFullMatchroom(
  ctx: any,
  matchroomId: Id<"matchrooms">,
  options?: { force?: boolean },
) {
  const room = await ctx.db.get(matchroomId);
  if (!room || room.locationMode !== "zone" || !room.zoneId) return null;

  const existing = await ctx.db
    .query("bookingRequests")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .first();
  if (existing) {
    // Booking request already exists — still notify the zone admin if not yet done.
    await maybeNotifyZoneAdminMatchroomFull(ctx, matchroomId, room);
    return existing._id;
  }

  const maxPlayers = Math.max(1, Number(room.maxPlayers || room.currentPlayers || 1));
  // Team Challenge rooms are "ready" when BOTH captains have paid (escrow held),
  // not when every individual seat is confirmed — so the per-seat fullness gates
  // are skipped when force=true.
  if (!options?.force) {
    if (Number(room.currentPlayers || 0) < maxPlayers) return null;

    const confirmedSlotCount = [...(room.slotsA || []), ...(room.slotsB || [])].filter((slot: any) =>
      slot?.status === "confirmed" && (slot?.uid || slot?.user?.uid),
    ).length;
    if (confirmedSlotCount < maxPlayers) return null;
  }

  const host = await resolveUserByAnyId(ctx, String(room.hostUid || ""));
  if (!host) return null;

  const now = Date.now();
  const requestId = await ctx.db.insert("bookingRequests", withBookingRequestLifecycleDueAt({}, room, {
    userId: host._id,
    gameKey: normalizeGameKey(room.game) || String(room.game || ""),
    zoneId: room.zoneId as Id<"zones">,
    userName: room.hostName || host.username || host.fullName || "Player",
    title: room.title || `${getGameLabel(room.game)} booking request`,
    description: room.description || "Full paid matchroom ready for venue allocation.",
    maxPlayers,
    format: room.format,
    seriesType: room.seriesType,
    durationHours: room.durationHours,
    selectedMaps: room.selectedMaps,
    skillLevel: room.skillLevel,
    hostSkillScore: room.hostSkillScore,
    hostSkillTier: room.hostSkillTier,
    hostSkillContext: room.hostSkillContext,
    overs: room.overs ? String(room.overs) : undefined,
    teamMode: room.teamMode,
    teamId: room.teamId,
    reservedSlots: room.reservedSlots,
    preferredDate: getZoneRequestPreferredDate(room),
    preferredTime: room.scheduledTime,
    scheduledStartAt: room.scheduledStartAt || room.startTime,
    flexibilityWindow: "Exact time",
    locationMode: "zone",
    budgetPerPlayer: Number(room.pricing?.perPlayer || 0),
    currency: room.pricing?.currency || "PKR",
    playerCount: maxPlayers,
    paymentStatus: "paid",
    paymentAmount: Number(room.pricing?.perPlayer || 0) * maxPlayers,
    paymentReservedSlots: maxPlayers,
    requestedResourceAssetType: room.requestedResourceAssetType || getDefaultResourceAssetType(room.game),
    requestedResourceSurface: room.requestedResourceSurface,
    requestedResourceTier: room.requestedResourceTier,
    selectedZoneRateKey: room.selectedZoneRateKey,
    matchroomId,
    lifecycleStatus: "zone_admin_pending",
    notes: "Auto-sent after every slot was filled and paid.",
    status: "open",
    createdAt: now,
    updatedAt: now,
  }, now));

  // Notify the zone admin that the matchroom is full and ready for confirmation.
  await maybeNotifyZoneAdminMatchroomFull(ctx, matchroomId, room);

  return requestId;
}

// Sends a ONE-TIME idempotent notification to the zone owner when a zone-linked
// matchroom becomes full. Dedupe key ensures this fires at most once per matchroom.
async function maybeNotifyZoneAdminMatchroomFull(ctx: any, matchroomId: Id<"matchrooms">, room: any) {
  if (!room?.zoneId) return;

  let zone: any = null;
  try {
    zone = await ctx.db.get(room.zoneId as Id<"zones">);
  } catch {
    zone = null;
  }
  if (!zone?.ownerUid) return;

  const dedupeKey = `zone.matchroom_full:${String(matchroomId)}`;
  if (await notificationExistsByDedupeKey(ctx, dedupeKey)) return;

  const zoneOwner = await resolveUserByAnyId(ctx, String(zone.ownerUid));
  if (!zoneOwner?._id) return;
  const route = `/zone/modules/bookings?segment=matchrooms&matchroomId=${encodeURIComponent(String(matchroomId))}`;

  await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
    type: "zone.matchroom_full",
    toUid: zoneOwner._id,
    recipientRole: "zone_admin" as const,
    status: "pending",
    dedupeKey,
    dedupePolicy: "upsert_active",
    pushPolicy: "eligible",
    matchroomId,
    route,
    title: "Matchroom is ready",
    body: `${room.title || "Matchroom"} is full and ready for zone confirmation.`,
    data: {
      matchroomId: String(matchroomId),
      matchroomTitle: room.title || null,
      game: room.game || null,
      format: room.format || null,
      zoneName: zone.venueBrandName || zone.name || null,
      branchName: room.branchName || room.walkIn?.branchName || null,
      scheduledDate: room.scheduledDate || null,
      scheduledTime: room.scheduledTime || null,
      zoneId: String(room.zoneId),
      route,
      href: route,
    },
  });
}

async function requireUserGameSkill(ctx: any, uid: string, game?: string | null) {
  const user = await resolveUserByAnyId(ctx, uid);
  if (!user) {
    throw new Error("User profile not found");
  }

  if (!isGameEnabledForUser(user, game)) {
    throw new Error(`Please enable ${getGameLabel(game)} in your profile before joining this matchroom.`);
  }

  const skill = getSkillScoreForGame(user, game);
  if (!skill || typeof skill.rating !== "number") {
    throw new Error(`Please complete your ${getGameLabel(game)} skill setup in Profile before joining this matchroom.`);
  }

  return {
    user,
    rating: Number(skill.rating),
    tier: typeof skill.tier === "string" ? skill.tier : undefined,
  };
}

async function buildRoomSkillStats(ctx: any, game: string, playerUids: string[]) {
  const uniquePlayerUids = Array.from(new Set((playerUids || []).map((uid) => String(uid)).filter(Boolean)));
  let totalSkillSum = 0;
  let ratedPlayerCount = 0;

  for (const uid of uniquePlayerUids) {
    const user = await resolveUserByAnyId(ctx, uid);
    const skill = getSkillScoreForGame(user, game);
    if (skill && typeof skill.rating === "number") {
      totalSkillSum += Number(skill.rating);
      ratedPlayerCount += 1;
    }
  }

  return {
    totalSkillSum,
    ratedPlayerCount,
    avgSkillScoreLive: ratedPlayerCount > 0 ? Math.round((totalSkillSum / ratedPlayerCount) * 100) / 100 : undefined,
  };
}

async function createPlayerRecord(
  ctx: any,
  roomGame: string,
  uid: string,
  username: string,
  joinedAt: number,
  role?: string,
) {
  const skill = await requireUserGameSkill(ctx, uid, roomGame);
  return {
    uid: String(skill.user._id),
    username,
    joinedAt,
    role,
    skillTier: skill.tier,
  };
}

function assignPlayerToTeamSlots(
  room: any,
  requesterUid: string,
  requesterUsername: string,
  role: string,
  skillTier?: string,
  targetTeam?: string | null,
  requestedSlotId?: string | null,
) {
  const slotsA = [...(room.slotsA || [])];
  const slotsB = [...(room.slotsB || [])];

  const buildFilledSlot = (slot: any) => ({
    ...slot,
    uid: requesterUid,
    user: { uid: requesterUid, username: requesterUsername, skillTier },
    status: "confirmed" as const,
    role,
  });

  const isOpen = isSelectableOpenSlot;
  const targetSide = normalizeTargetTeamSide(targetTeam);

  if (requestedSlotId) {
    const findSlotIndex = (slots: any[]) =>
      slots.findIndex((slot: any) => String(slot?.slotId || "") === String(requestedSlotId || ""));

    if (targetSide !== "B") {
      const idxA = findSlotIndex(slotsA);
      if (idxA !== -1) {
        if (!isOpen(slotsA[idxA])) {
          return { ok: false, message: "Selected slot is no longer available." };
        }
        slotsA[idxA] = buildFilledSlot(slotsA[idxA]);
        return { ok: true, slotsA, slotsB, team: "A", updateData: {} as Record<string, any> };
      }
    }

    if (targetSide !== "A") {
      const idxB = findSlotIndex(slotsB);
      if (idxB !== -1) {
        if (!isOpen(slotsB[idxB])) {
          return { ok: false, message: "Selected slot is no longer available." };
        }
        slotsB[idxB] = buildFilledSlot(slotsB[idxB]);
        return {
          ok: true,
          slotsA,
          slotsB,
          team: "B",
          updateData: room.captainUidB ? {} : { captainUidB: requesterUid },
        };
      }
    }

    if (targetSide === "A" || targetSide === "B") {
      return { ok: false, message: "Selected slot is no longer available." };
    }

    return { ok: false, message: "Selected slot was not found." };
  }

  const assignFirstOpen = (slots: any[]) => slots.findIndex((slot: any) => isOpen(slot));

  if (targetSide === "A") {
    const idxA = assignFirstOpen(slotsA);
    if (idxA === -1) {
      return { ok: false, message: "Team A has no open slots." };
    }
    slotsA[idxA] = buildFilledSlot(slotsA[idxA]);
    return { ok: true, slotsA, slotsB, team: "A", updateData: {} as Record<string, any> };
  }

  if (targetSide === "B") {
    const idxB = assignFirstOpen(slotsB);
    if (idxB === -1) {
      return { ok: false, message: "Team B has no open slots." };
    }
    slotsB[idxB] = buildFilledSlot(slotsB[idxB]);
    return {
      ok: true,
      slotsA,
      slotsB,
      team: "B",
      updateData: room.captainUidB ? {} : { captainUidB: requesterUid },
    };
  }

  const idxA = assignFirstOpen(slotsA);
  if (idxA !== -1) {
    slotsA[idxA] = buildFilledSlot(slotsA[idxA]);
    return { ok: true, slotsA, slotsB, team: "A", updateData: {} as Record<string, any> };
  }

  const idxB = assignFirstOpen(slotsB);
  if (idxB !== -1) {
    slotsB[idxB] = buildFilledSlot(slotsB[idxB]);
    return {
      ok: true,
      slotsA,
      slotsB,
      team: "B",
      updateData: room.captainUidB ? {} : { captainUidB: requesterUid },
    };
  }

  return { ok: false, message: "No available slot for this matchroom." };
}

function getAvailableCaptainUids(room: any) {
  const captainCandidates = [
    getTeamACaptainUid(room),
    room.captainUidB,
  ].filter((uid) => isCurrentRoomMember(room, String(uid || "")));
  return Array.from(new Set(captainCandidates.map((uid) => String(uid || "")).filter(Boolean)));
}

export async function buildMatchroomRosterPatch(
  ctx: any,
  room: any,
  requesterUid: string,
  requesterUsername: string,
  role: string,
  targetTeam?: string | null,
  requestedSlotId?: string | null,
) {
  const requester = await resolveUserByAnyId(ctx, requesterUid);
  if (!requester) throw new Error("Player profile not found.");
  await assertUserCanJoinRoom(ctx, requester._id, room);
  const requesterSkill = await requireUserGameSkill(ctx, requesterUid, room.game);
  const now = Date.now();
  const playerRecord = {
    uid: requesterUid,
    username: requesterUsername,
    joinedAt: now,
    role,
    skillTier: requesterSkill.tier,
  };

  const nextPlayers = [...(room.players || []), playerRecord];
  const nextPlayerUids = [...(room.playerUids || []), requesterUid];
  const slotAssignment = assignPlayerToTeamSlots(
    room,
    requesterUid,
    requesterUsername,
    role,
    requesterSkill.tier,
    targetTeam,
    requestedSlotId,
  );

  if (!slotAssignment.ok) {
    throw new Error(slotAssignment.message);
  }

  const skillStats = await buildRoomSkillStats(ctx, room.game, nextPlayerUids);
  const currentPlayers = nextPlayers.length;
  const willBeFull = currentPlayers >= room.maxPlayers;
  const patch = withLifecycleDueAt(room, {
    players: nextPlayers,
    playerUids: nextPlayerUids,
    currentPlayers,
    slotsA: slotAssignment.slotsA,
    slotsB: slotAssignment.slotsB,
    updatedAt: now,
    totalSkillSum: skillStats.totalSkillSum,
    ratedPlayerCount: skillStats.ratedPlayerCount,
    avgSkillScoreLive: skillStats.avgSkillScoreLive,
    ...slotAssignment.updateData,
    ...(willBeFull
      ? { status: "locked" as const, isLocked: true, lockedAt: now }
      : {}),
  }, now);

  return {
    willBeFull,
    playerRecord,
    requesterSkill,
    patch,
  };
}

async function addUserToMatchroomChatroom(ctx: any, matchroomId: Id<"matchrooms">, userUid: string, now: number) {
  const chatrooms = await ctx.db
    .query("chatrooms")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId))
    .take(1);
  if (!chatrooms.length) {
    return;
  }

  const chat = chatrooms[0];
  const participantUids = [...(chat.participantUids || [])];
  if (!participantUids.includes(userUid)) {
    participantUids.push(userUid);
    await ctx.db.patch(chat._id, { participantUids, updatedAt: now });
  }

  const member = await ctx.db
    .query("chatroomMembers")
    .withIndex("by_chatroomId_and_userId", (q: any) =>
      q.eq("chatroomId", chat._id).eq("userId", userUid)
    )
    .unique();
  if (!member) {
    await ctx.db.insert("chatroomMembers", {
      chatroomId: chat._id,
      userId: userUid,
      joinedAt: now,
      lastReadAt: now,
      unreadCount: 0,
      updatedAt: now,
    });
  }
}

function getSlotListForTeam(room: any, side: "A" | "B") {
  return side === "A" ? [...(room.slotsA || [])] : [...(room.slotsB || [])];
}

function normalizeTargetTeamSide(targetTeam?: string | null): "A" | "B" | null {
  const normalizedTargetTeam = String(targetTeam || "").trim().toUpperCase();
  if (normalizedTargetTeam === "TEAM A" || normalizedTargetTeam === "A") return "A";
  if (normalizedTargetTeam === "TEAM B" || normalizedTargetTeam === "B") return "B";
  return null;
}

function isSelectableOpenSlot(slot: any) {
  const status = String(slot?.status || "open").toLowerCase();
  return (
    !slot?.uid &&
    !slot?.user?.uid &&
    !slot?.reservedForUid &&
    !slot?.reservedFor?.uid &&
    (status === "open" || status === "available")
  );
}

function getOpenSlotSelection(room: any, targetTeam?: string | null, requestedSlotId?: string | null) {
  const targetSide = normalizeTargetTeamSide(targetTeam);
  const slotsA = getSlotListForTeam(room, "A");
  const slotsB = getSlotListForTeam(room, "B");

  const findOpenBySlotId = (slots: any[], side: "A" | "B") => {
    const index = slots.findIndex((slot: any) =>
      String(slot?.slotId || "") === String(requestedSlotId || "") && isSelectableOpenSlot(slot)
    );
    if (index === -1) {
      return null;
    }
    return {
      side,
      slotId: String(slots[index].slotId),
      selectedSlots: [index],
    };
  };

  if (requestedSlotId) {
    if (targetSide === "A") return findOpenBySlotId(slotsA, "A");
    if (targetSide === "B") return findOpenBySlotId(slotsB, "B");
    return findOpenBySlotId(slotsA, "A") || findOpenBySlotId(slotsB, "B");
  }

  const firstOpenIndex = (slots: any[]) => slots.findIndex(isSelectableOpenSlot);

  if (targetSide === "A") {
    const index = firstOpenIndex(slotsA);
    return index === -1 ? null : { side: "A" as const, slotId: String(slotsA[index].slotId), selectedSlots: [index] };
  }

  if (targetSide === "B") {
    const index = firstOpenIndex(slotsB);
    return index === -1 ? null : { side: "B" as const, slotId: String(slotsB[index].slotId), selectedSlots: [index] };
  }

  const indexA = firstOpenIndex(slotsA);
  if (indexA !== -1) {
    return { side: "A" as const, slotId: String(slotsA[indexA].slotId), selectedSlots: [indexA] };
  }

  const indexB = firstOpenIndex(slotsB);
  if (indexB !== -1) {
    return { side: "B" as const, slotId: String(slotsB[indexB].slotId), selectedSlots: [indexB] };
  }

  return null;
}

async function createSingleSeatBookingIntent(ctx: any, args: {
  room: any;
  createdByUid: Id<"users">;
  createdByUsername: string;
  role: string;
  targetTeam?: string | null;
  requestedSlotId?: string | null;
  source: "direct_join" | "captain_approved_join" | "captain_invite";
  sourceNotificationId?: Id<"notifications">;
}) {
  const selection = getOpenSlotSelection(args.room, args.targetTeam, args.requestedSlotId);
  if (!selection) {
    throw new Error("Selected slot is no longer available.");
  }

  await assertNoParticipantTimeConflict(ctx, {
    userIds: [String(args.createdByUid)],
    scheduledStartAt: args.room.scheduledStartAt || args.room.startTime || null,
    durationMinutes: args.room.durationMinutes || 60,
    excludeMatchroomId: String(args.room._id),
    message: "You already have a matchroom or booking request scheduled at this time.",
  });

  const existingIntents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_createdByUid_matchroomId", (q: any) =>
      q.eq("createdByUid", args.createdByUid).eq("matchroomId", args.room._id)
    )
    .order("desc")
    .take(65);
  if (existingIntents.length > 64) {
    throw new Error("Too many existing seat requests to safely retry. Contact support before creating another request.");
  }

  const now = Date.now();
  const expiresAt = getPaymentIntentExpiryOrThrow(
    args.room,
    PAYMENT_INTENT_TTL_MS,
    "Payment intent",
    now,
  );
  const duplicate = existingIntents.find((intent: any) =>
    String(intent.matchroomId) === String(args.room._id)
    && intent.paymentStatus !== "paid"
    && ["pending_approvals", "approved", "approved_pending_payment"].includes(String(intent.status))
    && (intent.selectedSlotIds || []).includes(selection.slotId)
  );

  if (duplicate) {
    const patch: Record<string, any> = {
      updatedAt: now,
      sourceNotificationId: args.sourceNotificationId || duplicate.sourceNotificationId,
      expiresAt,
    };

    if (duplicate.status === "pending_approvals" || duplicate.status === "approved") {
      patch.status = "approved_pending_payment";
      patch.pricing = {
        totalCost: Number(args.room.pricing?.perPlayer || 0),
        perPlayerCost: Number(args.room.pricing?.perPlayer || 0),
        currency: String(args.room.pricing?.currency || "PKR"),
      };
    }

    await ctx.db.patch(duplicate._id, patch);
    return duplicate._id;
  }

  return await ctx.db.insert("bookingIntents", {
    matchroomId: args.room._id,
    createdByUid: args.createdByUid,
    createdByUsername: args.createdByUsername,
    side: selection.side,
    selectedSlots: selection.selectedSlots,
    selectedSlotIds: [selection.slotId],
    role: args.role,
    source: args.source,
    sourceNotificationId: args.sourceNotificationId,
    status: "approved_pending_payment",
    pricing: {
      totalCost: Number(args.room.pricing?.perPlayer || 0),
      perPlayerCost: Number(args.room.pricing?.perPlayer || 0),
      currency: String(args.room.pricing?.currency || "PKR"),
    },
    game: args.room.game,
    paymentStatus: "unpaid",
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });
}

async function createPendingApprovalBookingIntent(ctx: any, args: {
  room: any;
  createdByUid: Id<"users">;
  createdByUsername: string;
  role: string;
  targetTeam?: string | null;
  requestedSlotId?: string | null;
  sourceNotificationId?: Id<"notifications">;
  expiresAt: number;
}) {
  const selection = getOpenSlotSelection(args.room, args.targetTeam, args.requestedSlotId);
  if (!selection) {
    throw new Error("Selected slot is no longer available.");
  }

  await assertNoParticipantTimeConflict(ctx, {
    userIds: [String(args.createdByUid)],
    scheduledStartAt: args.room.scheduledStartAt || args.room.startTime || null,
    durationMinutes: args.room.durationMinutes || 60,
    excludeMatchroomId: String(args.room._id),
    message: "You already have a matchroom or booking request scheduled at this time.",
  });

  const existingIntents = await ctx.db
    .query("bookingIntents")
    .withIndex("by_createdByUid_matchroomId", (q: any) =>
      q.eq("createdByUid", args.createdByUid).eq("matchroomId", args.room._id)
    )
    .order("desc")
    .take(65);
  if (existingIntents.length > 64) {
    throw new Error("Too many existing seat requests to safely retry. Contact support before creating another request.");
  }

  const now = Date.now();
  const duplicate = existingIntents.find((intent: any) =>
    String(intent.matchroomId) === String(args.room._id)
    && intent.paymentStatus !== "paid"
    && intent.status !== "cancelled"
    && intent.status !== "expired"
    && (intent.selectedSlotIds || []).includes(selection.slotId)
  );

  if (duplicate) {
    await ctx.db.patch(duplicate._id, {
      status: duplicate.status === "approved_pending_payment" ? duplicate.status : "pending_approvals",
      updatedAt: now,
      sourceNotificationId: args.sourceNotificationId || duplicate.sourceNotificationId,
      expiresAt: args.expiresAt,
    });
    return duplicate._id;
  }

  return await ctx.db.insert("bookingIntents", {
    matchroomId: args.room._id,
    createdByUid: args.createdByUid,
    createdByUsername: args.createdByUsername,
    side: selection.side,
    selectedSlots: selection.selectedSlots,
    selectedSlotIds: [selection.slotId],
    role: args.role,
    source: "direct_join",
    sourceNotificationId: args.sourceNotificationId,
    status: "pending_approvals",
    pricing: {
      totalCost: Number(args.room.pricing?.perPlayer || 0),
      perPlayerCost: Number(args.room.pricing?.perPlayer || 0),
      currency: String(args.room.pricing?.currency || "PKR"),
    },
    game: args.room.game,
    paymentStatus: "unpaid",
    expiresAt: args.expiresAt,
    createdAt: now,
    updatedAt: now,
  });
}

function isMatchJoinRequestNotification(notification: any) {
  return MATCH_JOIN_REQUEST_TYPES.has(String(notification?.type || ""));
}

function getMatchJoinRequesterUid(notification: any) {
  const data = notification?.data as any;
  return String(notification?.fromUid || data?.requesterUid || "");
}

// Resource guard, not an eligibility/captain policy. Refuse excess history rather
// than partially accept approvals or commit a hold with incomplete cleanup.
const MAX_MATCH_JOIN_REQUEST_NOTIFICATIONS = 512;

async function readRelatedJoinRequests(
  ctx: MutationCtx,
  matchroomId: Id<"matchrooms">,
  requesterUid: Id<"users">,
  pendingOnly: boolean,
) {
  const notifications: Doc<"notifications">[] = [];
  for (const type of MATCH_JOIN_REQUEST_TYPES) {
    const direct = await ctx.db.query("notifications")
      .withIndex("by_matchroomId_type_fromUid_status", (q) => {
        const scoped = q.eq("matchroomId", matchroomId).eq("type", type).eq("fromUid", requesterUid);
        return pendingOnly ? scoped.eq("status", "pending") : scoped;
      }).take(MAX_MATCH_JOIN_REQUEST_NOTIFICATIONS - notifications.length + 1);
    notifications.push(...direct);
    if (notifications.length > MAX_MATCH_JOIN_REQUEST_NOTIFICATIONS) throw new Error("Join request notification history requires review.");
    // Legacy rows omit fromUid. A present fromUid always wins over data hints,
    // matching getMatchJoinRequesterUid and preventing cross-requester updates.
    const legacy = await ctx.db.query("notifications")
      .withIndex("by_matchroomId_type_fromUid_requesterUid_status", (q) => {
        const scoped = q.eq("matchroomId", matchroomId).eq("type", type).eq("fromUid", undefined).eq("data.requesterUid", String(requesterUid));
        return pendingOnly ? scoped.eq("status", "pending") : scoped;
      }).take(MAX_MATCH_JOIN_REQUEST_NOTIFICATIONS - notifications.length + 1);
    notifications.push(...legacy);
    if (notifications.length > MAX_MATCH_JOIN_REQUEST_NOTIFICATIONS) throw new Error("Join request notification history requires review.");
  }
  return notifications;
}

function compareCreationOrder(a: { _creationTime: number; _id: string }, b: { _creationTime: number; _id: string }) {
  return a._creationTime - b._creationTime || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);
}

async function latestRetryBookingIntent(ctx: Pick<QueryCtx, "db">, userId: Id<"users">, roomId: Id<"matchrooms">) {
  // Match the existing unpaid/not-cancelled/not-expired predicate exactly,
  // including its confirmed/rejected compatibility cases. Do not reinterpret
  // eligibility here; payment entrypoints retain their own state checks.
  const statuses = ["pending_approvals", "approved", "approved_pending_payment", "confirmed", "rejected"] as const;
  const candidates = await Promise.all(statuses.map(async (status) => {
    const latest = await ctx.db.query("bookingIntents")
      .withIndex("by_creator_room_payment_status_createdAt", (q) => q.eq("createdByUid", userId).eq("matchroomId", roomId)
        .eq("paymentStatus", "unpaid").eq("status", status)).order("desc").first();
    if (!latest) return null;
    if (!Number.isFinite(latest.createdAt)) throw new Error("Booking intent history requires review.");
    // Old stable sorting kept the earliest database creation when explicit
    // createdAt values tied. Descending latest alone would reverse that choice.
    return await ctx.db.query("bookingIntents")
      .withIndex("by_creator_room_payment_status_createdAt", (q) => q.eq("createdByUid", userId).eq("matchroomId", roomId)
        .eq("paymentStatus", "unpaid").eq("status", status).eq("createdAt", latest.createdAt)).order("asc").first();
  }));
  return candidates.filter((row): row is Doc<"bookingIntents"> => row !== null)
    .sort((a, b) => b.createdAt - a.createdAt || compareCreationOrder(a, b))[0] ?? null;
}

async function closePendingJoinRequestsForJoinedUser(
  ctx: MutationCtx,
  matchroomId: Id<"matchrooms">,
  joinedUid: Id<"users">,
  now: number,
) {
  const notifications = await readRelatedJoinRequests(ctx, matchroomId, joinedUid, true);

  for (const notification of notifications) {
    if (
      isMatchJoinRequestNotification(notification) &&
      notification.status === "pending" &&
      getMatchJoinRequesterUid(notification) === joinedUid
    ) {
      await ctx.db.patch(notification._id, {
        status: "accepted",
        updatedAt: now,
      });
    }
  }
}

// ============================================
// QUERIES
// ============================================

// Get matchroom by ID
// Non-throwing access check for matchroom check-in details (QR + match code).
// Authorized: host, either captain, any joined participant (playerUids or slots),
// the owning zone's admin, and super admins. Everyone else is an "outsider".
function addIdentityValue(values: Set<string>, value: unknown) {
  const normalized = String(value || "").trim();
  if (!normalized) return;
  values.add(normalized);
  if (normalized.includes("|")) {
    const suffix = normalized.split("|").pop();
    if (suffix) values.add(suffix);
  }
}

function getViewerIdentityValues(actor: any, viewer: any) {
  const values = new Set<string>();
  addIdentityValue(values, viewer?._id);
  addIdentityValue(values, viewer?.authId);
  addIdentityValue(values, actor?.identity?.tokenIdentifier);
  addIdentityValue(values, actor?.identity?.subject);
  addIdentityValue(values, actor?.authUser?.userId);
  addIdentityValue(values, actor?.authUser?.id);
  addIdentityValue(values, actor?.authUser?._id);
  for (const candidate of actor?.candidateAuthIds || []) {
    addIdentityValue(values, candidate);
  }
  return values;
}

function matchesViewerIdentity(values: Set<string>, candidate: unknown) {
  const normalized = String(candidate || "").trim();
  if (!normalized) return false;
  if (values.has(normalized)) return true;
  if (normalized.includes("|")) {
    const suffix = normalized.split("|").pop();
    return Boolean(suffix && values.has(suffix));
  }
  return false;
}

async function resolveCheckInAccess(ctx: any, room: any, actorOverride?: any): Promise<boolean> {
  try {
    const actor = actorOverride ?? await getCurrentUser(ctx);
    const viewer = actor.user;
    if (!viewer) return false;
    const viewerValues = getViewerIdentityValues(actor, viewer);

    if (matchesViewerIdentity(viewerValues, room.hostUid)) return true;
    if (matchesViewerIdentity(viewerValues, room.captainUidA)) return true;
    if (matchesViewerIdentity(viewerValues, room.captainUidB)) return true;
    if (
      Array.isArray(room.playerUids) &&
      room.playerUids.some((uid: any) => matchesViewerIdentity(viewerValues, uid))
    ) {
      return true;
    }

    const slotUids = [...(room.slotsA || []), ...(room.slotsB || [])]
      .map((slot: any) => slot?.user?._id || slot?.user?.uid || slot?.uid)
      .filter(Boolean)
      .map(String);
    if (slotUids.some((uid: any) => matchesViewerIdentity(viewerValues, uid))) return true;

    if (isSuperAdminProfile(viewer, actor.authUser?.email || actor.identity?.email)) {
      return true;
    }

    if (room.zoneId) {
      const zone = await ctx.db.get(room.zoneId as Id<"zones">);
      if (zone && matchesViewerIdentity(viewerValues, zone.ownerUid)) return true;
    }

    return false;
  } catch {
    return false;
  }
}

function isTerminalMatchroomStatus(status: any): boolean {
  return (
    status === "completed" || status === "expired" || status === "cancelled"
  );
}

// Whether a non-member viewer is still allowed to *see* a private/invite-only
// room: assigned team-challenge members and users holding a pending matchroom
// invite. True outsiders get nothing (the room resolves to "unavailable").
async function viewerMayViewPrivateMatchroom(
  ctx: any,
  room: any,
  actorOverride?: any,
): Promise<boolean> {
  try {
    const actor = actorOverride ?? await getCurrentUser(ctx);
    const viewer = actor.user;
    if (!viewer) return false;
    const viewerValues = getViewerIdentityValues(actor, viewer);

    if (
      Array.isArray(room.assignedTeamMembers) &&
      room.assignedTeamMembers.some(
        (m: any) => matchesViewerIdentity(viewerValues, m?.uid),
      )
    ) {
      return true;
    }

    const invites = await ctx.db
      .query("notifications")
      .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", room._id))
      .collect();
    return invites.some(
      (n: any) =>
        matchesViewerIdentity(viewerValues, n?.toUid) &&
        String(n?.type || "").startsWith("match.") &&
        n?.status === "pending",
    );
  } catch {
    return false;
  }
}

// Public-safe matchroom projection. Allow-listed fields only: never payment/
// payout/settlement references, GPS coordinates, internal UIDs, result votes,
// cancellation notes, idempotency keys, or the check-in `matchCode`.
function buildPublicMatchroomView(room: any): any {
  const sanitizedPlayers = Array.isArray(room.players)
    ? room.players.map((p: any) => ({
        uid: "",
        username: String(p?.username || ""),
        joinedAt: p?.joinedAt ?? null,
        role: p?.role,
        skillTier: p?.skillTier,
      }))
    : [];
  const playerNameByUid = new Map<string, any>();
  if (Array.isArray(room.players)) {
    for (const player of room.players) {
      const uid = String(player?.uid || "").trim();
      if (uid) playerNameByUid.set(uid, player);
    }
  }
  const isWalkIn = isWalkInMatchroom(room);
  const sanitizePublicSlot = (slot: any) => {
    const slotUid = getSlotUserUid(slot);
    const player = slotUid ? playerNameByUid.get(slotUid) : null;
    const hasPlayer = Boolean(slotUid);
    const rawStatus = String(slot?.status || (hasPlayer ? "confirmed" : "open")).toLowerCase();
    const safeSlot: any = {
      slotId: String(slot?.slotId || ""),
      status: hasPlayer
        ? "confirmed"
        : rawStatus === "reserved"
          ? "reserved"
          : "open",
      role: slot?.role || (hasPlayer ? player?.role : "Player"),
    };
    if (hasPlayer) {
      const publicSlotUid = `public:${String(slot?.slotId || slotUid || "slot")}`;
      safeSlot.uid = publicSlotUid;
      safeSlot.user = {
        uid: publicSlotUid,
        username: String(slot?.user?.username || player?.username || "Player"),
        skillTier: slot?.user?.skillTier || player?.skillTier,
      };
    }
    return safeSlot;
  };
  const walkInBranchName = String(room.walkIn?.branchName || room.branchName || "").trim();
  const locationRaw = String(room.location || "").trim();
  const publicLocation =
    isWalkIn && (!locationRaw || locationRaw === "Zone Venue")
      ? walkInBranchName || locationRaw || "Zone Venue"
      : room.location;
  return {
    id: room._id,
    _id: room._id,
    title: room.title,
    description: room.description,
    game: room.game,
    status: room.status,
    format: room.format,
    seriesType: room.seriesType ?? null,
    selectedMaps: room.selectedMaps,
    skillLevel: room.skillLevel,
    teamMode: room.teamMode,
    teamName: room.teamName ?? null,
    maxPlayers: room.maxPlayers,
    currentPlayers: room.currentPlayers,
    players: sanitizedPlayers,
    // Internal identifiers, raw slots, GPS, and all payment/payout/settlement
    // fields are intentionally omitted for non-members.
    playerUids: [],
    slotsA: isWalkIn ? (room.slotsA || []).map(sanitizePublicSlot) : [],
    slotsB: isWalkIn ? (room.slotsB || []).map(sanitizePublicSlot) : [],
    location: publicLocation,
    locationMode: room.locationMode,
    broadcastAreas: room.broadcastAreas,
    scheduledDate: room.scheduledDate,
    scheduledTime: room.scheduledTime,
    scheduledStartAt: room.scheduledStartAt,
    startTime: room.startTime,
    lockAt: room.lockAt,
    expiresAt: room.expiresAt,
    durationMinutes: room.durationMinutes,
    durationHours: room.durationHours,
    pricing: room.pricing,
    hostName: room.hostName,
    hostUid: "",
    isPrivate: Boolean(room.isPrivate),
    isLocked: Boolean(room.isLocked),
    bookingSource: isWalkIn ? "walkin" : undefined,
    skipBookingRequest: isWalkIn ? Boolean(room.skipBookingRequest) : undefined,
    zoneAdminApproved: isWalkIn ? Boolean(room.zoneAdminApproved) : undefined,
    walkIn: isWalkIn
      ? {
          branchName: walkInBranchName || null,
          paymentMode: room.walkIn?.paymentMode || null,
          seatCount: room.walkIn?.seatCount ?? room.maxPlayers ?? null,
          bookedSeatCount: room.walkIn?.bookedSeatCount ?? room.currentPlayers ?? null,
          knownPlayerCount: room.walkIn?.knownPlayerCount ?? sanitizedPlayers.length,
          unknownSeatCount: room.walkIn?.unknownSeatCount ?? null,
        }
      : null,
    createdAt: room.createdAt,
    canViewCheckIn: false,
    matchCode: null,
    accessLevel: "public",
  };
}

// Decide the shape a viewer receives. Authorized actors (host / either captain /
// joined participant / owning zone admin / super admin) get the full document;
// outsiders get the public-safe projection. Private rooms resolve to `null`
// (unavailable) for true outsiders so direct links/codes respect privacy.
async function projectMatchroomForViewer(
  ctx: any,
  room: any,
  actorOverride?: any,
): Promise<any | null> {
  const viewerContext = actorOverride || await getCurrentUser(ctx);
  const authorized = await resolveCheckInAccess(ctx, room, viewerContext);
  if (!authorized && viewerContext.user) {
    const host = await resolveUserByAnyId(ctx, String(room?.hostUid || ""));
    if (host && await isEitherUserBlocked(ctx, viewerContext.user._id, host._id)) {
      return null;
    }
  }
  if (!authorized) {
    if (room.isPrivate) {
      const mayView = await viewerMayViewPrivateMatchroom(ctx, room, actorOverride);
      if (!mayView) return null;
    }
    return buildPublicMatchroomView(room);
  }
  const result: any = {
    ...room,
    id: room._id,
    canViewCheckIn: true,
    accessLevel: "full",
  };
  if (viewerContext.user) {
    const viewerUid = String(viewerContext.user._id);
    const now = Date.now();
    if (!isLeaveLocked(room, now)) {
      const intents = await ctx.db
        .query("bookingIntents")
        .withIndex("by_createdByUid_matchroomId", (q: any) =>
          q.eq("createdByUid", viewerContext.user._id).eq("matchroomId", room._id),
        )
        .take(20);
      const held = intents.filter((intent: any) => intent.heldStatus === "held" && intent.heldReference);
      const contribution = held.reduce((sum: number, intent: any) =>
        sum + Number(intent.heldAmount || intent.pricing?.totalCost || 0), 0);
      const charge = held.reduce((sum: number, intent: any) => {
        const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
        return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 0.1) : 0);
      }, 0);
      if (contribution > 0) {
        result.leaveSettlementQuote = {
          playerUid: viewerUid,
          contribution,
          cancellationCharge: charge,
          returnedAmount: contribution - charge,
          currency: held[0]?.pricing?.currency || "PKR",
        };
      }
    }
  }
  // Never expose an active check-in code once the room is finished/cancelled.
  if (isTerminalMatchroomStatus(room.status)) {
    result.matchCode = null;
  }
  return result;
}

async function requireRequestedMatchroomIdentity(ctx: any, requestedUid: string) {
  const actor = await requireCurrentUser(ctx);
  const viewerValues = getViewerIdentityValues(actor, actor.user);
  if (!matchesViewerIdentity(viewerValues, requestedUid)) {
    throw new Error("Not authorized to access another user's matchrooms.");
  }
  return String(requestedUid);
}

async function projectMatchroomListForViewer(ctx: any, rooms: any[]) {
  const actor = await getCurrentUser(ctx);
  const projected = await Promise.all(rooms.map((room) => projectMatchroomForViewer(ctx, room, actor)));
  return projected.filter((room): room is any => room !== null);
}

export const getById = query({
  args: { matchroomId: v.string() },
  handler: async (ctx, args) => {
    try {
      const id = args.matchroomId as Id<"matchrooms">;
      const room = await ctx.db.get(id);
      if (room) {
        return await projectMatchroomForViewer(ctx, room);
      }
    } catch {
      // Not a valid Convex ID
    }
    return null;
  },
});

// Get matchroom by matchCode (fallback lookup). Uses the same viewer-scoped
// projection so a guessed/known code never returns the raw document or echoes
// the check-in code back to a non-member.
export const getByMatchCode = query({
  args: { matchCode: v.string() },
  handler: async (ctx, args): Promise<any> => {
    const room = await ctx.db
      .query("matchrooms")
      .withIndex("by_matchCode", (q: any) => q.eq("matchCode", args.matchCode))
      .unique();
    if (room) {
      return await projectMatchroomForViewer(ctx, room);
    }
    return null;
  },
});

// List matchrooms (with optional filters)
export const list = query({
  args: {
    game: v.optional(v.string()),
    status: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    let matchrooms;

    if (args.status) {
      matchrooms = await ctx.db
        .query("matchrooms")
        .withIndex("by_status", (q) => q.eq("status", args.status as any))
        .order("desc")
        .take(args.limit || 50);
    } else {
      matchrooms = await ctx.db
        .query("matchrooms")
        .withIndex("by_createdAt")
        .order("desc")
        .take(args.limit || 50);
    }

    let filtered = matchrooms.filter((m) => !isRoomExpired(m));

    if (args.game) {
      filtered = filtered.filter((m) => m.game === args.game);
    }

    return await projectMatchroomListForViewer(ctx, filtered);
  },
});

// List open matchrooms
export const listOpen = query({
  args: {
    game: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const matchrooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_status", (q) => q.eq("status", "open"))
      .order("desc")
      .take(args.limit || 50);

    let filtered = matchrooms.filter((m) => !isRoomExpired(m));

    if (args.game) {
      filtered = filtered.filter((m) => m.game === args.game);
    }

    return await projectMatchroomListForViewer(ctx, filtered);
  },
});

// List matchrooms by host
export const listByHost = query({
  args: { hostUid: v.string() },
  handler: async (ctx, args) => {
    const matchrooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_hostUid", (q) => q.eq("hostUid", args.hostUid))
      .order("desc")
      .collect();

    return await projectMatchroomListForViewer(ctx, matchrooms.filter((m) => !isRoomExpired(m)));
  },
});

// ─── Player-scoped matchroom membership (matchroomMembers join table) ───
// Reconcile member rows to the room's current playerUids. Called after every
// membership-changing write so user-scoped lists are correct & scalable instead
// of scanning the global newest-200 rooms.
// Rooms a user is in, via the member index, defensively filtered against the
// live playerUids so a stale member row can never surface a wrong room.
async function getRoomsForUserViaMembers(ctx: any, uid: string) {
  const memberRows = await ctx.db
    .query("matchroomMembers")
    .withIndex("by_uid", (q: any) => q.eq("uid", String(uid)))
    .collect();
  const rooms: any[] = [];
  const seen = new Set<string>();
  for (const row of memberRows) {
    const key = String(row.matchroomId);
    if (seen.has(key)) continue;
    seen.add(key);
    const room = await ctx.db.get(row.matchroomId);
    if (
      room &&
      Array.isArray(room.playerUids) &&
      room.playerUids.map(String).includes(String(uid))
    ) {
      rooms.push(room);
    }
  }
  return rooms;
}

type UserScheduleTab = "upcoming" | "waiting" | "history";

function isUserConfirmedForSchedule(room: any, uid: string) {
  if (String(room?.hostUid || "") === String(uid)) return true;
  if ((room?.playerUids || []).map(String).includes(String(uid))) return true;
  return getAllMatchroomSlots(room).some((slot: any) => {
    const slotUid = String(slot?.uid || slot?.user?.uid || "");
    return slotUid === String(uid) && String(slot?.status || "").toLowerCase() === "confirmed";
  });
}

function getScheduleStatus(room: any, uid: string, now: number) {
  const roomStatus = String(room?.status || "").toLowerCase();
  const startMs = getScheduleRoomStartMs(room);
  if (roomStatus === "cancelled") {
    return { tab: "history" as UserScheduleTab, status: "Cancelled", reason: "Lobby was cancelled.", tone: "danger" };
  }
  if (roomStatus === "expired") {
    return { tab: "history" as UserScheduleTab, status: "Expired", reason: "Lobby expired before it was played.", tone: "danger" };
  }
  if (roomStatus === "completed") {
    return { tab: "history" as UserScheduleTab, status: "Completed", reason: "Match completed.", tone: "success" };
  }
  if (startMs !== null && startMs < now - 15 * 60 * 1000) {
    return { tab: "history" as UserScheduleTab, status: "Past", reason: "Match time has passed.", tone: "neutral" };
  }
  if (String(room?.paymentStatus || "unpaid") !== "paid" && Number(room?.paymentAmount || 0) > 0) {
    return { tab: "waiting" as UserScheduleTab, status: "Pending Payment", reason: "Payment is still pending.", tone: "warning" };
  }
  if (!isUserConfirmedForSchedule(room, uid)) {
    return { tab: "waiting" as UserScheduleTab, status: "Pending Approval", reason: "Your slot is not confirmed yet.", tone: "warning" };
  }
  if (!isRosterFull(room)) {
    return { tab: "waiting" as UserScheduleTab, status: "Waiting Lobby", reason: "Lobby is waiting for all players.", tone: "warning" };
  }
  const isZoneRoom = Boolean(room?.zoneId || room?.confirmedZoneId) || room?.locationMode === "zone";
  if (isZoneRoom && room?.zoneAdminApproved !== true) {
    return { tab: "waiting" as UserScheduleTab, status: "Waiting Venue", reason: "Venue admin approval is pending.", tone: "warning" };
  }
  const broadcastStatus = String(room?.broadcastRequestStatus || "");
  if (["waiting_for_fill", "waiting_for_zones"].includes(broadcastStatus)) {
    return { tab: "waiting" as UserScheduleTab, status: "Waiting Broadcast", reason: "Broadcast venue confirmation is pending.", tone: "warning" };
  }
  return { tab: "upcoming" as UserScheduleTab, status: "Confirmed", reason: "Lobby is confirmed and ready.", tone: "success" };
}

function matchesUserScheduleFilters(room: any, derived: any, filters?: any) {
  if (!filters) return true;
  const searchText = String(filters.searchText || "").trim().toLowerCase();
  if (searchText) {
    const haystack = [
      room?.title,
      room?.game,
      room?.location,
      room?.scheduledDate,
      room?.scheduledTime,
      derived?.status,
      derived?.reason,
    ].filter(Boolean).join(" ").toLowerCase();
    if (!haystack.includes(searchText)) return false;
  }
  const game = String(filters.game || "all").toLowerCase();
  if (game && game !== "all" && String(room?.game || "").toLowerCase() !== game) return false;
  const venue = String(filters.venue || "all").toLowerCase();
  if (venue && venue !== "all") {
    const isZoneRoom = Boolean(room?.zoneId || room?.confirmedZoneId) || room?.locationMode === "zone";
    if (venue === "zone" && !isZoneRoom) return false;
    if (venue === "broadcast" && isZoneRoom) return false;
  }
  const paymentStatus = String(filters.paymentStatus || "all").toLowerCase();
  if (paymentStatus && paymentStatus !== "all") {
    const roomPayment = String(room?.paymentStatus || "unpaid").toLowerCase();
    if (paymentStatus === "paid" && roomPayment !== "paid") return false;
    if (paymentStatus === "unpaid" && roomPayment === "paid") return false;
  }
  const statusGroup = String(filters.statusGroup || "all").toLowerCase();
  if (statusGroup && statusGroup !== "all") {
    const status = String(derived?.status || "").toLowerCase();
    if (statusGroup === "upcoming" && status !== "confirmed") return false;
    if (statusGroup === "needs_action" && !["pending payment", "pending approval", "waiting lobby", "waiting venue", "waiting broadcast"].includes(status)) return false;
    if (statusGroup === "completed" && status !== "completed") return false;
    if (statusGroup === "cancelled" && !["cancelled", "expired"].includes(status)) return false;
  }
  const dateRange = String(filters.dateRange || "all").toLowerCase();
  if (dateRange && dateRange !== "all") {
    const startMs = getScheduleRoomStartMs(room);
    if (!startMs) return false;
    const start = new Date(startMs);
    const now = new Date();
    const sameDay =
      start.getFullYear() === now.getFullYear() &&
      start.getMonth() === now.getMonth() &&
      start.getDate() === now.getDate();
    if (dateRange === "today" && !sameDay) return false;
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const isTomorrow =
      start.getFullYear() === tomorrow.getFullYear() &&
      start.getMonth() === tomorrow.getMonth() &&
      start.getDate() === tomorrow.getDate();
    if (dateRange === "tomorrow" && !isTomorrow) return false;
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 7);
    if (dateRange === "week" && (start < now || start > weekEnd)) return false;
  }
  return true;
}

async function getUserScheduleCandidateRooms(ctx: any, uid: string) {
  const hostedRooms = await ctx.db
    .query("matchrooms")
    .withIndex("by_hostUid", (q: any) => q.eq("hostUid", uid))
    .order("desc")
    .collect();
  const memberRooms = await getRoomsForUserViaMembers(ctx, uid);
  const byId = new Map<string, any>();
  [...hostedRooms, ...memberRooms].forEach((room) => {
    if (room?._id) byId.set(String(room._id), room);
  });
  return Array.from(byId.values());
}

export const listForUserSchedule = query({
  args: {
    uid: v.string(),
    tab: v.union(v.literal("upcoming"), v.literal("waiting"), v.literal("history")),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    filters: v.optional(v.object({
      game: v.optional(v.string()),
      dateRange: v.optional(v.string()),
      venue: v.optional(v.string()),
      paymentStatus: v.optional(v.string()),
      searchText: v.optional(v.string()),
      statusGroup: v.optional(v.string()),
    })),
  },
  handler: async (ctx, args) => {
    await requireRequestedMatchroomIdentity(ctx, args.uid);
    const limit = Math.max(1, Math.min(50, Math.floor(Number(args.limit || 20))));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const now = Date.now();
    const rows = (await getUserScheduleCandidateRooms(ctx, args.uid))
      .map((room) => {
        const derived = getScheduleStatus(room, args.uid, now);
        return {
          ...room,
          id: room._id,
          derivedScheduleState: derived.status,
          scheduleReason: derived.reason,
          scheduleTone: derived.tone,
          scheduleTab: derived.tab,
        };
      })
      .filter((room) => room.scheduleTab === args.tab)
      .filter((room) => matchesUserScheduleFilters(room, {
        status: room.derivedScheduleState,
        reason: room.scheduleReason,
      }, args.filters))
      .sort((left, right) => {
        const leftStart = getScheduleRoomStartMs(left) || Number(left.createdAt || 0);
        const rightStart = getScheduleRoomStartMs(right) || Number(right.createdAt || 0);
        return args.tab === "history" ? rightStart - leftStart : leftStart - rightStart;
      });
    const page = rows.slice(offset, offset + limit);
    const nextOffset = offset + page.length;
    return {
      page,
      isDone: nextOffset >= rows.length,
      continueCursor: nextOffset >= rows.length ? null : String(nextOffset),
      total: rows.length,
    };
  },
});

// One-time/backward-compatible backfill of matchroomMembers from existing
// matchrooms.playerUids. Each page schedules the next so this remains safe as
// the table grows. Calling it with no args starts from the beginning.
export const backfillMatchroomMembers = internalMutation({
  args: {
    cursor: v.optional(v.string()),
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("matchrooms").paginate({
      cursor: args.cursor ?? null,
      numItems: Math.min(50, Math.max(1, Number(args.batchSize || 25))),
    });
    for (const room of page.page) {
      await syncMatchroomMembers(ctx, room._id, (room.playerUids || []) as string[]);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.matchrooms.backfillMatchroomMembers, {
        cursor: page.continueCursor,
        batchSize: args.batchSize,
      });
    }
    return { processed: page.page.length, isDone: page.isDone, continueCursor: page.continueCursor };
  },
});

// List matchrooms where user is a player
export const listByPlayer = query({
  args: { playerUid: v.string() },
  handler: async (ctx, args) => {
    await requireRequestedMatchroomIdentity(ctx, args.playerUid);
    const rooms = await getRoomsForUserViaMembers(ctx, args.playerUid);
    return rooms
      .filter((m) => !isRoomExpired(m))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((m) => ({ ...m, id: m._id }));
  },
});

// Get user's matchrooms (hosted + joined). Hosted via by_hostUid (complete);
// joined via the member index (correct at any scale).
export const getUserMatchrooms = query({
  args: { uid: v.string() },
  handler: async (ctx, args) => {
    await requireRequestedMatchroomIdentity(ctx, args.uid);
    const hostedRooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_hostUid", (q) => q.eq("hostUid", args.uid))
      .order("desc")
      .collect();

    const memberRooms = await getRoomsForUserViaMembers(ctx, args.uid);

    const hosted = hostedRooms
      .filter((m) => !isRoomExpired(m))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((m) => ({ ...m, id: m._id }));

    const joined = memberRooms
      .filter((m) => m.hostUid !== args.uid && !isRoomExpired(m))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((m) => ({ ...m, id: m._id }));

    return { hosted, joined };
  },
});

export const listUserMatchroomsPage = query({
  args: {
    uid: v.string(),
    tab: v.union(v.literal("hosted"), v.literal("joined")),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    filters: v.optional(v.object({
      searchText: v.optional(v.string()),
      status: v.optional(v.string()),
      game: v.optional(v.string()),
      dateRange: v.optional(v.string()),
    })),
  },
  handler: async (ctx, args) => {
    await requireRequestedMatchroomIdentity(ctx, args.uid);
    const limit = Math.max(1, Math.min(50, Math.floor(Number(args.limit || 20))));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayStart = startOfToday.getTime();
    const tomorrowStart = todayStart + 24 * 60 * 60 * 1000;
    const nextSevenDays = now + 7 * 24 * 60 * 60 * 1000;
    const filters = args.filters || {};
    const searchNeedle = String(filters.searchText || "").trim().toLowerCase();
    const statusFilter = String(filters.status || "all").toLowerCase();
    const gameFilter = String(filters.game || "all").toLowerCase();
    const dateRange = String(filters.dateRange || "all").toLowerCase();

    const hostedRooms = args.tab === "hosted"
      ? await ctx.db
          .query("matchrooms")
          .withIndex("by_hostUid", (q) => q.eq("hostUid", args.uid))
          .order("desc")
          .collect()
      : [];
    const joinedRooms = args.tab === "joined"
      ? (await getRoomsForUserViaMembers(ctx, args.uid)).filter((m) => String(m.hostUid) !== String(args.uid))
      : [];

    const rows = [...hostedRooms, ...joinedRooms]
      .filter((room) => {
        if (isRoomExpired(room)) return false;
        if (statusFilter !== "all" && String(room.status || "").toLowerCase() !== statusFilter) return false;
        if (gameFilter !== "all" && String(room.game || "").toLowerCase() !== gameFilter) return false;
        const start = getScheduleRoomStartMs(room) || Number(room.createdAt || 0);
        if (dateRange === "today" && !(start >= todayStart && start < tomorrowStart)) return false;
        if (dateRange === "this_week" && !(start >= now && start <= nextSevenDays)) return false;
        if (dateRange === "past" && !(start < todayStart)) return false;
        if (searchNeedle) {
          const haystack = [
            room.title,
            room.game,
            room.status,
            room.location,
            room.scheduledDate,
            room.scheduledTime,
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(searchNeedle)) return false;
        }
        return true;
      })
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0))
      .map((room) => ({ ...room, id: room._id }));

    const page = rows.slice(offset, offset + limit);
    const nextOffset = offset + page.length;
    return {
      page,
      isDone: nextOffset >= rows.length,
      continueCursor: nextOffset >= rows.length ? null : String(nextOffset),
      total: rows.length,
    };
  },
});

// List matchrooms by zone
export const listByZone = query({
  args: { zoneId: v.string() },
  handler: async (ctx, args) => {
    const matchrooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_zoneId", (q) => q.eq("zoneId", args.zoneId))
      .order("desc")
      .collect();

    return await projectMatchroomListForViewer(ctx, matchrooms.filter((m) => !isRoomExpired(m)));
  },
});

// Check if user has time conflict
export const checkTimeConflict = query({
  args: {
    uid: v.string(),
    scheduledStartAt: v.number(),
    durationMinutes: v.number(),
    excludeRoomId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireRequestedMatchroomIdentity(ctx, args.uid);
    const targetStart = args.scheduledStartAt;
    const targetEnd = targetStart + args.durationMinutes * 60 * 1000;

    const userRooms = await getRoomsForUserViaMembers(ctx, args.uid);

    const activeRooms = userRooms.filter((m) =>
      ["open", "locked", "in-progress"].includes(m.status) &&
      (!args.excludeRoomId || m._id !== args.excludeRoomId)
    );

    for (const room of activeRooms) {
      if (!room.scheduledStartAt) continue;
      const roomStart = room.scheduledStartAt;
      const roomDuration = (room.durationMinutes || 60) * 60 * 1000;
      const roomEnd = roomStart + roomDuration;

      if (targetStart < roomEnd && targetEnd > roomStart) {
        return {
          conflict: true,
          room: { ...room, id: room._id },
          message: `You already have a match scheduled at this time.`,
        };
      }
    }

    return { conflict: false };
  },
});

export const checkCreateAvailability = query({
  args: {
    locationMode: v.optional(v.string()),
    zoneId: v.optional(v.string()),
    branchId: v.optional(v.string()),
    game: v.string(),
    scheduledStartAt: v.number(),
    durationMinutes: v.optional(v.number()),
    requestedResourceAssetType: v.optional(v.string()),
    requestedResourceSurface: v.optional(v.string()),
    requestedResourceTier: v.optional(v.string()),
    selectedZoneRateKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const scheduleValidation = validateMatchroomScheduleWindow(args.scheduledStartAt, now);
    if (!scheduleValidation.ok) {
      return {
        available: false,
        message: scheduleValidation.message,
        reason: "invalid_schedule",
      };
    }

    if (args.locationMode === "zone" && args.zoneId) {
      const zone = await ctx.db.get(args.zoneId as Id<"zones">).catch(() => null);
      if (!zone) {
        return { available: false, message: "Venue not found.", reason: "venue_unavailable" };
      }
      if (String(zone.status || "") !== "active") {
        return { available: false, message: "This venue is not currently accepting bookings.", reason: "venue_unavailable" };
      }
      const operatingHours = getBranchOperatingHoursAvailability({
        zone,
        branchId: args.branchId,
        scheduledStartAt: args.scheduledStartAt,
        durationMinutes: args.durationMinutes || 60,
      });
      if (!operatingHours.available) {
        return {
          available: false,
          message: operatingHours.message,
          reason: operatingHours.reason,
        };
      }
      try {
        await assertZoneResourceCapacityAvailable(ctx, {
          zoneId: args.zoneId,
          branchId: args.branchId,
          game: args.game,
          requestedResourceAssetType: args.requestedResourceAssetType,
          requestedResourceSurface: args.requestedResourceSurface,
          requestedResourceTier: args.requestedResourceTier,
          selectedZoneRateKey: args.selectedZoneRateKey,
          scheduledStartAt: args.scheduledStartAt,
          durationMinutes: args.durationMinutes || 60,
        });
      } catch (error: any) {
        return {
          available: false,
          message: String(error?.message || MATCHROOM_VENUE_TIME_CONFLICT_MESSAGE),
          reason: "resource_capacity_conflict",
        };
      }
    }

    return {
      available: true,
      message: null,
      reason: null,
    };
  },
});

const rateOptionAvailabilityValidator = v.object({
  key: v.string(),
  available: v.boolean(),
  availableCount: v.number(),
  requiredCount: v.number(),
  message: v.string(),
});

export const checkRateOptionsAvailability = query({
  args: {
    zoneId: v.id("zones"),
    branchId: v.optional(v.string()),
    game: v.string(),
    scheduledDate: v.string(),
    scheduledTime: v.string(),
    durationMinutes: v.number(),
    options: v.array(v.object({
      key: v.string(),
      assetType: v.string(),
      tier: v.optional(v.string()),
      surface: v.optional(v.string()),
    })),
  },
  returns: v.array(rateOptionAvailabilityValidator),
  handler: async (ctx, args) => {
    await requireVerifiedActor(ctx);
    const startAt = parseKarachiDateTimeMillis(args.scheduledDate, args.scheduledTime);
    const invalid = (message: string) => args.options.map((option) => ({
      key: option.key,
      available: false,
      availableCount: 0,
      requiredCount: 0,
      message,
    }));
    if (!startAt) return invalid("Choose a valid date and time.");
    const scheduleValidation = validateMatchroomScheduleWindow(startAt, Date.now());
    if (!scheduleValidation.ok) return invalid(scheduleValidation.message || "Choose a valid future date and time.");

    const zone = await ctx.db.get(args.zoneId);
    if (!zone || String(zone.status || "") !== "active") {
      return invalid("This venue is not currently accepting bookings.");
    }
    const operatingHours = getBranchOperatingHoursAvailability({
      zone,
      branchId: args.branchId,
      scheduledStartAt: startAt,
      durationMinutes: args.durationMinutes,
    });
    if (!operatingHours.available) return invalid(operatingHours.message || "The selected branch is closed at that time.");

    return await getZoneRateOptionsAvailability(ctx, {
      zoneId: String(args.zoneId),
      branchId: args.branchId,
      scheduledStartAt: startAt,
      durationMinutes: args.durationMinutes,
      game: args.game,
      options: args.options,
    });
  },
});

const nearbyRateTimeValidator = v.object({
  scheduledDate: v.string(),
  scheduledTime: v.string(),
  key: v.string(),
});

// A single bounded lookup for four nearby start times at one selected venue,
// branch, duration, game, and resource option. This is advisory only; booking
// creation keeps its existing authoritative revalidation and allocation.
export const suggestNearbyRateTimes = query({
  args: {
    zoneId: v.id("zones"),
    branchId: v.optional(v.string()),
    game: v.string(),
    scheduledDate: v.string(),
    scheduledTime: v.string(),
    durationMinutes: v.number(),
    option: v.object({
      key: v.string(),
      assetType: v.string(),
      tier: v.optional(v.string()),
      surface: v.optional(v.string()),
    }),
  },
  returns: v.array(nearbyRateTimeValidator),
  handler: async (ctx, args) => {
    await requireVerifiedActor(ctx);
    const zone = await ctx.db.get(args.zoneId);
    if (!zone || String(zone.status || "") !== "active") return [];
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(args.scheduledTime);
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(args.scheduledDate);
    if (!timeMatch || !dateMatch || !parseKarachiDateTimeMillis(args.scheduledDate, args.scheduledTime)) return [];

    const naiveLocalTimestamp = Date.UTC(
      Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]),
      Number(timeMatch[1]), Number(timeMatch[2]),
    );
    const offsetsMinutes = [-60, -30, 30, 120];
    const alternatives: Array<{ scheduledDate: string; scheduledTime: string; key: string }> = [];
    for (const offsetMinutes of offsetsMinutes) {
      const candidate = new Date(naiveLocalTimestamp + offsetMinutes * 60_000);
      const scheduledDate = `${candidate.getUTCFullYear()}-${String(candidate.getUTCMonth() + 1).padStart(2, "0")}-${String(candidate.getUTCDate()).padStart(2, "0")}`;
      const scheduledTime = `${String(candidate.getUTCHours()).padStart(2, "0")}:${String(candidate.getUTCMinutes()).padStart(2, "0")}`;
      const startAt = parseKarachiDateTimeMillis(scheduledDate, scheduledTime);
      if (!startAt || !validateMatchroomScheduleWindow(startAt, Date.now()).ok) continue;
      if (!getBranchOperatingHoursAvailability({
        zone,
        branchId: args.branchId,
        scheduledStartAt: startAt,
        durationMinutes: args.durationMinutes,
      }).available) continue;
      const result = await getZoneRateOptionsAvailability(ctx, {
        zoneId: String(args.zoneId),
        branchId: args.branchId,
        scheduledStartAt: startAt,
        durationMinutes: args.durationMinutes,
        game: args.game,
        options: [args.option],
      });
      if (result[0]?.available) alternatives.push({ scheduledDate, scheduledTime, key: args.option.key });
    }
    return alternatives;
  },
});

const alternativeVenueValidator = v.object({
  zoneId: v.id("zones"),
  branchId: v.optional(v.string()),
  venueName: v.string(),
  branchName: v.string(),
  areaLabel: v.string(),
  available: v.boolean(),
  availableCount: v.number(),
  requiredCount: v.number(),
  message: v.string(),
});

function normalizedMatchValue(value: unknown) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function zoneSupportsMatchGame(zone: any, branch: any, game: string) {
  const aliases = game === "fc26" ? ["fc26", "fc25"] : [game];
  const source = branch?.games ?? zone?.games;
  if (Array.isArray(source)) return aliases.some((alias) => source.map(normalizedMatchValue).includes(normalizedMatchValue(alias)));
  if (!source || typeof source !== "object") return false;
  const flagByGame: Record<string, string[]> = {
    cs2: ["supportsCs2"], cs16: ["supportsCs16"], valorant: ["supportsValorant"],
    fc26: ["supportsFc26", "supportsFc25"], tekken8: ["supportsTekken8"],
    futsal: ["supportsFutsal"], indoor_cricket: ["supportsIndoorCricket"],
    padel: ["supportsPadel"], pickleball: ["supportsPickleball"],
  };
  return (flagByGame[game] || []).some((flag) => source[flag] === true);
}

function hasConfiguredRateForOption(zone: any, branch: any, option: { assetType: string; tier?: string; surface?: string }) {
  const sources = [branch?.pricing, zone?.pricing].filter((value) => value && typeof value === "object");
  const bucketName = option.assetType === "indoor_cricket" ? "indoorCricket" : option.assetType;
  const alternateBucketName = option.assetType === "indoor_cricket" ? "indoor_cricket" : bucketName;
  for (const source of sources) {
    const bucket = source[bucketName] || source[alternateBucketName];
    const value = option.assetType === "console"
      ? bucket?.[option.tier || ""]
      : option.assetType === "pc"
        ? bucket?.[option.tier || ""]
        : bucket?.[option.surface || ""];
    const prices = option.assetType === "console"
      ? [value?.price, value?.price1v1, value?.price2v2]
      : [value?.price];
    if (prices.some((price) => Number.isFinite(Number(price)) && Number(price) > 0)) return true;
  }
  return false;
}

// Explicit, bounded search for same-city alternatives. Candidate IDs come from
// the already-loaded active venue list; this query validates current server
// state and checks at most 12 branch/category combinations on demand.
export const findAlternativeRateLocations = query({
  args: {
    zoneId: v.id("zones"),
    candidateZoneIds: v.array(v.id("zones")),
    game: v.string(),
    scheduledDate: v.string(),
    scheduledTime: v.string(),
    durationMinutes: v.number(),
    option: v.object({
      key: v.string(),
      assetType: v.string(),
      tier: v.optional(v.string()),
      surface: v.optional(v.string()),
    }),
  },
  returns: v.array(alternativeVenueValidator),
  handler: async (ctx, args) => {
    await requireVerifiedActor(ctx);
    if (!Number.isFinite(args.durationMinutes) || args.durationMinutes < 15 || args.durationMinutes > 720) {
      throw new Error("Duration must be between 15 minutes and 12 hours.");
    }
    if (args.candidateZoneIds.length > 60) throw new Error("Choose from the displayed venue list to search alternatives.");
    const startAt = parseKarachiDateTimeMillis(args.scheduledDate, args.scheduledTime);
    if (!startAt || !validateMatchroomScheduleWindow(startAt, Date.now()).ok) return [];
    const selectedZone = await ctx.db.get(args.zoneId);
    if (!selectedZone || String(selectedZone.status || "") !== "active") return [];
    const preferredLocation = normalizedMatchValue(
      selectedZone.city || selectedZone.primaryBranch?.city || selectedZone.primaryBranch?.areaLabel,
    );
    const results: Array<{
      zoneId: Id<"zones">;
      branchId?: string;
      venueName: string;
      branchName: string;
      areaLabel: string;
      available: boolean;
      availableCount: number;
      requiredCount: number;
      message: string;
    }> = [];
    const perVenue = new Map<string, number>();
    let checked = 0;

    for (const candidateId of args.candidateZoneIds) {
      if (String(candidateId) === String(args.zoneId) || checked >= 12) continue;
      const zone = await ctx.db.get(candidateId);
      if (!zone || String(zone.status || "") !== "active") continue;
      const candidateLocation = normalizedMatchValue(
        zone.city || zone.primaryBranch?.city || zone.primaryBranch?.areaLabel,
      );
      if (preferredLocation && candidateLocation !== preferredLocation) continue;
      const venueBranches = Array.isArray(zone.branches) && zone.branches.length
        ? zone.branches.slice(0, 8)
        : [zone.primaryBranch || {}];
      for (const branch of venueBranches) {
        if (checked >= 12 || (perVenue.get(String(zone._id)) || 0) >= 2) break;
        if (!zoneSupportsMatchGame(zone, branch, args.game)) continue;
        if (!hasConfiguredRateForOption(zone, branch, args.option)) continue;
        const branchId = String(branch?.id || branch?.branchId || "").trim() || undefined;
        const operating = getBranchOperatingHoursAvailability({
          zone,
          branchId,
          scheduledStartAt: startAt,
          durationMinutes: args.durationMinutes,
        });
        const availability = operating.available
          ? (await getZoneRateOptionsAvailability(ctx, {
              zoneId: String(zone._id),
              branchId,
              scheduledStartAt: startAt,
              durationMinutes: args.durationMinutes,
              game: args.game,
              options: [args.option],
            }))[0]
          : null;
        checked += 1;
        perVenue.set(String(zone._id), (perVenue.get(String(zone._id)) || 0) + 1);
        results.push({
          zoneId: zone._id,
          branchId,
          venueName: String(zone.venueBrandName || zone.name || "Venue"),
          branchName: String(branch?.branchDisplayName || branch?.name || branch?.areaLabel || "Main branch"),
          areaLabel: String(branch?.areaLabel || branch?.city || zone.city || "Area not listed"),
          available: Boolean(availability?.available),
          availableCount: availability?.availableCount || 0,
          requiredCount: availability?.requiredCount || 1,
          message: operating.available
            ? String(availability?.message || "Availability is unknown.")
            : String(operating.message || "This branch is closed at the selected time."),
        });
      }
    }
    return results;
  },
});

const rateSlotDateValidator = v.object({
  scheduledDate: v.string(),
  availableTimes: v.array(v.string()),
});

// Five dates × five nearby start times, evaluated only after the user requests
// slot discovery. Results use the same indexed availability checks as booking.
export const findAvailableRateSlots = query({
  args: {
    zoneId: v.id("zones"),
    branchId: v.optional(v.string()),
    game: v.string(),
    scheduledDate: v.string(),
    preferredTime: v.string(),
    durationMinutes: v.number(),
    option: v.object({
      key: v.string(),
      assetType: v.string(),
      tier: v.optional(v.string()),
      surface: v.optional(v.string()),
    }),
  },
  returns: v.array(rateSlotDateValidator),
  handler: async (ctx, args) => {
    await requireVerifiedActor(ctx);
    if (!Number.isFinite(args.durationMinutes) || args.durationMinutes < 15 || args.durationMinutes > 720) {
      throw new Error("Duration must be between 15 minutes and 12 hours.");
    }
    if (!parseKarachiDateTimeMillis(args.scheduledDate, args.preferredTime)) return [];
    const zone = await ctx.db.get(args.zoneId);
    if (!zone || String(zone.status || "") !== "active") return [];
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(args.preferredTime);
    if (!timeMatch) return [];
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(args.scheduledDate);
    if (!dateMatch) return [];
    const baseMinute = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
    const dayOffsets = [0, 1, 2, 3, 4];
    const timeOffsets = [-120, -60, 0, 60, 120];
    const results: Array<{ scheduledDate: string; availableTimes: string[] }> = [];

    for (const dayOffset of dayOffsets) {
      const dateValue = new Date(Date.UTC(
        Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]) + dayOffset,
      ));
      const scheduledDate = `${dateValue.getUTCFullYear()}-${String(dateValue.getUTCMonth() + 1).padStart(2, "0")}-${String(dateValue.getUTCDate()).padStart(2, "0")}`;
      const availableTimes: string[] = [];
      for (const offset of timeOffsets) {
        const totalMinutes = baseMinute + offset;
        if (totalMinutes < 0 || totalMinutes >= 1440) continue;
        const scheduledTime = `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
        const startAt = parseKarachiDateTimeMillis(scheduledDate, scheduledTime);
        if (!startAt || !validateMatchroomScheduleWindow(startAt, Date.now()).ok) continue;
        if (!getBranchOperatingHoursAvailability({
          zone,
          branchId: args.branchId,
          scheduledStartAt: startAt,
          durationMinutes: args.durationMinutes,
        }).available) continue;
        const availability = await getZoneRateOptionsAvailability(ctx, {
          zoneId: String(args.zoneId),
          branchId: args.branchId,
          scheduledStartAt: startAt,
          durationMinutes: args.durationMinutes,
          game: args.game,
          options: [args.option],
        });
        if (availability[0]?.available) availableTimes.push(scheduledTime);
      }
      results.push({ scheduledDate, availableTimes });
    }
    return results;
  },
});

// ============================================
// MUTATIONS
// ============================================

const createMatchroomArgsValidator = {
    hostUid: v.string(),
    hostName: v.string(),
    game: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    matchCode: v.optional(v.string()),
    maxPlayers: v.number(),
    players: v.array(playerValidator),
    playerUids: v.array(v.string()),

    // Location
    location: v.optional(v.string()),
    locationMode: v.optional(v.string()),
    broadcastAreas: v.optional(v.array(v.string())),
    broadcastRequestStatus: v.optional(v.union(
      v.literal("idle"),
      v.literal("waiting_for_fill"),
      v.literal("waiting_for_zones"),
      v.literal("zone_confirmed"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("cancelled"),
    )),
    zoneId: v.optional(v.string()),
    zoneOwnerUid: v.optional(v.string()),

    // Timing
    scheduledDate: v.optional(v.string()),
    scheduledTime: v.optional(v.string()),
    scheduledStartAt: v.optional(v.number()),
    lockAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    durationMinutes: v.optional(v.number()),

    // Pricing
    pricing: v.object({
      perPlayer: v.number(),
      currency: v.string(),
    }),
    requestedResourceAssetType: v.optional(v.string()),
    requestedResourceSurface: v.optional(v.string()),
    requestedResourceTier: v.optional(v.string()),
    selectedZoneRateKey: v.optional(v.string()),
    // P1 pricing-validation inputs (used server-side to recompute the
    // authoritative price; seriesType/overs/branchId/durationHours are NOT stored
    // on the room, only consumed for validation).
    branchId: v.optional(v.string()),
    seriesType: v.optional(v.string()),
    overs: v.optional(v.union(v.string(), v.number())),
    durationHours: v.optional(v.number()),
    // P1 create idempotency key (stored on the room, scoped per host).
    clientCreateRequestId: v.optional(v.string()),

    // Slots
    slotsA: v.array(slotValidator),
    slotsB: v.array(slotValidator),
    captainUidA: v.optional(v.string()),
    captainUidB: v.optional(v.string()),

    // Game-specific
    format: v.optional(v.string()),
    selectedMaps: v.optional(v.array(v.string())),
    skillLevel: v.optional(v.string()),
    hostSkillScore: v.optional(v.number()),
    hostSkillTier: v.optional(v.string()),
    hostRole: v.optional(v.string()),

    // Team mode
    teamMode: v.optional(v.string()),
    teamId: v.optional(v.string()),
    teamName: v.optional(v.string()),
    reservedSlots: v.optional(v.number()),
    teamPaymentMode: v.optional(v.string()),
    assignedTeamMembers: v.optional(v.array(v.object({
      uid: v.string(), username: v.string(), role: v.string(),
    }))),

    // Other
    bookingSource: v.optional(v.string()),
    isPrivate: v.optional(v.boolean()),
    paymentStatus: v.optional(v.string()),
    paymentAmount: v.optional(v.number()),
    paymentReservedSlots: v.optional(v.number()),
    paymentCurrency: v.optional(v.string()),
    zoneAdminApproved: v.optional(v.boolean()),
    sourcePaymentOrderRefNum: v.optional(v.string()),
};

function assertCreatePaymentInputs(args: {
  maxPlayers: number; pricing: { perPlayer: number; currency: string };
  paymentAmount?: number; paymentReservedSlots?: number; paymentCurrency?: string; paymentStatus?: string;
}) {
  const seats = args.paymentReservedSlots ?? 1;
  const unitPrice = args.pricing.perPlayer;
  if (!Number.isSafeInteger(args.maxPlayers) || args.maxPlayers <= 0
    || !Number.isSafeInteger(seats) || seats < 1 || seats > args.maxPlayers) {
    throw new Error("Payment seat count must be a whole number within the matchroom capacity.");
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || args.pricing.currency !== "PKR"
    || (args.paymentCurrency !== undefined && args.paymentCurrency !== "PKR")) {
    throw new Error("Matchroom pricing must use a finite nonnegative PKR amount.");
  }
  // Preserve the existing client/domain formula: ceil(unit price * paid seats).
  // Fractional computed unit prices remain valid; the charged total is whole PKR.
  const expectedTotal = Math.ceil(unitPrice * seats);
  const amount = args.paymentAmount ?? 0;
  if (!Number.isSafeInteger(expectedTotal * 100) || !Number.isSafeInteger(amount * 100)
    || amount !== expectedTotal || (expectedTotal > 0 && args.paymentStatus !== "paid")) {
    throw new Error("Payment total does not match the quoted price and covered seats. Refresh pricing and try again.");
  }
}

function getCreateFinancialIdentity(args: any): string {
  return JSON.stringify([
    args.hostUid, args.game, args.maxPlayers, args.locationMode ?? null, args.zoneId ?? null, args.branchId ?? null,
    args.scheduledStartAt ?? null, args.durationMinutes ?? null, args.pricing.perPlayer, args.pricing.currency,
    args.paymentAmount ?? 0, args.paymentReservedSlots ?? 1, args.paymentCurrency ?? args.pricing.currency,
    args.paymentStatus ?? null, args.teamMode ?? null, args.teamPaymentMode ?? null, args.reservedSlots ?? null,
    args.requestedResourceAssetType ?? null, args.requestedResourceTier ?? null, args.requestedResourceSurface ?? null,
    args.selectedZoneRateKey ?? null,
  ]);
}

function assertExistingCreateFinancialIdentity(room: Doc<"matchrooms">, args: any, identity: string) {
  const legacyDuration = room.durationMinutes ?? getAuthoritativeMatchDurationMinutes({
    game: room.game, seriesType: room.seriesType, overs: room.overs, durationHours: room.durationHours,
  });
  const legacyAsset = room.requestedResourceAssetType
    ?? (room.locationMode === "zone" && room.zoneId ? getDefaultResourceAssetType(room.game) : null);
  const legacyMatches = (room.paymentAmount ?? 0) === (args.paymentAmount ?? 0) && room.pricing.perPlayer === args.pricing.perPlayer
    && room.pricing.currency === args.pricing.currency && (room.paymentReservedSlots ?? 1) === (args.paymentReservedSlots ?? 1)
    && room.game === args.game && room.zoneId === args.zoneId && room.locationMode === args.locationMode
    && room.maxPlayers === args.maxPlayers && room.scheduledStartAt === args.scheduledStartAt
    && legacyDuration === args.durationMinutes && legacyAsset === (args.requestedResourceAssetType ?? null)
    && (room.branchId ?? null) === (args.branchId ?? null)
    && (room.requestedResourceTier ?? null) === (args.requestedResourceTier ?? null)
    && (room.requestedResourceSurface ?? null) === (args.requestedResourceSurface ?? null)
    && (room.selectedZoneRateKey ?? null) === (args.selectedZoneRateKey ?? null)
    && (room.reservedSlots ?? null) === (args.reservedSlots ?? null)
    && (room.teamMode ?? null) === (args.teamMode ?? null)
    && (room.teamPaymentMode ?? null) === (args.teamPaymentMode ?? null)
    && (room.paymentCurrency ?? room.pricing.currency) === (args.paymentCurrency ?? args.pricing.currency)
    && ((room.paymentAmount ?? 0) === 0 || room.paymentStatus === args.paymentStatus);
  if (room.hostUid !== args.hostUid || (room.createFinancialIdentity
    ? room.createFinancialIdentity !== identity : !legacyMatches)) {
    throw new Error("Create request conflicts with an existing purchase identity; financial review may be required.");
  }
}

async function chargeCreatedMatchroom(
  ctx: MutationCtx, matchroomId: Id<"matchrooms">, userId: Id<"users">,
  providerTrace?: { provider: string; orderRefNum: string; transactionId: string },
) {
  const room = await ctx.db.get(matchroomId);
  if (!room || room.hostUid !== String(userId)) throw new Error("Matchroom payment owner mismatch.");
  assertCreatePaymentInputs(room);
  const amount = room.paymentAmount ?? 0;
  if (room.paymentStatus === "paid" && amount > 0) {
    await deductWalletFunds(ctx, {
      userId, amount, reference: `matchroom_create:${String(matchroomId)}`, source: "matchroom_create",
      metadata: { flow: room.locationMode === "broadcast" ? "broadcast_matchroom_create" : "zone_matchroom_create",
        matchroomId: String(matchroomId), ...providerTrace },
    }, providerTrace ? { allowInternalUserId: true } : undefined);
  }
  return amount;
}

async function createMatchroomFromValidatedArgs(ctx: any, args: any, options?: {
  trustedHostUid?: boolean;
  verifiedActor?: any;
  walletPrecheckHostUser?: any;
  sourcePaymentOrderRefNum?: string | null;
  allowDisabledGameForSeed?: boolean;
}) {
  if (!options?.allowDisabledGameForSeed) {
    assertNewGameEntityCreationAllowed(args.game);
  }
  const actor = options?.verifiedActor
    ? options.verifiedActor
    : options?.trustedHostUid
    ? {
        convexUser: await ctx.db.get(args.hostUid as Id<"users">),
      }
    : await requireVerifiedActor(ctx, args.hostUid);
  if (!actor.convexUser) {
    throw new Error("User profile not found");
  }
  const actorUid = String(actor.convexUser._id);

  if (actorUid !== args.hostUid) {
    throw new Error("You can only create a matchroom as yourself");
  }

  // Never trust independent client timing fields. The displayed Karachi date
  // and time determine the persisted epoch, and game rules determine duration.
  if (args.scheduledDate || args.scheduledTime) {
    const canonicalStartAt = parseKarachiDateTimeMillis(args.scheduledDate, args.scheduledTime);
    if (!canonicalStartAt) throw new Error("Enter a valid scheduled date and time.");
    args.scheduledStartAt = canonicalStartAt;
    args.lockAt = getMatchroomLockAt(canonicalStartAt) || undefined;
  }
  args.durationMinutes = getAuthoritativeMatchDurationMinutes({
    game: args.game,
    seriesType: args.seriesType,
    overs: args.overs,
    durationHours: args.durationHours,
  });
  if (args.locationMode === "zone" && args.zoneId && !args.requestedResourceAssetType) {
    args.requestedResourceAssetType = getDefaultResourceAssetType(args.game);
  }
  const createFinancialIdentity = getCreateFinancialIdentity(args);

  const sourcePaymentOrderRefNum = String(options?.sourcePaymentOrderRefNum || "").trim();
  if (sourcePaymentOrderRefNum) {
    const existing = await ctx.db
      .query("matchrooms")
      .withIndex("by_sourcePaymentOrderRefNum", (q: any) => q.eq("sourcePaymentOrderRefNum", sourcePaymentOrderRefNum))
      .unique();
    if (existing) {
      assertExistingCreateFinancialIdentity(existing, args, createFinancialIdentity);
      return existing._id;
    }
  }

  // P1 FIX 4: idempotency for the direct wallet/free create path. If the same
  // host retries the same create attempt (double-tap, network timeout retry — see
  // matchService.createMatchroom which replays the mutation on auth errors), the
  // stable clientCreateRequestId lets us return the already-created room instead
  // of inserting a duplicate. Because the wallet debit reference is
  // matchroom_create:<matchroomId>, returning the same id also makes the debit a
  // no-op (deduct is idempotent by reference) — so no duplicate room AND no
  // double charge. Provider-paid create keeps its sourcePaymentOrderRefNum
  // idempotency above and is unaffected.
  const clientCreateRequestId = String(args.clientCreateRequestId || "").trim();
  if (clientCreateRequestId) {
    const existingByRequest = await ctx.db
      .query("matchrooms")
      .withIndex("by_hostUid_and_clientCreateRequestId", (q: any) =>
        q.eq("hostUid", actorUid).eq("clientCreateRequestId", clientCreateRequestId),
      )
      .take(2);
    if (existingByRequest.length > 1) throw new Error("Duplicate create request history requires financial review.");
    if (existingByRequest.length) {
      assertExistingCreateFinancialIdentity(existingByRequest[0], args, createFinancialIdentity);
      return existingByRequest[0]._id;
    }
  }

  if (args.teamMode !== "team" && (
    args.teamId || args.teamPaymentMode ||
    (Array.isArray(args.assignedTeamMembers) && args.assignedTeamMembers.length > 0)
  )) {
    throw new Error("Team roster and payment details require team mode.");
  }

  // P1 FIX 1: server-side authoritative price validation (underpayment guard).
  // The client supplies pricing.perPlayer / paymentAmount; a modified client
  // could send a price below the venue's configured rate. We recompute the
  // authoritative price from the zone/branch pricing buckets + enabled pricing
  // rules and (a) hard-reject when the client price is below the conservative
  // legitimate floor, and (b) cap the charge so the server never charges above
  // the authoritative expected price. Only applies to paid zone rooms; free
  // rooms, broadcast rooms (zone/price resolved later), and rooms where pricing
  // cannot be authoritatively resolved are left untouched to avoid false rejects.
  // Applies to ALL zone rooms (not just paymentStatus==="paid"): legitimate
  // player create always sends paymentStatus="paid", so this also blocks a
  // "claim unpaid + perPlayer=0 at a priced venue" free-bypass. Genuinely free
  // venues resolve floor=0 (or unresolved) below and are left untouched.
  if (
    args.locationMode === "zone"
    && args.zoneId
  ) {
    const clientPerPlayer = Number(args?.pricing?.perPlayer || 0);
    const paidSlots = Math.max(1, Number(args.paymentReservedSlots || 1));
    const zoneDoc = await ctx.db.get(args.zoneId as Id<"zones">);
    if (zoneDoc) {
      const rules = await ctx.db
        .query("pricingRules")
        .withIndex("by_zoneId", (q: any) => q.eq("zoneId", args.zoneId as Id<"zones">))
        .collect();
      const pricing = computeAuthoritativeMatchroomPricing({
        zoneDoc,
        rules: rules as any,
        game: args.game,
        resourceContext: {
          assetType: args.requestedResourceAssetType,
          tier: args.requestedResourceTier,
          surface: args.requestedResourceSurface,
        },
        branchId: args.branchId,
        seriesType: args.seriesType,
        overs: args.overs,
        format: args.format,
        maxPlayers: args.maxPlayers,
        durationMinutes: args.durationMinutes,
        durationHours: args.durationHours,
        scheduledStartAt: args.scheduledStartAt,
      });
      if (pricing.resolved) {
        const TOLERANCE = 1; // PKR rounding headroom
        if (
          pricing.floorPerPlayer !== null
          && clientPerPlayer < pricing.floorPerPlayer - TOLERANCE
        ) {
          throw new Error(
            "This price is below the venue's configured rate. Please refresh pricing and try again.",
          );
        }
        // Server is the source of truth for the charged amount: if the client
        // claims a unit price above the authoritative expected price, cap it (and
        // the total) down. Legitimate bookings (client <= expected) are left
        // byte-identical so nothing about the normal flow changes.
        if (
          pricing.expectedPerPlayer !== null
          && pricing.expectedPerPlayer > 0
          && clientPerPlayer > pricing.expectedPerPlayer + TOLERANCE
        ) {
          const cappedPerPlayer = pricing.expectedPerPlayer;
          const cappedTotal = Math.ceil(cappedPerPlayer * paidSlots);
          const clientTotal = Number(args.paymentAmount || 0);
          args.pricing = { ...args.pricing, perPlayer: cappedPerPlayer };
          args.paymentAmount = clientTotal > 0 ? Math.min(clientTotal, cappedTotal) : cappedTotal;
        }
      }
    }
  }

  const now = Date.now();
  const scheduleValidation = validateMatchroomScheduleWindow(args.scheduledStartAt, now);
  if (!scheduleValidation.ok) {
    throw new Error(scheduleValidation.message);
  }

  if (
    args.locationMode === "zone"
    && args.zoneId
    && typeof args.scheduledStartAt === "number"
  ) {
    const zone = await ctx.db.get(args.zoneId as Id<"zones">);
    if (!zone || String(zone.status || "") !== "active") {
      throw new Error("This venue is not currently accepting bookings.");
    }
    await assertBranchOperatingHoursAvailable(ctx, {
      zoneId: args.zoneId,
      branchId: args.branchId,
      scheduledStartAt: args.scheduledStartAt,
      durationMinutes: args.durationMinutes || 60,
    });
    await assertZoneResourceCapacityAvailable(ctx, {
      zoneId: args.zoneId,
      branchId: args.branchId,
      game: args.game,
      requestedResourceAssetType: args.requestedResourceAssetType,
      requestedResourceSurface: args.requestedResourceSurface,
      requestedResourceTier: args.requestedResourceTier,
      selectedZoneRateKey: args.selectedZoneRateKey,
      scheduledStartAt: args.scheduledStartAt,
      durationMinutes: args.durationMinutes || 60,
    });
  }

  let requestedPlayers = args.players;
  let assignedTeamMembers = args.assignedTeamMembers;
  let createdSlotsA = args.slotsA;
  let createdSlotsB = args.slotsB;
  if (args.teamMode === "team") {
    if (!args.teamId || !args.teamPaymentMode) {
      throw new Error("Choose an active team and payment mode before creating this matchroom.");
    }
    const teamId = ctx.db.normalizeId("teams", args.teamId);
    const team = teamId ? await ctx.db.get(teamId) : null;
    if (!team || team.status === "deleted" || String(team.captainUid) !== actorUid) {
      throw new Error("Only the captain of an active team can create a team matchroom.");
    }
    if (normalizeGameKey(team.game) !== normalizeGameKey(args.game)) {
      throw new Error("The selected team does not play this game.");
    }
    const requestedMembers = Array.isArray(assignedTeamMembers) ? assignedTeamMembers : [];
    const requestedUids = requestedMembers.map((member: any) => String(member.uid || ""));
    if (new Set(requestedUids).size !== requestedUids.length || requestedUids.includes(actorUid)
      || requestedUids.some((uid: string) => !team.memberUids.map(String).includes(uid))) {
      throw new Error("Every assigned player must be a unique member of the selected team.");
    }
    const reservedSlots = Number(args.reservedSlots || 1);
    const paidSlots = Number(args.paymentReservedSlots || 1);
    if (!Number.isSafeInteger(reservedSlots) || reservedSlots < 1 || reservedSlots > args.maxPlayers
      || requestedUids.length + 1 > reservedSlots) {
      throw new Error("Assigned team players exceed the reserved team seats.");
    }
    if (args.teamPaymentMode === "captain_pays_all") {
      if (paidSlots !== requestedUids.length + 1 || reservedSlots !== paidSlots) {
        throw new Error("Captain-paid team seats must match the assigned roster and payment.");
      }
      requestedPlayers = [{ uid: actorUid, username: actorUid, role: "Captain" }, ...requestedMembers];
    } else if (args.teamPaymentMode === "captain_pays_self") {
      if (paidSlots !== 1) throw new Error("Captain-pays-self must cover only the captain's seat.");
      requestedPlayers = [{ uid: actorUid, username: actorUid, role: "Captain" }];
    } else {
      throw new Error("Choose a valid team payment mode.");
    }
    // Persist canonical roster identity from team membership records, never client labels.
    assignedTeamMembers = requestedUids.length
      ? await Promise.all(requestedUids.map(async (uid: string) => {
          const user = await resolveUserByAnyId(ctx, uid);
          if (!user || !team.memberUids.map(String).includes(String(user._id))) {
            throw new Error("An assigned team member could not be verified.");
          }
          return { uid: String(user._id), username: user.username || user.fullName || "Player", role: "Player" };
        }))
      : [];
    if (args.teamPaymentMode === "captain_pays_all") {
      requestedPlayers = [
        { uid: actorUid, username: actor.convexUser.username || actor.convexUser.fullName || "Player", role: "Captain" },
        ...assignedTeamMembers,
      ];
    }
    const teamACapacity = Math.ceil(args.maxPlayers / 2);
    const teamBCapacity = Math.floor(args.maxPlayers / 2);
    if (requestedPlayers.length > teamACapacity) {
      throw new Error("Assigned team players exceed the room's team capacity.");
    }
    const createSlots = (side: "A" | "B", size: number, players: any[] = []) =>
      Array.from({ length: size }, (_, index) => {
        const player = side === "A" ? players[index] : undefined;
        return {
          slotId: `${side}${index + 1}`,
          status: player ? "confirmed" : "open",
          role: player?.role || "Player",
          ...(player ? { uid: String(player.uid), user: { uid: String(player.uid), username: player.username } } : {}),
        };
      });
    createdSlotsA = createSlots("A", teamACapacity, requestedPlayers);
    createdSlotsB = createSlots("B", teamBCapacity);
  }

  const normalizedPlayers = await Promise.all(
    requestedPlayers.map((player: any) =>
      createPlayerRecord(
        ctx,
        args.game,
        String(player.uid),
        player.username,
        typeof player.joinedAt === "number" ? player.joinedAt : now,
        player.role,
      ),
    ),
  );
  const normalizedPlayerUids = Array.from(new Set(normalizedPlayers.map((player) => String(player.uid))));
  await assertRosterHasNoBlockedPair(ctx, [...normalizedPlayerUids, actorUid]);
  await assertNoParticipantTimeConflict(ctx, {
    userIds: normalizedPlayerUids.length ? normalizedPlayerUids : [actorUid],
    scheduledStartAt: args.scheduledStartAt,
    durationMinutes: args.durationMinutes || 60,
    message: "One or more players already have a matchroom or booking request scheduled at this time.",
  });
  const hostSkill = await requireUserGameSkill(ctx, actorUid, args.game);
  const skillStats = await buildRoomSkillStats(ctx, args.game, normalizedPlayerUids);
  const walletFailure = options?.walletPrecheckHostUser
    ? getHostWalletCreateFailure(args, options.walletPrecheckHostUser)
    : null;
  if (walletFailure) {
    return walletFailure;
  }

  const matchroomId = await ctx.db.insert("matchrooms", {
    hostUid: actorUid,
    hostName: args.hostName,
    game: args.game,
    title: args.title,
    description: args.description,
    status: "open",
    maxPlayers: args.maxPlayers,
    currentPlayers: normalizedPlayers.length,
    players: normalizedPlayers,
    playerUids: normalizedPlayerUids,
    location: args.location,
    locationMode: args.locationMode as any,
    broadcastAreas: args.broadcastAreas,
    broadcastRequestStatus:
      args.locationMode === "broadcast"
        ? (args.broadcastRequestStatus || "waiting_for_fill")
        : undefined,
    zoneId: args.zoneId,
    zoneOwnerUid: args.zoneOwnerUid,
    branchId: args.branchId || undefined,
    scheduledDate: args.scheduledDate,
    scheduledTime: args.scheduledTime,
    scheduledStartAt: args.scheduledStartAt,
    lockAt: args.lockAt || getMatchroomLockAt(args.scheduledStartAt) || undefined,
    lifecycleDueAt: getLifecycleDueAt({
      status: "open",
      bookingSource: args.bookingSource,
      maxPlayers: args.maxPlayers,
      playerUids: normalizedPlayerUids,
      slotsA: args.slotsA,
      slotsB: args.slotsB,
      scheduledStartAt: args.scheduledStartAt,
      lockAt: args.lockAt || getMatchroomLockAt(args.scheduledStartAt) || undefined,
      durationMinutes: args.durationMinutes,
      locationMode: args.locationMode,
      zoneId: args.zoneId,
      zoneAdminApproved: args.zoneAdminApproved,
      broadcastRequestStatus: args.locationMode === "broadcast" ? (args.broadcastRequestStatus || "waiting_for_fill") : undefined,
    }, now),
    expiresAt: args.expiresAt,
    durationMinutes: args.durationMinutes,
    pricing: args.pricing,
    requestedResourceAssetType: args.requestedResourceAssetType,
    requestedResourceSurface: args.requestedResourceSurface,
    requestedResourceTier: args.requestedResourceTier,
    selectedZoneRateKey: args.selectedZoneRateKey,
    matchCode: args.matchCode,
    slotsA: createdSlotsA,
    slotsB: createdSlotsB,
    captainUidA: args.captainUidA || actorUid,
    captainUidB: args.captainUidB,
    format: args.format,
    selectedMaps: args.selectedMaps,
    skillLevel: args.skillLevel,
    hostSkillScore: hostSkill.rating,
    hostSkillTier: hostSkill.tier || args.hostSkillTier,
    hostRole: args.hostRole,
    avgSkillScoreLive: skillStats.avgSkillScoreLive,
    totalSkillSum: skillStats.totalSkillSum,
    ratedPlayerCount: skillStats.ratedPlayerCount,
    teamMode: args.teamMode as any,
    teamId: args.teamId,
    teamName: args.teamName,
    reservedSlots: args.reservedSlots,
    teamPaymentMode: args.teamPaymentMode as any,
    assignedTeamMembers,
    bookingSource: args.bookingSource,
    isPrivate: args.isPrivate,
    paymentStatus: args.paymentStatus as any,
    paymentAmount: args.paymentAmount,
    paymentReservedSlots: args.paymentReservedSlots,
    paymentCurrency: args.paymentCurrency,
    sourcePaymentOrderRefNum: sourcePaymentOrderRefNum || undefined,
    clientCreateRequestId: clientCreateRequestId || undefined,
    createFinancialIdentity,
    zoneAdminApproved: args.zoneAdminApproved,
    createdAt: now,
    updatedAt: now,
  });

  await syncMatchroomMembers(ctx, matchroomId, normalizedPlayerUids);
  const insertedRoom = await ctx.db.get(matchroomId);
  if (insertedRoom) {
    await scheduleNextMatchroomLifecycle(ctx, insertedRoom);
    await scheduleNewMatchroomAreaNotifications(ctx, matchroomId, insertedRoom, args);
  }

  if (
    args.locationMode === "zone" &&
    normalizedPlayers.length >= args.maxPlayers &&
    Number(args.paymentReservedSlots || 0) >= args.maxPlayers
  ) {
    await dispatchZoneAdminRequestForFullMatchroom(ctx, matchroomId);
  }

  return matchroomId;
}

// Create a new matchroom
export const create = mutation({
  args: createMatchroomArgsValidator,
  returns: v.union(v.id("matchrooms"), v.object({ ok: v.literal(false), message: v.string(), code: v.string() })),
  handler: async (ctx, args) => {
    const actor = await requireVerifiedActor(ctx, args.hostUid);
    if (args.sourcePaymentOrderRefNum !== undefined) {
      throw new Error("Provider funding references are controlled by the payment service.");
    }
    assertCreatePaymentInputs(args);
    const actorUid = String(actor.convexUser._id);
    if (actorUid !== args.hostUid) {
      return matchroomCreateFailure(
        "You can only create a matchroom as yourself",
        "HOST_MISMATCH",
      );
    }

    const createResult = await createMatchroomFromValidatedArgs(ctx, args, {
      verifiedActor: actor,
      walletPrecheckHostUser: actor.convexUser,
    });
    if (isMatchroomCreateFailureResult(createResult)) {
      return createResult;
    }
    const matchroomId = createResult;

    // Persisted server pricing controls both first charge and exact retries.
    await chargeCreatedMatchroom(ctx, matchroomId, actor.convexUser._id);
    if (args.locationMode === "broadcast" && (args.broadcastAreas || []).length > 0) {
      await dispatchBroadcastZoneRequestsForMatchroom(ctx, matchroomId);
    }

    return matchroomId;
  },
});

// Guarded demo seeding must not call the authenticated public mutation with a
// fabricated actor. Keep the trusted entry point internal, limited to unpaid
// rows that are explicitly tagged as seed data, and reuse the exact production
// validation/member/lifecycle pipeline.
export const createSeededDemo = internalMutation({
  args: createMatchroomArgsValidator,
  handler: async (ctx, args) => {
    if (args.bookingSource !== "seed" || args.paymentStatus !== "unpaid") {
      throw new Error("Seeded matchrooms must be unpaid and tagged with bookingSource=seed.");
    }
    const result = await createMatchroomFromValidatedArgs(ctx, args, {
      trustedHostUid: true,
      allowDisabledGameForSeed: true,
    });
    if (isMatchroomCreateFailureResult(result)) {
      throw new Error(result.message || "Could not create seeded matchroom.");
    }
    if (args.locationMode === "broadcast" && (args.broadcastAreas || []).length > 0) {
      await dispatchBroadcastZoneRequestsForMatchroom(ctx, result);
    }
    return result;
  },
});

export const finalizePaidCreateFromProvider = internalMutation({
  args: {
    orderRefNum: v.string(),
    userId: v.id("users"),
    amount: v.number(),
    matchroomCreateArgs: v.object(createMatchroomArgsValidator),
  },
  returns: v.object({ ok: v.boolean(), matchroomId: v.id("matchrooms") }),
  handler: async (ctx, args) => {
    const payment = await requireLegacyFundingEvidence(ctx, args.orderRefNum, args.userId, "wallet_topup");
    const storedArgs = payment.providerPayload?.checkoutContext?.matchroomCreateArgs;
    if (!storedArgs || typeof storedArgs !== "object" || Array.isArray(storedArgs)) {
      throw new Error("Payment has no stored matchroom purchase purpose.");
    }
    if (String(storedArgs.hostUid) !== String(args.userId)) {
      throw new Error("Payment user does not match matchroom host.");
    }
    const expectedAmount = Number(storedArgs.paymentAmount);
    if (payment.amount !== args.amount || expectedAmount !== payment.amount
      || storedArgs.pricing?.currency !== "PKR" || (storedArgs.paymentCurrency != null && storedArgs.paymentCurrency !== "PKR")) {
      throw new Error("Payment amount does not match matchroom request.");
    }
    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("Payment user not found.");
    assertKycAccessAllowed(user, KYC_VERIFICATION_REQUIRED_MESSAGE);
    assertCreatePaymentInputs({ ...storedArgs, paymentStatus: "paid", paymentAmount: payment.amount });
    const matchroomId = await createMatchroomFromValidatedArgs(ctx, {
      ...storedArgs, paymentStatus: "paid", paymentAmount: payment.amount,
    }, {
      trustedHostUid: true,
      sourcePaymentOrderRefNum: args.orderRefNum,
    });
    await chargeCreatedMatchroom(ctx, matchroomId, args.userId, {
      provider: "easypaisa", orderRefNum: payment.orderRefNum, transactionId: String(payment._id),
    });
    if (storedArgs.locationMode === "broadcast" && (storedArgs.broadcastAreas || []).length > 0) {
      await dispatchBroadcastZoneRequestsForMatchroom(ctx, matchroomId);
    }
    return { ok: true, matchroomId };
  },
});

// Team Challenge: server-side creation of the linked, zone-owned matchroom once
// BOTH captains' funds are held and a venue is confirmed. Idempotent — returns
// the existing room if already linked. Enters the zone-admin approval pipeline
// (force-dispatch, since challenge "fullness" = both captains paid, not per-seat
// confirmation). Never throws on roster skill gates (captain player records are
// built defensively) so finalization cannot strand held funds.
export const createTeamChallengeMatchroom = internalMutation({
  args: { challengeId: v.id("teamChallenges") },
  handler: async (ctx, args) => {
    const challenge: any = await ctx.db.get(args.challengeId);
    if (!challenge) return { ok: false, reason: "challenge_not_found" };
    if (challenge.matchroomId) {
      return { ok: true, matchroomId: challenge.matchroomId, alreadyLinked: true };
    }

    const aHeld = String(challenge.teamAPaymentState || "unpaid") === "held";
    const bHeld = String(challenge.teamBPaymentState || "unpaid") === "held";
    if (!aHeld || !bHeld) return { ok: false, reason: "not_both_held" };

    const venue = challenge.confirmedVenue;
    if (!venue?.zoneId) return { ok: false, reason: "no_confirmed_venue" };

    const zone: any = await ctx.db.get(venue.zoneId as Id<"zones">);
    if (!zone || zone.status !== "active") return { ok: false, reason: "zone_unavailable" };
    const choices = challenge.captainVenueChoices || {};
    const captainAChoice = choices[String(challenge.captainAUid)];
    const captainBChoice = choices[String(challenge.captainBUid)];
    if (
      challenge.status !== "venue_confirmed"
      || !captainAChoice?.zoneId
      || captainAChoice.zoneId !== captainBChoice?.zoneId
      || captainAChoice.zoneId !== venue.zoneId
      || String(captainAChoice.branchId || "") !== String(captainBChoice?.branchId || "")
      || String(captainAChoice.branchId || "") !== String(venue.branchId || "")
    ) {
      return { ok: false, reason: "venue_agreement_changed" };
    }
    const zoneOwnerUid = zone.ownerUid ? String(zone.ownerUid) : undefined;

    const game = String(challenge.gameKey || challenge.game || "");
    const teamSize = Math.max(1, Math.floor(Number(challenge.maxPlayers || 0) / 2) || 1);
    const maxPlayers = Math.max(2, Number(challenge.maxPlayers || teamSize * 2));
    const perPlayer = Math.max(0, Number(challenge.pricePerPlayer || 0));
    const now = Date.now();
    const scheduledStartAt = typeof challenge.scheduledAt === "number" ? challenge.scheduledAt : undefined;

    const buildLineupPlayer = async (uid: any, fallbackName: any, teamLetter: "A" | "B") => {
      const user = uid ? await resolveUserByAnyId(ctx, String(uid)) : null;
      if (!user) return null;
      const resolvedUid = String(user._id);
      const skill = user ? getSkillScoreForGame(user, game) : null;
      const isCaptain = resolvedUid === String(teamLetter === "A" ? challenge.captainAUid : challenge.captainBUid);
      return {
        uid: resolvedUid,
        username: String(user?.username || user?.fullName || (isCaptain ? fallbackName : "Player")),
        joinedAt: now,
        role: isCaptain ? "Captain" : `Team ${teamLetter}`,
        skillTier: typeof skill?.tier === "string" ? skill.tier : undefined,
      };
    };
    const lineupA = Array.isArray(challenge.lineupA) ? Array.from(new Set(challenge.lineupA.map(String))) : [];
    const lineupB = Array.isArray(challenge.lineupB) ? Array.from(new Set(challenge.lineupB.map(String))) : [];
    if (
      lineupA.length !== teamSize
      || lineupB.length !== teamSize
      || !lineupA.includes(String(challenge.captainAUid))
      || !lineupB.includes(String(challenge.captainBUid))
    ) {
      return { ok: false, reason: "invalid_lineup" };
    }
    const teamAPlayers = (await Promise.all(
      lineupA.map((uid) => buildLineupPlayer(uid, challenge.captainAName, "A")),
    )).filter(Boolean) as any[];
    const teamBPlayers = (await Promise.all(
      lineupB.map((uid) => buildLineupPlayer(uid, challenge.captainBName, "B")),
    )).filter(Boolean) as any[];
    if (teamAPlayers.length !== teamSize || teamBPlayers.length !== teamSize) {
      return { ok: false, reason: "lineup_user_missing" };
    }
    const players = [...teamAPlayers, ...teamBPlayers];
    const playerUids = Array.from(new Set(players.map((p) => p.uid)));
    await assertRosterHasNoBlockedPair(ctx, playerUids);

    const buildSlots = (teamLetter: "A" | "B", lineupPlayers: any[]) => lineupPlayers.map((player, index) => ({
      slotId: `${teamLetter}${index + 1}`,
      uid: player.uid,
      user: { uid: player.uid, username: player.username, skillTier: player.skillTier },
      status: "confirmed" as const,
      role: player.role,
    }));

    const skillStats = await buildRoomSkillStats(ctx, game, playerUids);
    const slotsA = buildSlots("A", teamAPlayers);
    const slotsB = buildSlots("B", teamBPlayers);
    const captainA = teamAPlayers.find((player) => player.uid === String(challenge.captainAUid))!;
    const captainB = teamBPlayers.find((player) => player.uid === String(challenge.captainBUid))!;
    const lockAt = getMatchroomLockAt(scheduledStartAt) || undefined;
    const durationMinutes = getAuthoritativeMatchDurationMinutes({
      game,
      seriesType: challenge.seriesType,
    });
    try {
      await assertBranchOperatingHoursAvailable(ctx, {
        zoneId: venue.zoneId,
        zone,
        branchId: venue.branchId,
        scheduledStartAt,
        durationMinutes,
      });
      await assertZoneResourceCapacityAvailable(ctx, {
        zoneId: venue.zoneId,
        branchId: venue.branchId,
        game,
        selectedZoneRateKey: challenge.zoneRateKey,
        scheduledStartAt,
        durationMinutes,
      });
    } catch (error: any) {
      return { ok: false, reason: "venue_time_unavailable", message: String(error?.message || MATCHROOM_VENUE_TIME_CONFLICT_MESSAGE) };
    }

    const matchroomId = await ctx.db.insert("matchrooms", {
      hostUid: captainA.uid,
      hostName: captainA.username,
      game,
      title: `${challenge.challengerTeamName || "Team A"} vs ${challenge.opponentTeamName || "Team B"}`,
      status: "open",
      maxPlayers,
      currentPlayers: maxPlayers,
      players,
      playerUids,
      location: venue.venueName || zone.name || "Zone",
      locationMode: "zone" as any,
      zoneId: String(venue.zoneId),
      branchId: venue.branchId,
      zoneOwnerUid,
      scheduledDate: challenge.scheduledDate,
      scheduledTime: challenge.scheduledTime,
      scheduledStartAt,
      durationMinutes,
      lockAt,
      lifecycleDueAt: getLifecycleDueAt({
        status: "open",
        bookingSource: "team_challenge",
        maxPlayers,
        playerUids,
        slotsA,
        slotsB,
        scheduledStartAt,
        durationMinutes,
        lockAt,
        locationMode: "zone",
        zoneId: String(venue.zoneId),
        zoneAdminApproved: false,
      }, now),
      pricing: { perPlayer, currency: "PKR" },
      selectedZoneRateKey: challenge.zoneRateKey,
      slotsA,
      slotsB,
      captainUidA: captainA.uid,
      captainUidB: captainB.uid || undefined,
      format: challenge.format,
      seriesType: challenge.seriesType,
      teamMode: "team" as any,
      teamId: challenge.challengerTeamId ? String(challenge.challengerTeamId) : undefined,
      teamName: challenge.challengerTeamName,
      reservedSlots: maxPlayers,
      bookingSource: "team_challenge",
      paymentStatus: "paid" as any,
      // Match the venue gross to the sum of the two captain holds exactly
      // (each side holds ceil(perPlayer × teamSize)), avoiding a 1-PKR drift
      // from ceil(perPlayer × maxPlayers) on fractional/odd cases.
      paymentAmount: 2 * Math.ceil(perPlayer * teamSize),
      paymentReservedSlots: maxPlayers,
      paymentCurrency: "PKR",
      avgSkillScoreLive: skillStats.avgSkillScoreLive,
      totalSkillSum: skillStats.totalSkillSum,
      ratedPlayerCount: skillStats.ratedPlayerCount,
      zoneAdminApproved: false,
      createdAt: now,
      updatedAt: now,
    });

    await syncMatchroomMembers(ctx, matchroomId, playerUids);
    const insertedRoom = await ctx.db.get(matchroomId);
    if (insertedRoom) await scheduleNextMatchroomLifecycle(ctx, insertedRoom);

    await ctx.db.patch(args.challengeId, withTeamChallengeLifecycleDueAt(challenge, {
      matchroomId,
      status: "admin_pending",
      zoneId: venue.zoneId as Id<"zones">,
      zoneName: venue.venueName,
      updatedAt: now,
    }, now));

    await dispatchZoneAdminRequestForFullMatchroom(ctx, matchroomId, { force: true });

    return { ok: true, matchroomId };
  },
});

export const getSettlementSummary = query({
  args: { matchroomId: v.id("matchrooms") },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return null;
    await requireRoomActor(ctx, room, ["host", "captain", "participant", "zoneOwner"]);
    return {
      matchroomId: String(args.matchroomId),
      grossAmount: await getMatchroomGrossAmount(ctx, room),
      currency: room.paymentCurrency || room.pricing?.currency || "PKR",
      merchantSettlementStatus: room.merchantSettlementStatus || "pending",
      merchantSettlementAt: room.merchantSettlementAt || null,
      merchantSettlementAmount: room.merchantSettlementAmount || null,
      merchantSettlementReference: room.merchantSettlementReference || null,
      venuePayoutStatus: room.venuePayoutStatus || "pending",
      venuePayoutAt: room.venuePayoutAt || null,
      venuePayoutAmount: room.venuePayoutAmount || null,
      venuePayoutReference: room.venuePayoutReference || null,
    };
  },
});

// Join matchroom
export const join = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    uid: v.string(),
    username: v.string(),
    role: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireVerifiedActor(ctx, args.uid);
    const actorUid = String(actor.convexUser._id);

    if (actorUid !== args.uid) {
      throw new Error("You can only join a matchroom as yourself");
    }

    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");

    if (isRoomExpired(room)) {
      throw new Error("This matchroom has expired.");
    }

    if (isJoinLocked(room)) {
      throw new Error("This matchroom is locked (no new players allowed).");
    }

    if (room.playerUids.includes(actorUid)) {
      throw new Error("You are already in this matchroom.");
    }
    await assertUserCanJoinRoom(ctx, actor.convexUser._id, room);

    const nextPlayer = await createPlayerRecord(
      ctx,
      room.game,
      actorUid,
      args.username,
      Date.now(),
      args.role || "Flex",
    );
    const nextPlayers = [...room.players, nextPlayer];
    const nextPlayerUids = [...room.playerUids, actorUid];
    const skillStats = await buildRoomSkillStats(ctx, room.game, nextPlayerUids);
    const willBeFull = nextPlayers.length >= room.maxPlayers;

    const roomPatch = withLifecycleDueAt(room, {
      players: nextPlayers,
      playerUids: nextPlayerUids,
      currentPlayers: nextPlayers.length,
      updatedAt: Date.now(),
      avgSkillScoreLive: skillStats.avgSkillScoreLive,
      totalSkillSum: skillStats.totalSkillSum,
      ratedPlayerCount: skillStats.ratedPlayerCount,
      ...(willBeFull
        ? { status: "locked" as const, isLocked: true, lockedAt: Date.now() }
        : {}),
    });
    await ctx.db.patch(args.matchroomId, roomPatch);

    await syncMatchroomMembers(ctx, args.matchroomId, nextPlayerUids);

    if (willBeFull && room.locationMode === "broadcast") {
      await dispatchBroadcastZoneRequestsForMatchroom(ctx, args.matchroomId);
    }

    return { ok: true, willBeFull };
  },
});

// Urgent replacement notifications: when a player makes a PERMITTED leave (i.e.
// before lock) within URGENT_REPLACEMENT_WINDOW_MS of the lock time and the roster
// was full, alert the captains/host (invite a friend) and the zone admin
// (accommodate a walk-in). Lock stays authoritative — this never fires for a leave
// that was blocked. See the 24h-lock vs "1 hour before match" note in the tracker.
async function notifyUrgentReplacementOnLeave(
  ctx: any,
  room: any,
  matchroomId: Id<"matchrooms">,
  leavingUid: string,
) {
  const now = Date.now();
  const lockAt = getRoomLockAtMs(room);
  const withinUrgentWindow =
    typeof lockAt === "number" &&
    lockAt > now &&
    lockAt - now <= URGENT_REPLACEMENT_WINDOW_MS;
  // Only meaningful when a previously-full roster just opened a seat.
  if (!withinUrgentWindow || !isRosterFull(room)) return;

  const mIdStr = String(matchroomId);
  const route = `/matchrooms/${mIdStr}`;
  const leaving = String(leavingUid);

  // 1) Captains / host — invite a replacement from friends.
  const captainAuthIds = Array.from(
    new Set(
      [room.hostUid, room.captainUidA, room.captainUidB]
        .filter(Boolean)
        .map((value: any) => String(value))
        .filter((value: string) => value !== leaving),
    ),
  );
  for (const authId of captainAuthIds) {
    const users = await ctx.db
      .query("users")
      .withIndex("by_authId", (q: any) => q.eq("authId", authId))
      .take(1);
    if (users.length === 0) continue;
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.replacement_needed",
      toUid: users[0]._id,
      status: "pending",
      dedupeKey: `match.replacement_needed:${mIdStr}:${leaving}:${String(users[0]._id)}`,
      dedupePolicy: "upsert_active",
      matchroomId,
      route,
      title: "Replacement needed",
      body: "A player left close to the match time. Invite a replacement from your friends as soon as possible.",
      data: { matchroomId: mIdStr, leavingUid: leaving, href: route },
    });
  }

  // 2) Zone admin — accommodate one walk-in (only for zone-linked matchrooms).
  if (room.zoneOwnerUid) {
    const owner = await resolveUserByAnyId(ctx, String(room.zoneOwnerUid));
    if (owner?._id && String(owner._id) !== leaving) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.walkin_replacement_needed",
        toUid: owner._id,
        status: "pending",
        recipientRole: "zone_admin",
        dedupeKey: `match.walkin_replacement_needed:${mIdStr}:${leaving}:${String(owner._id)}`,
        dedupePolicy: "upsert_active",
        matchroomId,
        route,
        title: "Walk-in replacement needed",
        body: "A player left close to match time. Please try to accommodate one walk-in player for this matchroom.",
        data: { matchroomId: mIdStr, leavingUid: leaving, href: route },
      });
    }
  }
}

// Leave matchroom
export const leave = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    uid: v.string(),
    expectedCancellationContribution: v.optional(v.number()),
    expectedCancellationCharge: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const actor = await requireVerifiedActor(ctx, args.uid);
    if (String(actor.convexUser._id) !== String(args.uid)) {
      throw new Error("You can only leave as yourself.");
    }

    if (isLeaveLocked(room)) {
      throw new Error(MATCHROOM_LOCKED_MESSAGE);
    }

    // The original host may be the only player on Team A and also its captain.
    // In that state leaving would remove the room's last participant and the
    // original host identity together. Keep the room/resources intact and do
    // not reach the cancellation-charge path below.
    const actorIsOriginalHost = String(room.hostUid || "") === String(actor.convexUser._id);
    const actorIsTeamACaptain = getTeamACaptainUid(room) === String(actor.convexUser._id);
    if (actorIsOriginalHost && actorIsTeamACaptain) {
      const sideASlots = Array.isArray(room.slotsA) ? room.slotsA : [];
      const confirmedSideA = sideASlots.filter((slot: any) => slot.status === "confirmed")
        .map((slot: any) => String(slot.uid || slot.user?.uid || slot.reservedForUid || slot.reservedFor?.uid || ""))
        .filter(Boolean);
      const sideAPlayers = (room.players || []).filter((player: any) => {
        const side = String(player.team || player.side || player.role || "").toUpperCase();
        return side === "A" || side === "TEAM A" || confirmedSideA.includes(String(player.uid || ""));
      });
      const actorOnSideA = sideAPlayers.some((player: any) => String(player.uid || "") === String(actor.convexUser._id));
      if (actorOnSideA && sideAPlayers.length <= 1) {
        throw new Error("As the matchroom host and last player on your team, you can’t leave this matchroom. Please contact MatchHai Support if you need help.");
      }
    }

    const leaverIntents = await ctx.db
      .query("bookingIntents")
      .withIndex("by_createdByUid_matchroomId", (q: any) =>
        q.eq("createdByUid", actor.convexUser._id).eq("matchroomId", args.matchroomId),
      )
      .take(20);
    const heldIntents = leaverIntents.filter((intent: any) => intent.heldStatus === "held" && intent.heldReference);
    for (const intent of leaverIntents.filter((row: any) => row.heldStatus === "held")) {
      const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
      if (!intent.heldReference || !Number.isSafeInteger(amount) || amount <= 0) {
        throw new Error("Held booking funds have incomplete settlement evidence and require financial review.");
      }
    }
    const contribution = heldIntents.reduce((sum: number, intent: any) =>
      sum + Number(intent.heldAmount || intent.pricing?.totalCost || 0), 0);
    const cancellationCharge = heldIntents.reduce((sum: number, intent: any) => {
      const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
      return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 0.1) : 0);
    }, 0);
    if (contribution > 0 && (
      args.expectedCancellationContribution !== contribution ||
      args.expectedCancellationCharge !== cancellationCharge
    )) {
      throw new Error("Your booking contribution changed. Refresh the matchroom and review the updated cancellation amount.");
    }

    const updatedPlayers = room.players.filter((p) => p.uid !== args.uid);
    const updatedUids = room.playerUids.filter((uid) => uid !== args.uid);

    const releaseSlot = (slots: any[]) =>
      slots.map((s: any) => {
        if (s.uid === args.uid || s.reservedFor?.uid === args.uid || s.reservedForUid === args.uid) {
          return {
            slotId: s.slotId,
            status: "open" as const,
            role: s.role,
          };
        }
        return s;
      });

    const updatedSlotsA = releaseSlot(room.slotsA || []);
    const updatedSlotsB = releaseSlot(room.slotsB || []);
    const skillStats = await buildRoomSkillStats(ctx, room.game, updatedUids);

    const isCaptainA = getTeamACaptainUid(room) === args.uid;
    const isCaptainB = String(room.captainUidB || "") === args.uid;
    let successor: any = null;
    let successorTeam: "A" | "B" | null = null;
    if (isCaptainA || isCaptainB) {
      const eligibleSlots = isCaptainA ? updatedSlotsA : updatedSlotsB;
      const slotUids = new Set(eligibleSlots
        .filter((slot: any) => slot.status === "confirmed")
        .map((slot: any) => String(slot.uid || slot.user?.uid || ""))
        .filter(Boolean));
      const candidates = (room.players || [])
        .filter((player: any) => String(player.uid || "") !== args.uid && updatedUids.includes(String(player.uid || "")))
        .filter((player: any) => !eligibleSlots.length || slotUids.has(String(player.uid || "")))
        .sort((left: any, right: any) => {
          const timeOrder = Number(left.joinedAt || 0) - Number(right.joinedAt || 0);
          return timeOrder || String(left.uid || "").localeCompare(String(right.uid || ""));
        });
      successor = candidates[0] || null;
      successorTeam = successor ? (isCaptainA ? "A" : "B") : null;
    }

    const roomPatch: any = {
      players: updatedPlayers,
      playerUids: updatedUids,
      currentPlayers: updatedPlayers.length,
      slotsA: updatedSlotsA,
      slotsB: updatedSlotsB,
      updatedAt: Date.now(),
      avgSkillScoreLive: skillStats.avgSkillScoreLive,
      totalSkillSum: skillStats.totalSkillSum,
      ratedPlayerCount: skillStats.ratedPlayerCount,
    };
    if (successor && successorTeam === "A") roomPatch.captainUidA = String(successor.uid);
    if (successor && successorTeam === "B") roomPatch.captainUidB = String(successor.uid);
    if (!successor && isCaptainA) roomPatch.captainUidA = undefined;
    if (!successor && isCaptainB) roomPatch.captainUidB = undefined;

    await ctx.db.patch(args.matchroomId, withLifecycleDueAt(room, roomPatch));

    await syncMatchroomMembers(ctx, args.matchroomId, updatedUids);

    if (successor && successorTeam) {
      const successorUser = await resolveUserByAnyId(ctx, String(successor.uid));
      if (successorUser) {
        await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
          type: "match.captain_transferred",
          toUid: successorUser._id,
          fromUid: actor.convexUser._id,
          fromUsername: actor.convexUser.username || actor.convexUser.fullName || "Player",
          status: "accepted",
          dedupeKey: `match.captain_succession:${String(args.matchroomId)}:${String(successorUser._id)}:${successorTeam}`,
          dedupePolicy: "replace_active",
          matchroomId: args.matchroomId,
          route: `/matchrooms/${String(args.matchroomId)}`,
          title: "You are now captain",
          body: `You became captain of ${room.title} after the previous captain left.`,
          data: { matchroomId: String(args.matchroomId), team: successorTeam },
        });
      }
    }

    // Leaving before lock returns the player's held booking funds to their
    // MatchHai wallet. releaseBookingIntentHold is idempotent (guards on
    // heldStatus === "held") and flips the intent to "released" so the
    // scheduled captureBookingIntentHold later no-ops instead of charging a
    // player who is no longer in the room. It also notifies the player + super
    // admins. Hosts who paid at create time have no booking intent, so nothing
    // is released for them.
    for (const intent of leaverIntents) {
      if (intent.heldStatus === "held") {
        const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
        const charge = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 0.1) : 0;
        if (charge > 0 && intent.heldReference) {
          const reference = `booking_leave:${String(args.matchroomId)}:${String(intent._id)}`;
          const settlement = await ctx.runMutation(internal.wallet.settleBookingCancellationCharge, {
            userId: actor.convexUser._id,
            amount,
            charge,
            reference,
            originalHoldReference: intent.heldReference,
            matchroomId: args.matchroomId,
            intentId: intent._id,
          });
          await ctx.db.patch(intent._id, {
            heldStatus: "released",
            heldReleasedAt: Date.now(),
            status: "cancelled",
            updatedAt: Date.now(),
          });
          await notifyBookingWalletCredit(ctx, {
            intent,
            amount: settlement.returnedAmount,
            kind: "released",
            reason: "voluntary_leave_with_cancellation_charge",
          });
        } else {
          await releaseBookingIntentHold(ctx, intent, "left_before_lock");
        }
      }
    }

    // Only when a player actually left (a seat opened), consider urgent replacement.
    if (updatedPlayers.length < room.players.length) {
      await notifyUrgentReplacementOnLeave(ctx, room, args.matchroomId, args.uid);
    }

    return { ok: true };
  },
});

// Update matchroom status
export const updateStatus = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    status: v.union(
      v.literal("open"),
      v.literal("in-progress"),
      v.literal("completed"),
      v.literal("locked"),
      v.literal("expired"),
      v.literal("cancelled")
    ),
  },
  handler: async (ctx, args) => {
    const updateData: any = {
      status: args.status,
      updatedAt: Date.now(),
    };
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    await requireRoomActor(ctx, room, args.status === "cancelled" ? ["host", "captain", "zoneOwner"] : ["captain"]);

    if (args.status === "cancelled" && isLeaveLocked(room)) {
      throw new Error("Ordinary cancellation is unavailable after venue confirmation or within 24 hours of kickoff.");
    }

    if (args.status === "completed") {
      const result = await completeMatchroomForResultVerification(ctx, args.matchroomId, room);
      if (!result.ok) {
        throw new Error(`Matchroom cannot complete: ${result.reason}`);
      }
      return true;
    }

    if (args.status === "in-progress") {
      const validation = canStartMatchroom(room, Date.now());
      if (!validation.ok) {
        if (shouldExpireForNotFull(room, Date.now())) {
          await expireMatchroomForInvalidLifecycle(ctx, args.matchroomId, room, "scheduled_start_roster_incomplete");
        }
        throw new Error(`Matchroom cannot start: ${validation.reason}`);
      }
      updateData.startTime = room.startTime || room.scheduledStartAt || Date.now();
      updateData.startedAt = Date.now();
      updateData.startedWithFullRoster = true;
      updateData.startedPlayerCount = getConfirmedPlayerCount(room);
      updateData.captainUidA = getTeamACaptainUid(room) || undefined;
    }
    if (args.status === "locked") {
      updateData.isLocked = true;
      updateData.lockedAt = Date.now();
    }

    await ctx.db.patch(args.matchroomId, withLifecycleDueAt(room, updateData));
    if (args.status === "in-progress") {
      await captureHeldBookingIntentsForMatchroom(ctx, args.matchroomId);
    }
    if (args.status === "cancelled" || args.status === "expired") {
      await releaseAllocatedResourcesForMatchroom(ctx, args.matchroomId, room);
      await expireBookingIntentsForMatchroom(ctx, args.matchroomId, `matchroom_${args.status}`);
      await expirePendingMatchroomNotifications(ctx, args.matchroomId, `matchroom_${args.status}`);
      await releaseHeldBookingIntentsForMatchroom(ctx, args.matchroomId, `matchroom_${args.status}`);
      await refundCapturedBookingIntentsForMatchroom(ctx, args.matchroomId, `matchroom_${args.status}`);
      // Team Challenge: return both captains' held funds to their wallets.
      await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
        matchroomId: args.matchroomId,
        action: "release",
        reason: `matchroom_${args.status}`,
      });
      if (args.status === "cancelled" || args.status === "expired") {
        await assertMatchroomCancellationFundsSettled(ctx, args.matchroomId);
      }
      if (args.status === "cancelled") {
        await refundDirectMatchroomCreatePayment(ctx, args.matchroomId, "matchroom_cancelled");
        await notifyMatchroomCancelledPlayers(ctx, room, args.matchroomId, `matchroom_${args.status}`);
      }
    }
    return true;
  },
});

// Start match
export const startMatch = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    hostUid: v.string(),
    team2Captain: v.optional(v.string()),
    initialRatings: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const actor = await requireVerifiedActor(ctx, args.hostUid);
    if (String(actor.convexUser._id) !== String(args.hostUid)) throw new Error("You can only start as yourself.");
    await requireRoomActor(ctx, room, ["captain"]);
    const validation = canStartMatchroom(room, Date.now());
    if (!validation.ok) {
      if (shouldExpireForNotFull(room, Date.now())) {
        await expireMatchroomForInvalidLifecycle(ctx, args.matchroomId, room, "scheduled_start_roster_incomplete");
      }
      throw new Error(`Matchroom cannot start: ${validation.reason}`);
    }
    const startTime = room.startTime || room.scheduledStartAt || Date.now();
    await ctx.db.patch(args.matchroomId, withLifecycleDueAt(room, {
      status: "in-progress",
      startTime,
      startedAt: Date.now(),
      startedWithFullRoster: true,
      startedPlayerCount: getConfirmedPlayerCount(room),
      captainUidA: args.hostUid,
      captainUidB: args.team2Captain,
      updatedAt: Date.now(),
    }));
    await captureHeldBookingIntentsForMatchroom(ctx, args.matchroomId);

    return { ok: true };
  },
});

// Submit captain report
export const submitCaptainReport = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    captainUid: v.string(),
    winner: v.union(v.literal("team1"), v.literal("team2")),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const actor = await requireVerifiedActor(ctx, args.captainUid);
    if (String(actor.convexUser._id) !== String(args.captainUid)) throw new Error("You can only submit your own captain report.");
    if (room.status !== "completed") throw new Error("Results can only be submitted after match completion");
    const assignedCaptains = [getTeamACaptainUid(room), String(room.captainUidB || "")].filter(Boolean);
    if (!assignedCaptains.includes(String(actor.convexUser._id))) throw new Error("Only an assigned team captain can submit a match result.");
    const verificationValidation = canEnterResultVerification(room);
    if (!verificationValidation.ok) {
      return await markInvalidResultVerificationForAdminReview(
        ctx,
        args.matchroomId,
        room,
        verificationValidation.reason,
      );
    }

    const rv = room.resultVerification || { status: "pending" as const };
    if (rv.status === "resolved") return { ok: true, status: "resolved", winner: rv.finalWinner };

    const { team1Captain, team2Captain } = resolveResultCaptains(room, rv);

    const captainKey = args.captainUid === team1Captain
      ? "team1Captain"
      : args.captainUid === team2Captain
        ? "team2Captain"
        : null;

    if (!captainKey) throw new Error("Only captains can submit a report");

    const captainReports: any = { ...rv.captainReports };
    captainReports[captainKey] = {
      result: args.winner,
      timestamp: Date.now(),
    };
    const nextRv = {
      status: rv.status || "pending",
      team1Captain,
      team2Captain,
      captainReports,
      participantVotes: rv.participantVotes,
      deadline: rv.deadline,
      votes: rv.votes,
      finalWinner: rv.finalWinner,
      resolvedAt: rv.resolvedAt,
      resolutionSource: rv.resolutionSource,
    };

    const team1Report = captainReports.team1Captain?.result;
    const team2Report = captainReports.team2Captain?.result;
    if (team1Report && team2Report) {
      if (team1Report === team2Report) {
        return await finalizeMatchroomResult(
          ctx,
          args.matchroomId,
          room,
          nextRv,
          team1Report,
          "captain_agreement",
        );
      }

      const participantUids = getMatchroomPlayerUids(room);
      if (participantUids.length <= 2) {
        return await markInvalidResultVerificationForAdminReview(
          ctx,
          args.matchroomId,
          { ...room, resultVerification: nextRv },
          "captain_reports_disagree",
        );
      }

      nextRv.status = "participant_vote";
      nextRv.deadline = rv.deadline || Date.now() + ONE_DAY_MS;
      nextRv.participantVotes = rv.participantVotes || {};
    }

    await ctx.db.patch(args.matchroomId, {
      resultVerification: nextRv,
      updatedAt: Date.now(),
    });

    if (nextRv.status === "participant_vote") {
      await notifyResultDisputed(ctx, room, args.matchroomId);
    }

    return { ok: true, status: nextRv.status };
  },
});

// Submit participant vote
export const submitParticipantVote = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    participantUid: v.string(),
    vote: v.union(v.literal("team1"), v.literal("team2"), v.literal("unknown")),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const actor = await requireVerifiedActor(ctx, args.participantUid);
    if (String(actor.convexUser._id) !== String(args.participantUid)) throw new Error("You can only submit your own vote.");
    const verificationValidation = canEnterResultVerification(room);
    if (!verificationValidation.ok) {
      return await markInvalidResultVerificationForAdminReview(
        ctx,
        args.matchroomId,
        room,
        verificationValidation.reason,
      );
    }

    const rv = room.resultVerification || { status: "pending" as const };
    if (rv.status === "resolved") return { ok: true, status: "resolved", winner: rv.finalWinner };
    if (rv.status !== "participant_vote") throw new Error("Participant voting is not active");

    const participantUids = getMatchroomPlayerUids(room);
    if (!participantUids.includes(String(args.participantUid))) {
      throw new Error("Only match participants can vote on this result");
    }

    const participantVotes = { ...rv.participantVotes, [args.participantUid]: args.vote };
    const team1Votes = Object.values(participantVotes).filter((vote) => vote === "team1").length;
    const team2Votes = Object.values(participantVotes).filter((vote) => vote === "team2").length;
    const submittedCount = participantUids.filter((uid) => participantVotes[uid] && participantVotes[uid] !== "unknown").length;
    const majority = Math.floor(participantUids.length / 2) + 1;
    const nextRv = {
      status: "participant_vote" as const,
      team1Captain: rv.team1Captain,
      team2Captain: rv.team2Captain,
      captainReports: rv.captainReports,
      participantVotes,
      deadline: rv.deadline,
      votes: rv.votes,
      finalWinner: rv.finalWinner,
      resolvedAt: rv.resolvedAt,
      resolutionSource: rv.resolutionSource,
    };

    if (team1Votes >= majority || team2Votes >= majority) {
      return await finalizeMatchroomResult(
        ctx,
        args.matchroomId,
        room,
        nextRv,
        team1Votes >= majority ? "team1" : "team2",
        "participant_majority",
      );
    }

    if (submittedCount >= participantUids.length && team1Votes !== team2Votes) {
      return await finalizeMatchroomResult(
        ctx,
        args.matchroomId,
        room,
        nextRv,
        team1Votes > team2Votes ? "team1" : "team2",
        "participant_all_votes",
      );
    }

    if (submittedCount >= participantUids.length && team1Votes === team2Votes) {
      return await markInvalidResultVerificationForAdminReview(
        ctx,
        args.matchroomId,
        { ...room, resultVerification: nextRv },
        "participant_vote_tied",
      );
    }

    await ctx.db.patch(args.matchroomId, {
      resultVerification: nextRv,
      updatedAt: Date.now(),
    });

    return { ok: true, status: "participant_vote" };
  },
});

// Super-admin resolution of a disputed / admin_review result. Routes through the
// single finalize chokepoint with source "admin_resolved" so ELO is applied with
// the reduced admin K-factor (audit A-I6 — previously admin_review was a dead end
// that never finalized or rated). Only a super-admin may call this.
export const resolveMatchroomResultByAdmin = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    winner: v.union(v.literal("team1"), v.literal("team2")),
  },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);

    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");

    const rv = room.resultVerification || { status: "pending" as const };
    if (rv.status === "resolved") {
      return { ok: true, status: "resolved", winner: rv.finalWinner };
    }

    return await finalizeMatchroomResult(
      ctx,
      args.matchroomId,
      room,
      rv,
      args.winner,
      "admin_resolved",
    );
  },
});

export const getPendingResultForUser = query({
  args: {
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    const uidCandidates = getActorUidCandidates(actor);
    const completedRooms = await getRecentRoomsForUidCandidates(
      ctx,
      uidCandidates,
      new Set(["completed"]),
    );

    for (const room of completedRooms) {
      const participantUids = getMatchroomPlayerUids(room);
      const isParticipant = participantUids.some((uid) => uidCandidates.includes(String(uid)));
      if (!isParticipant) continue;
      if (!canEnterResultVerification(room).ok) continue;

      const rv = room.resultVerification || { status: "pending" as const };
      if (rv.status === "resolved") continue;

      const { team1Captain, team2Captain } = resolveResultCaptains(room, rv);
      const isTeam1Captain = uidCandidates.includes(team1Captain);
      const isTeam2Captain = uidCandidates.includes(team2Captain);

      if (rv.status === "pending") {
        if (isTeam1Captain && !rv.captainReports?.team1Captain) {
          return { room, phase: "captain", captainSlot: "team1Captain" };
        }
        if (isTeam2Captain && !rv.captainReports?.team2Captain) {
          return { room, phase: "captain", captainSlot: "team2Captain" };
        }
      }

      if (rv.status === "participant_vote") {
        const hasVoted = uidCandidates.some((uid) => Boolean(rv.participantVotes?.[uid]));
        if (!hasVoted) {
          return { room, phase: "participant", captainSlot: null };
        }
      }
    }

    return null;
  },
});

// Admin cancel matchroom
// Shared admin-cancellation logic. Callers MUST authorize the actor before invoking
// this (the public `adminCancel` mutation below and the super-admin-gated report
// moderation wrapper in `admin.ts` both do). Cancels the room, expires/refunds any
// booking intents, and notifies every player.
export async function performAdminCancel(
  ctx: any,
  args: {
    matchroomId: Id<"matchrooms">;
    adminUid: string;
    reason: string;
    note?: string;
  },
) {
  const room = await ctx.db.get(args.matchroomId);
  if (!room) throw new Error("Matchroom not found");

  // A completed venue payout is recoverable only through the same wallet
  // ledger used for other debits. The mutation is atomic: if the venue has
  // already spent these funds, cancellation and player refunds do not partly
  // apply and the admin can route the case for financial review.
  if (room.venuePayoutStatus === "paid" && Number(room.venuePayoutAmount || 0) > 0) {
    const priorRoomWalletRows = await ctx.db.query("walletTransactions")
      .withIndex("by_metadata_matchroomId", (q: any) => q.eq("metadata.matchroomId", String(room._id)))
      .take(513);
    if (priorRoomWalletRows.length > 512 || priorRoomWalletRows.some((row: any) => row.type === "refund" && row.status === "completed" && row.metadata?.source === "booking_support_manual_refund")) {
      throw new Error("Cancellation after an individual Booking Support refund requires financial review to prevent duplicate payout recovery.");
    }
    const owner = room.zoneOwnerUid ? await resolveUserByAnyId(ctx, String(room.zoneOwnerUid)) : null;
    if (!owner) throw new Error("Venue payout recovery requires financial review: venue owner not found.");
    const originalPayoutReference = room.venuePayoutReference || `venue_payout:${String(args.matchroomId)}`;
    const originalPayoutRows = await ctx.db.query("walletTransactions")
      .withIndex("by_reference", (q: any) => q.eq("reference", originalPayoutReference))
      .take(2);
    const originalPayout = originalPayoutRows[0];
    if (originalPayoutRows.length !== 1 || !originalPayout || originalPayout.userId !== owner._id || originalPayout.type !== "deposit") {
      throw new Error("Venue payout recovery requires financial review: original payout evidence is missing.");
    }
    const grossAmount = Number(originalPayout.metadata?.grossAmount);
    const commissionAmount = Number(originalPayout.metadata?.platformShareAmount);
    const payoutAmount = Number(originalPayout.amount);
    if (
      !Number.isFinite(grossAmount) || grossAmount <= 0 ||
      !Number.isFinite(commissionAmount) || commissionAmount < 0 ||
      !Number.isFinite(payoutAmount) || payoutAmount !== Number(room.venuePayoutAmount) ||
      Math.abs(grossAmount - payoutAmount - commissionAmount) > 0.01
    ) {
      throw new Error("Venue payout recovery requires financial review: payout commission evidence is missing or inconsistent.");
    }
    await deductWalletFunds(ctx, {
      userId: owner._id,
      amount: Number(room.venuePayoutAmount),
      reference: `venue_payout_recovery:${String(args.matchroomId)}`,
      metadata: {
        source: "matchroom_admin_cancellation_payout_recovery",
        matchroomId: String(args.matchroomId),
        originalPayoutReference,
        originalPayoutAmount: Number(room.venuePayoutAmount),
        grossAmount,
        platformShareAmount: commissionAmount,
        platformCommissionRecovery: commissionAmount,
        platformCommissionTreatment: "allocated_to_player_refund",
        adminUid: args.adminUid,
        reason: args.reason || "admin_cancel",
        note: args.note || "",
      },
    }, { allowInternalUserId: true });
    const payoutCreatedAt = Number(originalPayout.createdAt || Date.now());
    const payoutReferenceText = String(originalPayoutReference);
    const revenueIdentity = `commission_recognized:${payoutReferenceText}`;
    await recordMatchhaiRevenueEvent(ctx, {
      idempotencyKey: revenueIdentity,
      eventType: "commission_recognized",
      amountMinor: Math.round(commissionAmount * 100),
      matchroomId: args.matchroomId,
      sourceReference: payoutReferenceText,
      walletTransactionId: originalPayout._id,
      createdAt: payoutCreatedAt,
    });
    await recordMatchhaiRevenueEvent(ctx, {
      idempotencyKey: `commission_reversed:admin_cancel:${String(args.matchroomId)}`,
      eventType: "commission_reversed",
      amountMinor: -Math.round(commissionAmount * 100),
      matchroomId: args.matchroomId,
      sourceReference: `venue_payout_recovery:${String(args.matchroomId)}`,
      walletTransactionId: originalPayout._id,
      originalPayoutReference: payoutReferenceText,
      createdAt: Date.now(),
    });
  }

  const alreadyCancelled = room.status === "cancelled";
  const cancellationReason = (alreadyCancelled ? room.cancelReason : null) || args.reason || "admin_cancel";
  const cancelledAt = Date.now();
  if (!alreadyCancelled) {
    await ctx.db.patch(args.matchroomId, {
      status: "cancelled",
      isLocked: true,
      cancelledBy: args.adminUid,
      cancelledAt,
      cancelReason: cancellationReason,
      cancelNote: args.note || "",
      lifecycleDueAt: undefined,
      updatedAt: cancelledAt,
    });
  }
  await releaseAllocatedResourcesForMatchroom(ctx, args.matchroomId, room);
  const linkedRequests = await ctx.db.query("bookingRequests")
    .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", args.matchroomId))
    .take(50);
  for (const request of linkedRequests) {
    if (["open", "pending_payment", "accepted"].includes(String(request.status))) {
      await ctx.db.patch(request._id, {
        status: "cancelled",
        lifecycleStatus: "cancelled_with_matchroom",
        closedReason: cancellationReason,
        lifecycleDueAt: undefined,
        updatedAt: cancelledAt,
      });
    }
    const offers = await ctx.db.query("zoneOffers")
      .withIndex("by_requestId", (q: any) => q.eq("requestId", request._id))
      .take(100);
    for (const offer of offers) {
      if (offer.status === "pending") await ctx.db.patch(offer._id, { status: "expired", updatedAt: cancelledAt });
    }
  }
  await expireBookingIntentsForMatchroom(ctx, args.matchroomId, cancellationReason);
  await releaseHeldBookingIntentsForMatchroom(ctx, args.matchroomId, cancellationReason);
  await refundCapturedBookingIntentsForMatchroom(ctx, args.matchroomId, cancellationReason);
  await refundDirectMatchroomCreatePayment(ctx, args.matchroomId, cancellationReason);
  await expirePendingMatchroomNotifications(ctx, args.matchroomId, cancellationReason);
  // Team Challenge: return both captains' held funds to their wallets.
  await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
    matchroomId: args.matchroomId,
    action: "release",
    reason: cancellationReason,
  });
  await assertMatchroomCancellationFundsSettled(ctx, args.matchroomId);

  await notifyMatchroomCancelledPlayers(ctx, room, args.matchroomId, cancellationReason, args.note, args.adminUid);

  return {
    ok: true,
    message: alreadyCancelled ? "Matchroom cancellation settlement is complete." : "Lobby cancelled and players notified.",
    alreadyCancelled,
  };
}

export const adminCancel = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    adminUid: v.string(),
    reason: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireSuperAdmin(ctx);
    const room = await ctx.db.get(args.matchroomId);
    const payoutReference = room?.venuePayoutReference || `venue_payout:${String(args.matchroomId)}`;
    const payoutRows = room?.venuePayoutStatus === "paid"
      ? await ctx.db.query("walletTransactions")
          .withIndex("by_reference", (q: any) => q.eq("reference", payoutReference)).take(2)
      : [];
    const payoutMetadata = payoutRows[0]?.metadata || {};
    const platformShareAmount = Number(payoutMetadata.platformShareAmount);
    const grossAmount = Number(payoutMetadata.grossAmount);
    try {
      const result = await performAdminCancel(ctx, args);
      if (room?.venuePayoutStatus === "paid") {
        const recoveryReference = `venue_payout_recovery:${String(args.matchroomId)}`;
        await ctx.db.insert("superAdminAuditLogs", {
          superAdminUserId: actor.user._id,
          superAdminAuthId: String(actor.identity?.subject || actor.user.authId || ""),
          superAdminName: String(actor.user.fullName || actor.user.username || "Super Admin"),
          superAdminEmail: String(actor.user.email || actor.authUser?.email || ""),
          action: "venue_payout_recovery_cancel",
          module: "matchrooms",
          targetType: "matchroom",
          targetId: String(args.matchroomId),
          status: "success",
          reason: args.reason,
          metadataSafe: {
            payoutReference,
            payoutAmount: Number(room.venuePayoutAmount || 0),
            grossAmount: Number.isFinite(grossAmount) ? grossAmount : null,
            platformShareAmount: Number.isFinite(platformShareAmount) ? platformShareAmount : null,
            platformShareRecoveryAmount: Number.isFinite(platformShareAmount) ? platformShareAmount : null,
            recoveryReference,
            financialTreatment: "venue_payout_recovered_and_platform_share_allocated_to_player_refund",
          },
          createdAt: Date.now(),
        });
      }
      return result;
    } catch (error: any) {
      const message = String(error?.message || error || "Cancellation failed.");
      if (room?.venuePayoutStatus === "paid" && /payout recovery requires financial review|insufficient wallet balance/i.test(message)) {
        await ctx.db.insert("superAdminAuditLogs", {
          superAdminUserId: actor.user._id,
          superAdminAuthId: String(actor.identity?.subject || actor.user.authId || ""),
          superAdminName: String(actor.user.fullName || actor.user.username || "Super Admin"),
          superAdminEmail: String(actor.user.email || actor.authUser?.email || ""),
          action: "venue_payout_recovery_cancel",
          module: "matchrooms",
          targetType: "matchroom",
          targetId: String(args.matchroomId),
          status: "failed",
          reason: message,
          metadataSafe: {
            payoutReference,
            payoutAmount: Number(room.venuePayoutAmount || 0),
            grossAmount: Number.isFinite(grossAmount) ? grossAmount : null,
            platformShareAmount: Number.isFinite(platformShareAmount) ? platformShareAmount : null,
            platformShareRecoveryAmount: Number.isFinite(platformShareAmount) ? platformShareAmount : null,
            recoveryReference: `venue_payout_recovery:${String(args.matchroomId)}`,
            cancellationApplied: false,
            playerRefundApplied: false,
            venuePayoutChanged: false,
            commissionChanged: false,
            reviewRequired: true,
          },
          createdAt: Date.now(),
        });
        return {
          ok: false,
          reviewRequired: true,
          message: "Cancellation was not completed. The room and player funds remain unchanged; financial review is required.",
        };
      }
      throw error;
    }
  },
});

// Delete matchroom
export const remove = mutation({
  args: { matchroomId: v.id("matchrooms") },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const actor = await requireRoomActor(ctx, room, ["host"]);

    if (!isTerminalMatchroomStatus(room.status) && isLeaveLocked(room)) {
      throw new Error("This lobby cannot be ordinarily cancelled after venue confirmation or within 24 hours of kickoff.");
    }

    const normalizedGame = String(room.game || "").toLowerCase().replace(/[\s-]/g, "");
    const deletionThreshold = normalizedGame === "cs2"
      ? 3
      : ["futsal", "cricket", "indoorcricket"].includes(normalizedGame)
        ? 6
        : 2;
    const playerCount = Array.isArray(room.players) ? room.players.length : 0;
    if (playerCount >= deletionThreshold) {
      throw new Error("This lobby has too many joined players to be deleted.");
    }

    return await performAdminCancel(ctx, {
      matchroomId: args.matchroomId,
      adminUid: String(actor.user._id),
      reason: "host_deleted",
      note: "Cancelled by the matchroom creator.",
    });
  },
});

// Update slots
export const updateSlots = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    slotsA: v.optional(v.array(slotValidator)),
    slotsB: v.optional(v.array(slotValidator)),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    await requireRoomActor(ctx, room, ["captain"]);

    const updateData: any = { updatedAt: Date.now() };

    if (args.slotsA) {
      updateData.slotsA = args.slotsA;
    }
    if (args.slotsB) {
      updateData.slotsB = args.slotsB;
    }

    // Recalculate playerUids from slots
    const allSlots = [...(args.slotsA || room.slotsA), ...(args.slotsB || room.slotsB)];
    const playerUids = [room.hostUid];
    allSlots.forEach((slot: any) => {
      if (slot.uid && !playerUids.includes(slot.uid)) {
        playerUids.push(slot.uid);
      }
    });
    updateData.playerUids = playerUids;
    updateData.currentPlayers = playerUids.length;

    await ctx.db.patch(args.matchroomId, withLifecycleDueAt(room, updateData));
    await syncMatchroomMembers(ctx, args.matchroomId, playerUids);
    return { ok: true };
  },
});

// Invite to matchroom (creates notification)
export const inviteToMatchroom = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    fromUid: v.string(),
    fromUsername: v.string(),
    toUid: v.id("users"),
    team: v.union(v.literal("A"), v.literal("B")),
    slotId: v.string(),
    role: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const verified = await requireVerifiedActor(ctx, args.fromUid);
    if (String(verified.convexUser._id) !== String(args.fromUid)) throw new Error("You can only invite as yourself.");
    if (isRoomExpired(room)) throw new Error("This matchroom has expired.");
    if (isJoinLocked(room)) throw new Error("This matchroom is locked.");

    // Verify inviter: the team's captain may invite to their own team and the
    // host may invite to either team. Until Team B has a captain, any joined
    // lobby participant may help fill its open slots.
    const captainUid = args.team === "A"
      ? getTeamACaptainUid(room)
      : room.captainUidB;
    const captain = await resolveUserByAnyId(ctx, captainUid);
    const actor = await resolveUserByAnyId(ctx, args.fromUid);
    const host = await resolveUserByAnyId(ctx, room.hostUid);
    const actorIsRosterMember = !!actor && isCurrentRoomMember(room, String(actor._id));
    const actorIsHost = actorIsRosterMember && !!host && String(actor._id) === String(host._id);
    const actorIsTeamCaptain = actorIsRosterMember && !!captain && String(captain._id) === String(actor._id);
    const participantUidValues = Array.from(
      new Set([
        ...getMatchroomPlayerUids(room),
        ...getAllMatchroomSlots(room).map(getSlotUserUid),
        String(room.hostUid || ""),
      ].filter(Boolean)),
    );
    const actorIsParticipant = actorIsRosterMember && participantUidValues.some(
      (uid) => String(uid) === String(actor?._id) || String(uid) === String(actor?.authId || ""),
    );
    const canFillCaptainlessTeamB =
      args.team === "B" && !room.captainUidB && actorIsParticipant;
    if (!actor || (!actorIsHost && !actorIsTeamCaptain && !canFillCaptainlessTeamB)) {
      throw new Error(
        args.team === "B" && !room.captainUidB
          ? "Only joined lobby players can invite teammates to Team B until it has a captain."
          : `Only the captain of Team ${args.team} or the host can send invitations for this team.`,
      );
    }

    // Not already in room
    if (room.playerUids.includes(args.toUid)) {
      throw new Error("User is already in this matchroom.");
    }

    // Super Admin / hidden accounts are not players and cannot be invited
    // (defense-in-depth: they never surface in discovery/search/invites either).
    const invitee = await ctx.db.get(args.toUid);
    if (!invitee || isUserHiddenFromPublic(invitee)) {
      throw new Error("This user is not available.");
    }
    await assertUserCanJoinRoom(ctx, invitee._id, room);

    const entityKey = `match.seat_invite:${args.matchroomId}:${args.toUid}:${args.slotId}`;
    const now = Date.now();
    const expiresAt = getCappedMatchroomExpiryOrThrow(room, INVITE_TTL_MS, "Seat invite", now);

    // Get fromUser Convex ID
    const fromUserId = actor?._id;

    const notificationResult: any = await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.seat_invite",
      toUid: args.toUid,
      fromUid: fromUserId,
      fromUsername: args.fromUsername,
      status: "pending",
      dedupeKey: entityKey,
      dedupePolicy: "replace_active",
      matchroomId: args.matchroomId,
      route: `/matchrooms/${String(args.matchroomId)}`,
      title: "Matchroom Invite",
      body: `You've been invited to join ${room.title}`,
      data: {
        matchroomId: args.matchroomId,
        matchroomTitle: room.title,
        team: args.team,
        slotId: args.slotId,
        role: args.role || "Flex",
        game: room.game,
        href: `/matchrooms/${String(args.matchroomId)}`,
      },
      expiresAt,
    });

    return notificationResult.notificationId;
  },
});

async function scheduleNextMatchroomLifecycle(ctx: any, room: any) {
  const dueAt = Number(room?.lifecycleDueAt || 0);
  if (!room?._id) return;
  if (!Number.isFinite(dueAt) || dueAt <= 0 || dueAt === Number.MAX_SAFE_INTEGER) {
    if (room.lifecycleScheduledFnId) {
      try {
        await ctx.scheduler.cancel(room.lifecycleScheduledFnId as any);
      } catch (_error) {
        // A completed/running callback cannot be cancelled.
      }
      await ctx.db.patch(room._id, {
        lifecycleScheduledAt: undefined,
        lifecycleScheduledFnId: undefined,
      });
    }
    return;
  }
  if (Number(room.lifecycleScheduledAt || 0) === dueAt && room.lifecycleScheduledFnId) return;
  if (room.lifecycleScheduledFnId) {
    try {
      await ctx.scheduler.cancel(room.lifecycleScheduledFnId as any);
    } catch (_error) {
      // A completed/running callback cannot be cancelled; expectedDueAt makes it a safe no-op.
    }
  }
  const scheduledId = await ctx.scheduler.runAt(
    getLifecycleScheduleAt(dueAt)!,
    internal.matchrooms.processScheduledLifecycle,
    { matchroomId: room._id, expectedDueAt: dueAt },
  );
  await ctx.db.patch(room._id, {
    lifecycleScheduledAt: dueAt,
    lifecycleScheduledFnId: String(scheduledId),
  });
}

async function processMatchroomLifecycle(ctx: any, matchroomId: Id<"matchrooms">, room: any) {
  const now = Date.now();
  const scheduledStartAt = room.scheduledStartAt || room.startTime;
  const durationMinutes = Math.max(1, Number(room.durationMinutes || 60));
  let changed = false;

  if (shouldExpireForNotFull(room, now)) {
    await expireMatchroomForInvalidLifecycle(ctx, matchroomId, room, "scheduled_start_roster_incomplete");
    return { changed: true, status: "expired" as const };
  }
  const selectedVenueLockAt = getRoomLockAtMs(room);
  if (
    room.locationMode === "zone" && room.zoneId &&
    !room.venueConfirmedAt && !room.confirmedZoneId && room.zoneAdminApproved !== true &&
    typeof selectedVenueLockAt === "number" && selectedVenueLockAt <= now
  ) {
    await expireMatchroomForInvalidLifecycle(ctx, matchroomId, room, "selected_venue_acceptance_deadline");
    return { changed: true, status: "expired" as const };
  }
  if (shouldExpireInProgressRoom(room, now)) {
    await expireMatchroomForInvalidLifecycle(ctx, matchroomId, room, "in_progress_roster_incomplete");
    return { changed: true, status: "expired" as const };
  }

  if (["open", "locked"].includes(String(room.status || ""))) {
    await maybeSendMatchroomReminders(ctx, room, now);
  }

  // A full broadcast room reaches this handler at the immediate dispatch
  // boundary. Start the venue fan-out here; otherwise the safety guard below
  // would correctly terminate the chain while leaving the room in idle.
  if (
    room.locationMode === "broadcast" &&
    isRosterFull(room) &&
    !room.venueConfirmedAt &&
    !room.confirmedZoneId &&
    ["idle", "waiting_for_fill"].includes(String(room.broadcastRequestStatus || ""))
  ) {
    await dispatchBroadcastZoneRequestsForMatchroom(ctx, matchroomId);
    changed = true;
  }

  const startValidation = canStartMatchroom(room, now);
  if (startValidation.ok) {
    await ctx.db.patch(matchroomId, withLifecycleDueAt(room, {
      status: "in-progress",
      startTime: room.startTime || scheduledStartAt,
      startedAt: now,
      startedWithFullRoster: true,
      startedPlayerCount: getConfirmedPlayerCount(room),
      captainUidA: getTeamACaptainUid(room) || undefined,
      lifecycleScheduledAt: undefined,
      lifecycleScheduledFnId: undefined,
      updatedAt: now,
    }, now));
    changed = true;
  }

  const refreshedRoom = changed ? await ctx.db.get(matchroomId) : room;
  if (!refreshedRoom) return { changed };
  const effectiveStart = refreshedRoom.startTime || refreshedRoom.scheduledStartAt;
  const completeDue = refreshedRoom.status === "in-progress"
    && effectiveStart
    && effectiveStart + durationMinutes * 60 * 1000 <= now;
  const completeValidation = canCompleteMatchroom(refreshedRoom, now);
  if (completeDue && !completeValidation.ok) {
    await expireMatchroomForInvalidLifecycle(ctx, matchroomId, refreshedRoom, `invalid_in_progress_${completeValidation.reason}`);
    return { changed: true, status: "expired" as const };
  }
  if (
    refreshedRoom.locationMode === "broadcast"
    && refreshedRoom.broadcastRequestStatus === "waiting_for_zones"
    && refreshedRoom.broadcastRequestExpiresAt
    && refreshedRoom.broadcastRequestExpiresAt <= now
  ) {
    await finalizeBroadcastFailure(ctx, matchroomId, "no_zone_response");
    return { changed: true };
  }
  if (completeValidation.ok) {
    const teamTwoCaptain = refreshedRoom.captainUidB;
    if (!getTeamACaptainUid(refreshedRoom) || !teamTwoCaptain) {
      await markInvalidResultVerificationForAdminReview(ctx, matchroomId, refreshedRoom, "missing_result_captains");
      return { changed: true, status: "admin_review" as const };
    }
    const result = await completeMatchroomForResultVerification(ctx, matchroomId, refreshedRoom, now);
    if (!result.ok) {
      await markInvalidResultVerificationForAdminReview(ctx, matchroomId, refreshedRoom, result.reason || "completion_failed");
      return { changed: true, status: "admin_review" as const };
    }
    changed = result.changed;
  }

  // Completed rooms need one scheduled pass to open result verification and
  // notify the captains. This used to be handled only by the indexed sweep,
  // leaving event-driven lifecycle processing as a no-op for this state.
  const lifecycleRoom = changed ? await ctx.db.get(matchroomId) : refreshedRoom;
  if (lifecycleRoom?.status === "completed") {
    const rv: any = lifecycleRoom.resultVerification || {};
    const validation = canEnterResultVerification(lifecycleRoom);
    if (rv.status !== "resolved" && rv.status !== "admin_review" && !validation.ok) {
      await markInvalidResultVerificationForAdminReview(
        ctx,
        matchroomId,
        lifecycleRoom,
        validation.reason,
      );
      return { changed: true, status: "admin_review" as const };
    }
    if (validation.ok && (!rv.status || rv.status === "pending")) {
      await maybeSendResultVerificationRequired(ctx, lifecycleRoom);
      await ctx.db.patch(matchroomId, {
        resultVerification: {
          ...rv,
          status: rv.status || "pending",
          lifecyclePromptedAt: now,
        },
        lifecycleDueAt: undefined,
        updatedAt: now,
      });
      return { changed: true, status: "completed" as const };
    }
  }
  return { changed };
}

export const processScheduledLifecycle = internalMutation({
  args: { matchroomId: v.id("matchrooms"), expectedDueAt: v.number() },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { changed: false, missing: true };
    if (Number(room.lifecycleScheduledAt || 0) !== args.expectedDueAt) {
      return { changed: false, stale: true };
    }
    await ctx.db.patch(room._id, { lifecycleScheduledAt: undefined, lifecycleScheduledFnId: undefined });
    if (Number(room.lifecycleDueAt || 0) > Date.now()) {
      const fresh = await ctx.db.get(room._id);
      if (fresh) await scheduleNextMatchroomLifecycle(ctx, fresh);
      return { changed: false, early: true };
    }
    const result = await processMatchroomLifecycle(ctx, room._id, room);
    const fresh = await ctx.db.get(room._id);
    if (fresh) {
      // Recompute after every run. If processing did not advance the room to
      // a strictly-future boundary, clear the deadline and terminate this
      // chain. This is the invariant that prevents an unchanged expired
      // lifecycleDueAt from creating an unbounded scheduler loop.
      const nextDueAt = getFutureLifecycleDueAt(fresh, Date.now());
      if (fresh.lifecycleDueAt !== nextDueAt) {
        await ctx.db.patch(fresh._id, {
          lifecycleDueAt: nextDueAt,
          lifecycleScheduledAt: undefined,
          lifecycleScheduledFnId: undefined,
        });
      }
      const normalized = await ctx.db.get(fresh._id);
      if (normalized && nextDueAt !== undefined) {
        await scheduleNextMatchroomLifecycle(ctx, normalized);
      }
    }
    return result;
  },
});

export const syncLifecycleIfDue = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { changed: false };

    // Only host/captain/zoneOwner may trigger lifecycle transitions. For any
    // other viewer (participant or public viewer opening a discoverable room)
    // we no-op silently so opening the matchroom does not surface a raw
    // "Not authorized" error. Server sweeps still progress lifecycle for rooms
    // without privileged opens.
    const actor = await requireCurrentUser(ctx);
    const actorId = String(actor.user._id);
    const isRoomMember = isCurrentRoomMember(room, actorId);
    const isHost = String(room.hostUid || "") === actorId && isRoomMember;
    const isCaptain = isRoomMember && (
      String(room.captainUidA || "") === actorId ||
      String(room.captainUidB || "") === actorId ||
      (!room.captainUidA && getTeamACaptainUid(room) === actorId)
    );
    let isZoneOwner = false;
    if (room.zoneId) {
      const zone = await ctx.db.get(room.zoneId as Id<"zones">);
      isZoneOwner = String(zone?.ownerUid || "") === actorId;
    }
    if (!isHost && !isCaptain && !isZoneOwner) {
      return { changed: false, skipped: "unauthorized" as const };
    }
    assertKycAccessAllowed(actor.user, KYC_VERIFICATION_REQUIRED_MESSAGE);

    const scheduledResult = await processMatchroomLifecycle(ctx, args.matchroomId, room);
    const latestRoom = await ctx.db.get(args.matchroomId);
    if (latestRoom) await scheduleNextMatchroomLifecycle(ctx, latestRoom);
    return scheduledResult;
  },
});

export const syncPendingResultLifecycleForCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const actor = await requireCurrentUser(ctx);
    const uidCandidates = getActorUidCandidates(actor);
    const rooms = await getRecentRoomsForUidCandidates(
      ctx,
      uidCandidates,
      new Set(["in-progress"]),
    );
    const now = Date.now();
    let inspected = 0;
    let changed = 0;

    for (const room of rooms) {
      inspected += 1;
      const captains = resolveResultCaptains(room, room.resultVerification || {});
      const isCaptain =
        uidCandidates.includes(String(captains.team1Captain || "")) ||
        uidCandidates.includes(String(captains.team2Captain || ""));
      if (!isCaptain) continue;

      const validation = canCompleteMatchroom(room, now);
      if (!validation.ok) continue;

      const result = await completeMatchroomForResultVerification(ctx, room._id, room, now);
      if (result.changed) changed += 1;
      if (changed >= 3) break;
    }

    return { ok: true, inspected, changed };
  },
});

// Request to join a matchroom (creates notification for host)
export const requestToJoinMatchroom = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    fromUid: v.id("users"),
    fromUsername: v.string(),
    role: v.optional(v.string()),
    targetTeam: v.optional(v.string()),
    slotId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireVerifiedActor(ctx, String(args.fromUid));
    const actorUid = String(actor.convexUser._id);

    if (actorUid !== String(args.fromUid)) {
      throw new Error("You can only request to join a matchroom as yourself");
    }

    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");

    if (isRoomExpired(room)) {
      return matchroomJoinFailure("This matchroom has expired.", "MATCHROOM_EXPIRED");
    }
    if (isRosterFull(room)) {
      return matchroomJoinFailure("This matchroom is full.", "MATCHROOM_FULL");
    }
    if (isJoinLocked(room)) {
      return matchroomJoinFailure(
        "This matchroom is locked and no longer accepting join requests.",
        "MATCHROOM_LOCKED",
      );
    }
    if ((room.playerUids || []).includes(actorUid)) {
      return matchroomJoinFailure("You are already in this matchroom.", "ALREADY_JOINED");
    }
    await assertUserCanJoinRoom(ctx, actor.convexUser._id, room);
    const now = Date.now();
    const role = args.role || "Player";
    const targetTeam = args.targetTeam || "Any";

    if (isWalkInMatchroom(room)) {
      try {
        const amount = Number(room.pricing?.perPlayer || 0);
        const paymentMode = String(room.walkIn?.paymentMode || "guest_pay").toLowerCase();

        if (paymentMode === "venue_pay" || amount <= 0) {
          await assertNoParticipantTimeConflict(ctx, {
            userIds: [actorUid],
            scheduledStartAt: room.scheduledStartAt || room.startTime || null,
            durationMinutes: room.durationMinutes || 60,
            excludeMatchroomId: String(room._id),
            message: "You already have a matchroom or booking request scheduled at this time.",
          });
          const rosterPatch = await buildMatchroomRosterPatch(
            ctx,
            room,
            actorUid,
            args.fromUsername,
            role,
            targetTeam,
            args.slotId || null,
          );

          await ctx.db.patch(args.matchroomId, rosterPatch.patch);
          await syncMatchroomMembers(
            ctx,
            args.matchroomId,
            (rosterPatch.patch.playerUids || []) as string[],
          );
          await addUserToMatchroomChatroom(ctx, args.matchroomId, actorUid, now);

          return {
            ok: true,
            approvalRequested: false,
            paymentRequired: false,
            joined: true,
            message: "You joined this walk-in matchroom.",
          };
        }

        const intentId = await createSingleSeatBookingIntent(ctx, {
          room,
          createdByUid: actor.convexUser._id,
          createdByUsername: args.fromUsername,
          role,
          targetTeam,
          requestedSlotId: args.slotId || null,
          source: "direct_join",
        });

        return {
          ok: true,
          approvalRequested: false,
          paymentRequired: true,
          joined: false,
          intentId,
          message: "Complete payment to confirm this walk-in seat.",
        };
      } catch (error: any) {
        if (error?.data?.code !== BLOCKED_MATCHROOM_PARTICIPANT_CODE) {
          console.warn("[matchrooms] walk-in join failed", {
            matchroomId: String(args.matchroomId),
            actorUid,
            targetTeam,
            slotId: args.slotId || null,
            message: String(error?.message || error || "Unknown error"),
          });
        }
        return walkInJoinFailureFromError(error);
      }
    }

    const approvalGroupKey = `match_join_request_${args.matchroomId}_${actorUid}`;
    const roomNotifications = await readRelatedJoinRequests(ctx, args.matchroomId, actor.convexUser._id, true);
    roomNotifications.sort(compareCreationOrder);

    const existingPendingRequest = roomNotifications.find((notification) => {
      return (
        isMatchJoinRequestNotification(notification) &&
        notification.status === "pending" &&
        getMatchJoinRequesterUid(notification) === actorUid
      );
    });

    if (existingPendingRequest) {
      const existingData = existingPendingRequest.data as any;
      const existingExpiresAt =
        existingPendingRequest.expiresAt ||
        getCappedMatchroomExpiryOrThrow(room, JOIN_REQUEST_TTL_MS, "Join request", now);
      const existingActiveIntent = await latestRetryBookingIntent(ctx, actor.convexUser._id, room._id);
      const pendingIntentId = existingActiveIntent?._id || await createPendingApprovalBookingIntent(ctx, {
        room,
        createdByUid: actor.convexUser._id,
        createdByUsername: args.fromUsername,
        role,
        targetTeam,
        requestedSlotId: existingData?.slotId || args.slotId || null,
        sourceNotificationId: existingPendingRequest._id,
        expiresAt: existingExpiresAt,
      });

      return {
        ok: true,
        alreadyPending: true,
        joined: false,
        notificationIds: [existingPendingRequest._id],
        intentId: pendingIntentId,
        message: "Your join request is already pending captain approval.",
      };
    }

    const requesterSkill = await requireUserGameSkill(ctx, actorUid, room.game);
    const skillStats = room.avgSkillScoreLive != null && room.ratedPlayerCount
      ? {
          avgSkillScoreLive: room.avgSkillScoreLive,
          totalSkillSum: room.totalSkillSum || 0,
          ratedPlayerCount: room.ratedPlayerCount,
        }
      : await buildRoomSkillStats(ctx, room.game, room.playerUids || []);

    if (typeof skillStats.avgSkillScoreLive !== "number" || !skillStats.ratedPlayerCount) {
      throw new Error("Matchroom skill average is unavailable. Ask the host to recreate the room.");
    }

    const ratingDiff = Math.abs(Number(requesterSkill.rating) - Number(skillStats.avgSkillScoreLive));
    const withinRatingTolerance = ratingDiff <= SKILL_JOIN_DELTA;
    const canAutoJoin = isAutoJoinEligible({
      requesterTier: requesterSkill.tier,
      requesterRating: Number(requesterSkill.rating),
      lobbyAverageRating: Number(skillStats.avgSkillScoreLive),
      maxRatingDifference: SKILL_JOIN_DELTA,
    });
    const requesterLevelLabel = requesterSkill.tier
      ? `${requesterSkill.tier} (${Math.round(Number(requesterSkill.rating))})`
      : `Rating ${Math.round(Number(requesterSkill.rating))}`;
    const requiresAllCaptainApproval = ratingDiff > SKILL_JOIN_DELTA;

    // Eligible players can join without a captain request. Paid seats still go
    // through the existing owned booking-intent and payment flow; the roster is
    // only updated after payment is confirmed by the normal booking lifecycle.
    if (canAutoJoin) {
      const perPlayerAmount = Number(room.pricing?.perPlayer || 0);
      if (perPlayerAmount > 0) {
        const intentId = await createSingleSeatBookingIntent(ctx, {
          room,
          createdByUid: actor.convexUser._id,
          createdByUsername: args.fromUsername,
          role,
          targetTeam,
          requestedSlotId: args.slotId || null,
          source: "direct_join",
        });
        return {
          ok: true,
          approvalRequested: false,
          paymentRequired: true,
          joined: false,
          directJoin: true,
          intentId,
          message: "You meet this lobby's skill and rating range. Complete payment to confirm your seat.",
        };
      }

      await assertNoParticipantTimeConflict(ctx, {
        userIds: [actorUid],
        scheduledStartAt: room.scheduledStartAt || room.startTime || null,
        durationMinutes: room.durationMinutes || 60,
        excludeMatchroomId: String(room._id),
        message: "You already have a matchroom or booking request scheduled at this time.",
      });
      const rosterPatch = await buildMatchroomRosterPatch(
        ctx,
        room,
        actorUid,
        args.fromUsername,
        role,
        targetTeam,
        args.slotId || null,
      );
      await ctx.db.patch(room._id, rosterPatch.patch);
      await syncMatchroomMembers(ctx, room._id, rosterPatch.patch.playerUids || []);
      await addUserToMatchroomChatroom(ctx, room._id, actorUid, now);
      if (rosterPatch.willBeFull) await maybeNotifyZoneAdminMatchroomFull(ctx, room._id, { ...room, ...rosterPatch.patch });
      return {
        ok: true,
        approvalRequested: false,
        paymentRequired: false,
        joined: true,
        directJoin: true,
        message: "You meet this lobby's skill and rating range and have joined.",
      };
    }

    const captainUids = getAvailableCaptainUids(room);
    if (captainUids.length === 0) {
      throw new Error("No available captains found for this matchroom.");
    }

    const expiresAt = getCappedMatchroomExpiryOrThrow(room, JOIN_REQUEST_TTL_MS, "Join request", now);
    const createdNotificationIds: Id<"notifications">[] = [];
    const approvalCaptainUids = requiresAllCaptainApproval ? captainUids : [captainUids[0]];
    for (const captainUid of approvalCaptainUids) {
      const captain = await resolveUserByAnyId(ctx, captainUid);
      if (!captain) {
        continue;
      }

      const notificationResult: any = await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.join_request",
        toUid: captain._id,
        fromUid: args.fromUid,
        fromUsername: args.fromUsername,
        status: "pending",
        dedupeKey: `match.join_request:${approvalGroupKey}:${String(captain._id)}`,
        dedupePolicy: "upsert_active",
        matchroomId: args.matchroomId,
        route: `/matchrooms/${String(args.matchroomId)}`,
        title: "Captain Approval Required",
        body: `${args.fromUsername} (${requesterLevelLabel}) wants to join ${room.title}`,
        data: {
          matchroomId: args.matchroomId,
          fromAuthId: actor.userId,
          matchroomTitle: room.title,
          game: room.game,
          role,
          targetTeam,
          slotId: args.slotId || null,
          approvalGroupKey,
          approvalRequired: requiresAllCaptainApproval,
          requiredCaptainUids: approvalCaptainUids,
          requesterUid: actorUid,
          requesterRating: requesterSkill.rating,
          requesterSkillTier: requesterSkill.tier || null,
          roomAverageRating: skillStats.avgSkillScoreLive,
          ratingDifference: ratingDiff,
          href: `/matchrooms/${String(args.matchroomId)}`,
        },
        expiresAt,
      });
      createdNotificationIds.push(notificationResult.notificationId);
    }

    if (!createdNotificationIds.length) {
      throw new Error("No available captains found for this matchroom.");
    }

    const pendingIntentId = await createPendingApprovalBookingIntent(ctx, {
      room,
      createdByUid: actor.convexUser._id,
      createdByUsername: args.fromUsername,
      role,
      targetTeam,
      requestedSlotId: args.slotId || null,
      sourceNotificationId: createdNotificationIds[0],
      expiresAt,
    });

    return {
      ok: true,
      approvalRequested: true,
      joined: false,
      message: requiresAllCaptainApproval
        ? "Your rating is outside the allowed range. All available captains must approve this join request."
        : "Your join request has been sent to the captain for approval.",
      notificationIds: createdNotificationIds,
      intentId: pendingIntentId,
    };
  },
});

// Respond to matchroom invite
export const respondToMatchroomInvite = mutation({
  args: {
    notificationId: v.id("notifications"),
    userId: v.id("users"),
    accept: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireVerifiedActor(ctx, String(args.userId));
    const notif = await ctx.db.get(args.notificationId);
    if (!notif) throw new Error("Notification not found");
    if (notif.toUid !== args.userId) throw new Error("Not authorized");
    if (notif.status !== "pending") throw new Error("Invitation already handled.");

    const now = Date.now();
    const invitee = await ctx.db.get(args.userId);
    const inviteeName = invitee?.username || invitee?.fullName || "Player";
    const data = notif.data as any;
    const matchroomId = notif.matchroomId || data?.matchroomId;

    if (!args.accept) {
      await ctx.db.patch(args.notificationId, { status: "declined", updatedAt: now });
      if (notif.fromUid) {
        await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
          type: "match.invite_response",
          toUid: notif.fromUid,
          fromUid: args.userId,
          fromUsername: inviteeName,
          status: "declined",
          dedupeKey: `match.invite_response:${String(args.notificationId)}:declined`,
          dedupePolicy: "replace_active",
          matchroomId: matchroomId as Id<"matchrooms"> | undefined,
          route: matchroomId ? `/matchrooms/${String(matchroomId)}` : "/(player)/inbox",
          title: "Seat Invite Declined",
          body: `${inviteeName} declined the match invitation.`,
          data: {
            inviteNotificationId: String(args.notificationId),
            matchroomId: matchroomId ? String(matchroomId) : null,
            decision: "declined",
            href: matchroomId ? `/matchrooms/${String(matchroomId)}` : "/(player)/inbox",
          },
        });
      }
      return { ok: true };
    }

    if (!matchroomId) throw new Error("Matchroom reference missing");

    const room = await ctx.db.get(matchroomId as Id<"matchrooms">);
    if (!room) throw new Error("Matchroom not found.");
    if (isRoomExpired(room)) throw new Error("This matchroom has expired.");
    if (isJoinLocked(room) || (room.currentPlayers || 0) >= room.maxPlayers) {
      throw new Error("This matchroom is locked.");
    }

    // Already in room
    if (room.playerUids.includes(args.userId as string)) {
      throw new Error("You are already in this matchroom.");
    }
    await assertUserCanJoinRoom(ctx, invitee?._id || args.userId, room);

    const team = data?.team;
    const slotId = data?.slotId;
    const role = data?.role || "Flex";
    const intentId = await createSingleSeatBookingIntent(ctx, {
      room,
      createdByUid: args.userId,
      createdByUsername: inviteeName,
      role,
      targetTeam: team,
      requestedSlotId: slotId,
      source: "captain_invite",
    });
    const paymentExpiresAt = getCappedMatchroomExpiryOrThrow(room, PAYMENT_INTENT_TTL_MS, "Payment intent", now);
    await ctx.db.patch(args.notificationId, { status: "accepted", updatedAt: now });

    const paymentNotificationResult: any = await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.payment_required",
      toUid: args.userId,
      fromUid: notif.fromUid,
      fromUsername: notif.fromUsername || "Captain",
      status: "pending",
      isRead: false,
      dedupeKey: `match.payment_required:${String(matchroomId)}:${String(args.userId)}:${String(intentId)}`,
      dedupePolicy: "upsert_active",
      matchroomId: matchroomId as Id<"matchrooms">,
      route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
      title: "Payment required",
      body: `Your invite to ${room.title} was accepted. Pay now to confirm your slot.`,
      data: {
        matchroomId: String(matchroomId),
        matchroomTitle: room.title,
        game: room.game,
        role,
        targetTeam: team,
        slotId: slotId || null,
        intentId,
        paymentRequired: true,
        route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
        href: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
      },
      expiresAt: paymentExpiresAt,
    });
    await ctx.db.patch(intentId, {
      sourceNotificationId: paymentNotificationResult.notificationId,
      updatedAt: now,
    });

    if (notif.fromUid) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.invite_response",
        toUid: notif.fromUid,
        fromUid: args.userId,
        fromUsername: inviteeName,
        status: "accepted",
        dedupeKey: `match.invite_response:${String(args.notificationId)}:accepted`,
        dedupePolicy: "replace_active",
        matchroomId: matchroomId as Id<"matchrooms">,
        route: `/matchrooms/${String(matchroomId)}`,
        title: "Seat Invite Accepted",
        body: `${inviteeName} accepted the match invitation and now needs to pay.`,
        data: {
          inviteNotificationId: String(args.notificationId),
          matchroomId: String(matchroomId),
          intentId: String(intentId),
          decision: "accepted",
          href: `/matchrooms/${String(matchroomId)}`,
        },
      });
    }

    return {
      ok: true,
      paymentRequired: true,
      intentId,
      message: "Please pay now to confirm your invited slot.",
    };
  },
});

// Respond to matchroom join request (host accepts/rejects)
export const respondToMatchroomJoinRequest = mutation({
  args: {
    notificationId: v.id("notifications"),
    hostUid: v.string(),
    accept: v.boolean(),
  },
  handler: async (ctx, args) => {
    const verifiedActor = await requireVerifiedActor(ctx, args.hostUid);
    const notif = await ctx.db.get(args.notificationId);
    if (!notif) throw new Error("Request not found");
    if (!isMatchJoinRequestNotification(notif)) {
      throw new Error("Invalid notification type");
    }
    if (notif.status !== "pending") throw new Error("Request already handled");

    const now = Date.now();
    const data = notif.data as any;
    const matchroomId = notif.matchroomId || data?.matchroomId;
    if (!matchroomId) throw new Error("Matchroom ID missing from request");

    const room = await ctx.db.get(matchroomId as Id<"matchrooms">);
    if (!room) throw new Error("Matchroom not found");
    const actor = verifiedActor.convexUser;

    const approvalRequired = data?.approvalRequired === true;
    const availableCaptainUids = getAvailableCaptainUids(room);
    const isCaptainResponder = availableCaptainUids.some((uid) => String(uid) === String(actor._id));
    if (!isCaptainResponder) {
      throw new Error("Only captains can respond to join requests");
    }
    if (approvalRequired && String(notif.toUid) !== String(actor._id)) {
      throw new Error("You can only submit your own captain approval.");
    }

    if (isRoomExpired(room)) {
      await ctx.db.patch(args.notificationId, { status: "rejected", updatedAt: now });
      return { ok: false, message: "Matchroom expired." };
    }

    const requesterId = String(notif.fromUid || data?.requesterUid || data?.fromAuthId || "");
    const requester = requesterId ? await resolveUserByAnyId(ctx, requesterId) : null;
    const requesterUid = requester ? String(requester._id) : "";
    const requesterUsername = notif.fromUsername || "Player";
    const role = data?.role || "Flex";
    const targetTeam = data?.targetTeam || "Any";
    const relatedNotifications = approvalRequired && requester
      ? await readRelatedJoinRequests(ctx, room._id, requester._id, false)
      : [notif];

    if (!requesterUid) {
      await ctx.db.patch(args.notificationId, { status: "rejected", updatedAt: now });
      throw new Error("Requester not found");
    }

    // A block can be created after a join request. Recheck immediately before
    // accepting so an older pending request cannot bypass the relationship.
    if (args.accept) await assertUserCanJoinRoom(ctx, requester._id, room);

    if ((room.currentPlayers || 0) >= room.maxPlayers) {
      await ctx.db.patch(args.notificationId, { status: "rejected", updatedAt: now });
      throw new Error("Matchroom is full");
    }

    // Check if already in room
    if (room.playerUids.includes(requesterUid)) {
      const targetNotifications = approvalRequired ? relatedNotifications : [notif];
      for (const notification of targetNotifications) {
        if (notification.status === "pending") {
          await ctx.db.patch(notification._id, { status: "accepted", updatedAt: now });
        }
      }
      return { ok: true, message: "User is already in the matchroom." };
    }

    if (!args.accept) {
      const targetNotifications = approvalRequired ? relatedNotifications : [notif];
      for (const notification of targetNotifications) {
        if (notification.status === "pending") {
          await ctx.db.patch(notification._id, { status: "rejected", updatedAt: now });
        }
      }
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.join_request_result",
        toUid: requester._id,
        fromUid: actor._id,
        fromUsername: actor.username || actor.fullName || "Captain",
        status: "rejected",
        dedupeKey: `match.join_request_result:${String(matchroomId)}:${requesterUid}:rejected`,
        dedupePolicy: "replace_active",
        matchroomId: matchroomId as Id<"matchrooms">,
        route: `/matchrooms/${String(matchroomId)}`,
        title: "Join Request Rejected",
        body: approvalRequired
          ? `Your join request for ${room.title} was rejected because the required captain approvals did not come through.`
          : `Your join request for ${room.title} was rejected.`,
        data: {
          matchroomId: String(matchroomId),
          matchroomTitle: room.title,
          decision: "rejected",
          approvalRequired,
          href: `/matchrooms/${String(matchroomId)}`,
        },
      });
      return {
        ok: true,
        message: approvalRequired
          ? "Join request rejected. All captain approvals are required for out-of-range players."
          : "Request rejected.",
      };
    }

    if (!approvalRequired) {
      const intentId = await createSingleSeatBookingIntent(ctx, {
        room,
        createdByUid: requester._id,
        createdByUsername: requesterUsername,
        role,
        targetTeam,
        requestedSlotId: data?.slotId || null,
        source: "captain_approved_join",
      });
      const paymentExpiresAt = getCappedMatchroomExpiryOrThrow(room, PAYMENT_INTENT_TTL_MS, "Payment intent", now);

      await ctx.db.patch(args.notificationId, { status: "accepted", updatedAt: now });
      const paymentNotificationResult: any = await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.payment_required",
        toUid: requester._id,
        fromUid: actor._id,
        fromUsername: actor.username || actor.fullName || "Captain",
        status: "pending",
        isRead: false,
        dedupeKey: `match.payment_required:${String(matchroomId)}:${requesterUid}:${String(intentId)}`,
        dedupePolicy: "upsert_active",
        matchroomId: matchroomId as Id<"matchrooms">,
        route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
        title: "Payment required",
        body: `Your request for ${room.title} was accepted. Pay now to confirm your slot.`,
        data: {
          matchroomId,
          matchroomTitle: room.title,
          game: room.game,
          role,
          targetTeam,
          slotId: data?.slotId || null,
          intentId,
          paymentRequired: true,
          route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
          href: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
        },
        expiresAt: paymentExpiresAt,
      });
      await ctx.db.patch(intentId, {
        sourceNotificationId: paymentNotificationResult.notificationId,
        updatedAt: now,
      });
      return { ok: true, message: "Approval recorded. Player must now pay to confirm the slot." };
    }

    await ctx.db.patch(args.notificationId, { status: "accepted", updatedAt: now });

    const storedRequiredCaptainIds = Array.from(
      new Set(
        ((data?.requiredCaptainUids as string[] | undefined) || availableCaptainUids)
          .map((uid) => String(uid))
          .filter(Boolean),
      ),
    );
    const requiredCaptainIds = storedRequiredCaptainIds.filter((uid) =>
      availableCaptainUids.some((availableUid) => String(availableUid) === uid),
    );
    const acceptedCaptainIds = new Set(
      relatedNotifications
        .filter((notification) => {
          const notificationData = notification.data as any;
          return notification.status === "accepted" && requiredCaptainIds.includes(String(notification.toUid || notificationData?.toUid || ""));
        })
        .map((notification) => String(notification.toUid)),
    );
    acceptedCaptainIds.add(String(notif.toUid));

    const everyoneApproved = requiredCaptainIds.every((uid) => acceptedCaptainIds.has(String(uid)));
    if (!everyoneApproved) {
      return {
        ok: true,
        message: "Approval recorded. Waiting for the remaining captain approvals.",
      };
    }

    const intentId = await createSingleSeatBookingIntent(ctx, {
      room,
      createdByUid: requester._id,
      createdByUsername: requesterUsername,
      role,
      targetTeam,
      requestedSlotId: data?.slotId || null,
      source: "captain_approved_join",
    });
    const paymentExpiresAt = getCappedMatchroomExpiryOrThrow(room, PAYMENT_INTENT_TTL_MS, "Payment intent", now);

    for (const notification of relatedNotifications) {
      if (notification.status === "pending") {
        await ctx.db.patch(notification._id, { status: "accepted", updatedAt: now });
      }
    }

    const paymentNotificationResult: any = await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.payment_required",
      toUid: requester._id,
      fromUid: actor._id,
      fromUsername: actor.username || actor.fullName || "Captain",
      status: "pending",
      isRead: false,
      dedupeKey: `match.payment_required:${String(matchroomId)}:${requesterUid}:${String(intentId)}`,
      dedupePolicy: "upsert_active",
      matchroomId: matchroomId as Id<"matchrooms">,
      route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
      title: "Payment required",
      body: `Your request for ${room.title} was accepted. Pay now to confirm your slot.`,
      data: {
        matchroomId,
        matchroomTitle: room.title,
        game: room.game,
        role,
        targetTeam,
        slotId: data?.slotId || null,
        intentId,
        paymentRequired: true,
        route: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
        href: `/matchrooms/book/pay/${encodeURIComponent(String(intentId))}`,
      },
      expiresAt: paymentExpiresAt,
    });
    await ctx.db.patch(intentId, {
      sourceNotificationId: paymentNotificationResult.notificationId,
      updatedAt: now,
    });

    return { ok: true, message: "All captains approved. The player must now pay to confirm the slot." };
  },
});

async function requireLegacyFundingEvidence(
  ctx: MutationCtx, orderRefNum: string, userId: Id<"users">, kind: "wallet_topup" | "booking_intent",
) {
  const payment = await readLegacyFundedPayment(ctx, orderRefNum, userId, kind);
  if (!payment) throw new Error("Payment requires matching stored server funding evidence and an unambiguous purchase purpose.");
  return payment;
}

async function acceptSeatPaymentNotifications(
  ctx: MutationCtx, userId: Id<"users">, intentId: Id<"bookingIntents">, now: number,
) {
  for (const type of ["match_seat_invitation", "match.payment_required"]) {
    const notifications = await ctx.db.query("notifications")
      .withIndex("by_toUid_and_data_intentId_and_type_and_status", (q) => q.eq("toUid", userId)
        .eq("data.intentId", String(intentId)).eq("type", type).eq("status", "pending"))
      .take(513);
    if (notifications.length > 512) throw new Error("Seat payment notification history requires review.");
    for (const notification of notifications) {
      await ctx.db.patch(notification._id, { status: "accepted", updatedAt: now });
    }
  }
}

async function confirmMatchroomSeatIntentForUser(
  ctx: any,
  args: {
    intentId: Id<"bookingIntents">;
    userId: Id<"users">;
    externalPaymentReference?: string;
    payFastReceiptId?: Id<"paymentReceipts">;
  },
) {
    const payer = await ctx.db.get(args.userId);
    if (!payer) throw new Error("User profile not found.");
    const payerUid = String(payer._id);
    const intent = await ctx.db.get(args.intentId);
    if (!intent) throw new Error("Booking intent not found");
    if (String(intent.createdByUid) !== payerUid) {
      throw new Error("You can only pay for your own slot.");
    }
    const payerUsername =
      intent.createdByUsername || payer.username || payer.fullName || "Player";
    if (intent.paymentStatus === "paid" || intent.status === "confirmed") {
      return { ok: true, matchroomId: intent.matchroomId, alreadyConfirmed: true };
    }
    if (intent.expiresAt && intent.expiresAt < Date.now()) {
      const now = Date.now();
      await ctx.db.patch(args.intentId, { status: "expired", updatedAt: now });
      if (intent.sourceNotificationId) {
        await ctx.db.patch(intent.sourceNotificationId, {
          status: "expired",
          updatedAt: now,
        });
      }
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.payment_result",
        toUid: payer._id,
        fromUid: payer._id,
        fromUsername: payerUsername,
        status: "expired",
        dedupeKey: `match.payment_result:${String(args.intentId)}:expired`,
        dedupePolicy: "replace_active",
        matchroomId: intent.matchroomId,
        route: `/matchrooms/${String(intent.matchroomId)}`,
        title: "Payment expired",
        body: "Your payment window expired before the slot was confirmed. Start a new payment if the slot is still available.",
        data: {
          intentId: String(args.intentId),
          matchroomId: String(intent.matchroomId),
          decision: "expired",
          href: `/matchrooms/${String(intent.matchroomId)}`,
        },
      });
      throw new Error("This payment window expired.");
    }

    const room = await ctx.db.get(intent.matchroomId);
    if (!room) throw new Error("Matchroom not found.");
    if (isRoomExpired(room)) throw new Error("This matchroom has expired.");
    if ((room.playerUids || []).includes(payerUid)) {
      const now = Date.now();
      await ctx.db.patch(args.intentId, {
        status: "confirmed",
        paymentStatus: "paid",
        updatedAt: now,
      });
      await closePendingJoinRequestsForJoinedUser(ctx, room._id, payer._id, now);
      return { ok: true, matchroomId: room._id, alreadyConfirmed: true };
    }

    const side = intent.side;
    const slotId = String((intent.selectedSlotIds || [])[0] || "");
    if (!slotId) {
      throw new Error("Seat reference missing from booking.");
    }

    const targetSlots = side === "A" ? (room.slotsA || []) : (room.slotsB || []);
    const slot = targetSlots.find((entry: any) => String(entry.slotId) === slotId);
    if (!slot || slot?.uid || slot?.user?.uid) {
      await ctx.db.patch(args.intentId, {
        status: "expired",
        updatedAt: Date.now(),
      });
      if (intent.sourceNotificationId) {
        await ctx.db.patch(intent.sourceNotificationId, {
          status: "expired",
          updatedAt: Date.now(),
        });
      }
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.payment_result",
        toUid: payer._id,
        fromUid: payer._id,
        fromUsername: payerUsername,
        status: "expired",
        dedupeKey: `match.payment_result:${String(args.intentId)}:slot_unavailable`,
        dedupePolicy: "replace_active",
        matchroomId: intent.matchroomId,
        route: `/matchrooms/${String(intent.matchroomId)}`,
        title: "Payment expired",
        body: "This slot is no longer available, so the pending payment was closed. Choose another slot to continue.",
        data: {
          intentId: String(args.intentId),
          matchroomId: String(intent.matchroomId),
          decision: "expired",
          reason: "slot_unavailable",
          href: `/matchrooms/${String(intent.matchroomId)}`,
        },
      });
      throw new Error("This slot is no longer available.");
    }
    if (isJoinLocked(room)) {
      throw new Error("This matchroom is locked.");
    }

    await assertNoParticipantTimeConflict(ctx, {
      userIds: [payerUid],
      scheduledStartAt: room.scheduledStartAt || room.startTime || null,
      durationMinutes: room.durationMinutes || 60,
      excludeMatchroomId: String(room._id),
      message: "You already have a matchroom or booking request scheduled at this time.",
    });

    const amount = Number(intent.pricing?.totalCost || room.pricing?.perPlayer || 0);
    const walletBalance = Number(payer.walletBalance || 0);
    const isExternalPayment = Boolean(args.externalPaymentReference);
    if (!isExternalPayment && (!Number.isFinite(walletBalance) || walletBalance < amount)) {
      throw new Error("Insufficient wallet balance. Please add funds from Wallet.");
    }

    const role = intent.role || "Player";
    const rosterPatch = await buildMatchroomRosterPatch(
      ctx,
      room,
      payerUid,
      payerUsername,
      role,
      side,
      slotId,
    );

    const now = Date.now();
    const holdReference = getBookingHoldReference(args.intentId, args.externalPaymentReference);
    if (args.payFastReceiptId) {
      await holdPayFastBookingReceiptFundsInTransaction(ctx, {
        receiptId: args.payFastReceiptId, userId: payer._id, intentId: args.intentId, amount,
        reference: holdReference, metadata: { externalPaymentReference: `payfast:${String(args.payFastReceiptId)}`,
          matchroomId: String(room._id), slotId, intentId: String(args.intentId) },
      });
    } else {
      await ctx.runMutation(internal.wallet.holdFunds, {
        userId: payer._id, amount, reference: holdReference,
        metadata: { source: "booking_intent_payment_hold", provider: isExternalPayment ? "easypaisa" : "matchhai_wallet",
          externalPaymentReference: args.externalPaymentReference || null, matchroomId: String(room._id),
          slotId, intentId: String(args.intentId) },
      });
    }

    const captureSchedule = await scheduleBookingHoldCapture(ctx, args.intentId, room);
    await ctx.db.patch(intent.matchroomId, rosterPatch.patch);
    await syncMatchroomMembers(
      ctx,
      intent.matchroomId,
      (rosterPatch.patch.playerUids || []) as string[],
    );
    await ctx.db.patch(args.intentId, {
      status: "confirmed",
      paymentStatus: "paid",
      heldStatus: "held",
      heldReference: holdReference,
      heldAmount: amount,
      heldCreatedAt: now,
      captureScheduledAt: captureSchedule.captureScheduledAt,
      captureScheduledFnId: captureSchedule.captureScheduledFnId,
      updatedAt: now,
    });
    if (intent.sourceNotificationId) {
      await ctx.db.patch(intent.sourceNotificationId, {
        status: "accepted",
        updatedAt: now,
      });
    }
    await closePendingJoinRequestsForJoinedUser(ctx, intent.matchroomId, payer._id, now);

    await acceptSeatPaymentNotifications(ctx, payer._id, args.intentId, now);

    await addUserToMatchroomChatroom(ctx, intent.matchroomId, payerUid, now);

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.payment_result",
      toUid: payer._id,
      fromUid: payer._id,
      fromUsername: payerUsername,
      status: "accepted",
      dedupeKey: `match.payment_result:${String(args.intentId)}:paid`,
      dedupePolicy: "replace_active",
      matchroomId: intent.matchroomId,
      route: `/matchrooms/${String(intent.matchroomId)}`,
      title: "Payment successful",
      body: `Your payment was received. Your slot for ${room.title} is now confirmed.`,
      data: {
        intentId: String(args.intentId),
        matchroomId: String(intent.matchroomId),
        matchroomTitle: room.title,
        orderRefNum: String(args.externalPaymentReference || "").startsWith("easypaisa:")
          ? String(args.externalPaymentReference).replace(/^easypaisa:/, "")
          : null,
        decision: "paid",
        href: `/matchrooms/${String(intent.matchroomId)}`,
      },
    });

    if (rosterPatch.willBeFull && !isWalkInMatchroom(room)) {
      if (room.locationMode === "broadcast") {
        await dispatchBroadcastZoneRequestsForMatchroom(ctx, intent.matchroomId);
      } else if (room.locationMode === "zone") {
        await dispatchZoneAdminRequestForFullMatchroom(ctx, intent.matchroomId);
      }
    }

    return {
      ok: true,
      matchroomId: room._id,
      willBeFull: rosterPatch.willBeFull,
    };
}

export const payMatchroomSeatIntent = mutation({
  args: {
    intentId: v.id("bookingIntents"),
    userId: v.optional(v.id("users")),
    externalPaymentReference: v.optional(v.string()),
  },
  returns: v.object({ ok: v.boolean(), matchroomId: v.id("matchrooms"), alreadyConfirmed: v.optional(v.boolean()), willBeFull: v.optional(v.boolean()) }),
  handler: async (ctx, args) => {
    const actor = await requireVerifiedActor(ctx, args.userId ? String(args.userId) : undefined);
    if (args.externalPaymentReference !== undefined) {
      throw new Error("Provider funding references are controlled by the payment service.");
    }
    return await confirmMatchroomSeatIntentForUser(ctx, {
      intentId: args.intentId,
      userId: actor.convexUser._id,
    });
  },
});

export const confirmPaidMatchroomSeatIntentFromProvider = internalMutation({
  args: {
    intentId: v.id("bookingIntents"),
    userId: v.id("users"),
    externalPaymentReference: v.string(),
  },
  returns: v.object({ ok: v.boolean(), matchroomId: v.id("matchrooms"), alreadyConfirmed: v.optional(v.boolean()), willBeFull: v.optional(v.boolean()) }),
  handler: async (ctx, args) => {
    if (!args.externalPaymentReference.startsWith("easypaisa:")) throw new Error("Unknown funding reference.");
    const payment = await requireLegacyFundingEvidence(ctx, args.externalPaymentReference.slice("easypaisa:".length), args.userId, "booking_intent");
    const intent = await ctx.db.get(args.intentId);
    const user = await ctx.db.get(args.userId);
    if (!intent || !user || payment.bookingIntentId !== intent._id || intent.createdByUid !== args.userId
      || intent.pricing?.totalCost !== payment.amount || (intent.pricing?.currency != null && intent.pricing.currency !== "PKR")) {
      throw new Error("Funding does not match the stored booking purpose.");
    }
    assertKycAccessAllowed(user, KYC_VERIFICATION_REQUIRED_MESSAGE);
    return await confirmMatchroomSeatIntentForUser(ctx, args);
  },
});

// PayFast uses its verified receipt directly to fund the booking hold; it does
// not create a wallet deposit or fabricate a legacy Easypaisa transaction.
export const confirmPaidMatchroomSeatIntentFromPayFast = internalMutation({
  args: { receiptId: v.id("paymentReceipts"), intentId: v.id("bookingIntents") },
  returns: v.object({ ok: v.boolean(), matchroomId: v.id("matchrooms"), alreadyConfirmed: v.optional(v.boolean()), willBeFull: v.optional(v.boolean()) }),
  handler: async (ctx, args) => {
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt || receipt.provider !== "payfast" || !(receipt.environment === "sandbox" || receipt.environment === "production") || receipt.applicationState !== "pending"
      || receipt.fulfillmentState !== "pending") {
      throw new Error("PayFast booking receipt is not awaiting domain fulfillment.");
    }
    const [intent, attempt, paymentIntent, evidence] = await Promise.all([
      ctx.db.get(args.intentId), ctx.db.get(receipt.attemptId), ctx.db.get(receipt.intentId),
      ctx.db.get(receipt.verificationEvidenceId),
    ]);
    const tokenEvent = receipt.environment === "sandbox" ? await ctx.db.get(receipt.tokenIssueEventId) : null;
    const financialReview = receipt.environment === "production" ? await ctx.db.get(receipt.reconciliationEvidenceId) : null;
    if (!intent || !attempt || !paymentIntent || !evidence
      || (receipt.environment === "sandbox" && !tokenEvent) || (receipt.environment === "production" && !financialReview)
      || receipt.intentId !== attempt.paymentIntentId
      || receipt.userId !== intent.createdByUid || receipt.amountMinor !== Math.round(Number(intent.pricing?.totalCost || 0) * 100)
      || receipt.currency !== "PKR" || attempt.userId !== receipt.userId || attempt.status !== "paid"
      || attempt.amountMinor !== receipt.amountMinor || attempt.currency !== receipt.currency
      || paymentIntent.purpose.kind !== "booking_intent" || paymentIntent.purpose.bookingIntentId !== intent._id
      || paymentIntent.quote.source !== "booking_intent" || paymentIntent.quote.bookingIntentId !== intent._id
      || paymentIntent.quote.matchroomId !== intent.matchroomId || paymentIntent.quote.amountMinor !== receipt.amountMinor
      || paymentIntent.quote.currency !== "PKR" || evidence.state !== "verified" || evidence.attemptId !== attempt._id
      || evidence.transactionId !== receipt.providerTransactionId
      || (tokenEvent !== null && (tokenEvent.kind !== "payfast_token_issued" || tokenEvent.attemptId !== attempt._id))
      || (financialReview !== null && (financialReview.inboxId !== evidence._id
        || financialReview.transactionId !== receipt.providerTransactionId || financialReview.amountMinor !== receipt.amountMinor))) {
      throw new Error("PayFast receipt does not match the stored booking purpose.");
    }
    const user = await ctx.db.get(receipt.userId);
    if (!user || user._id !== intent.createdByUid) throw new Error("Booking payer identity requires review.");
    assertKycAccessAllowed(user, KYC_VERIFICATION_REQUIRED_MESSAGE);
    return await confirmMatchroomSeatIntentForUser(ctx, { intentId: intent._id, userId: user._id,
      externalPaymentReference: `payfast:${String(receipt._id)}`, payFastReceiptId: receipt._id });
  },
});

// Kick player from matchroom
export const kickFromMatchroom = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    callerUid: v.string(),
    playerUid: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.playerUid === args.callerUid) throw new Error("You cannot kick yourself.");

    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found.");
    const verified = await requireVerifiedActor(ctx, args.callerUid);
    if (String(verified.convexUser._id) !== String(args.callerUid)) throw new Error("You can only act as yourself.");

    const caller = await resolveUserByAnyId(ctx, args.callerUid);
    const player = await resolveUserByAnyId(ctx, args.playerUid);
    const roomHost = await resolveUserByAnyId(ctx, room.hostUid);
    const captainA = await resolveUserByAnyId(ctx, getTeamACaptainUid(room));
    const captainB = await resolveUserByAnyId(ctx, room.captainUidB);
    if (!caller || !player) throw new Error("User not found.");

    const isHost = !!roomHost && roomHost._id === caller._id && isCurrentRoomMember(room, String(caller._id));
    const slotsA = room.slotsA || [];
    const slotsB = room.slotsB || [];
    const inTeamA = slotsA.some((s: any) => String(s?.uid || s?.user?.uid || "") === String(player._id));
    const inTeamB = slotsB.some((s: any) => String(s?.uid || s?.user?.uid || "") === String(player._id));
    const isCaptainA = !!captainA && captainA._id === caller._id;
    const isCaptainB = !!captainB && captainB._id === caller._id;
    const canKick = isCurrentRoomMember(room, String(caller._id))
      && (isHost || (inTeamA && isCaptainA) || (inTeamB && isCaptainB));

    if (!canKick) throw new Error("You do not have permission to kick this player.");

    const updatedPlayers = room.players.filter((p) => String(p.uid) !== String(player._id));
    const updatedUids = room.playerUids.filter((uid) => String(uid) !== String(player._id));

    const releaseSlot = (slots: any[]) =>
      slots.map((s: any) => {
        const slotUid = s?.uid || s?.user?.uid;
        const reservedUid = s?.reservedForUid || s?.reservedFor?.uid;
        if (String(slotUid || "") === String(player._id) || String(reservedUid || "") === String(player._id)) {
          return { slotId: s.slotId, status: "open" as const, role: s.role };
        }
        return s;
      });

    const now = Date.now();
    const skillStats = await buildRoomSkillStats(ctx, room.game, updatedUids);
    const updates: any = {
      players: updatedPlayers,
      playerUids: updatedUids,
      currentPlayers: updatedPlayers.length,
      slotsA: releaseSlot(slotsA),
      slotsB: releaseSlot(slotsB),
      updatedAt: now,
      avgSkillScoreLive: skillStats.avgSkillScoreLive,
      totalSkillSum: skillStats.totalSkillSum,
      ratedPlayerCount: skillStats.ratedPlayerCount,
    };

    if (captainA?._id === player._id) updates.captainUidA = undefined;
    if (captainB?._id === player._id) updates.captainUidB = undefined;

    await ctx.db.patch(args.matchroomId, withLifecycleDueAt(room, updates, now));
    await syncMatchroomMembers(ctx, args.matchroomId, updatedUids);

    // Remove from chatroom
    const chatrooms = await ctx.db
      .query("chatrooms")
      .withIndex("by_matchroomId", (q) => q.eq("matchroomId", args.matchroomId))
      .take(1);
    if (chatrooms.length > 0) {
      const chat = chatrooms[0];
      const participantUids = (chat.participantUids || []).filter((uid) => String(uid) !== String(player._id));
      await ctx.db.patch(chat._id, { participantUids, updatedAt: now });
      const member = await ctx.db
        .query("chatroomMembers")
        .withIndex("by_chatroomId_and_userId", (q: any) =>
          q.eq("chatroomId", chat._id).eq("userId", String(player._id))
        )
        .unique();
      if (member) {
        await ctx.db.delete(member._id);
      }
    }

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.participant_removed",
      toUid: player._id,
      fromUid: caller._id,
      fromUsername: caller.username || caller.fullName || "Captain",
      status: "rejected",
      dedupeKey: `match.participant_removed:${String(args.matchroomId)}:${String(player._id)}:${now}`,
      dedupePolicy: "replace_active",
      matchroomId: args.matchroomId,
      route: `/matchrooms/${String(args.matchroomId)}`,
      title: "Removed from matchroom",
      body: `You were removed from ${room.title}.`,
      data: {
        matchroomId: String(args.matchroomId),
        matchroomTitle: room.title,
        href: `/matchrooms/${String(args.matchroomId)}`,
      },
    });

    return { ok: true, message: "Player kicked successfully." };
  },
});

// Transfer matchroom captain
export const transferMatchroomCaptain = mutation({
  args: {
    matchroomId: v.id("matchrooms"),
    callerUid: v.string(),
    team: v.union(v.literal("A"), v.literal("B")),
    newCaptainUid: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) throw new Error("Matchroom not found");
    const verified = await requireVerifiedActor(ctx, args.callerUid);
    if (String(verified.convexUser._id) !== String(args.callerUid)) throw new Error("You can only act as yourself.");

    const currentCaptainUid = args.team === "A" ? room.captainUidA : room.captainUidB;
    const caller = await resolveUserByAnyId(ctx, args.callerUid);
    const newCaptain = await resolveUserByAnyId(ctx, args.newCaptainUid);
    const currentCaptain = await resolveUserByAnyId(
      ctx,
      currentCaptainUid || (args.team === "A" ? getTeamACaptainUid(room) : undefined),
    );
    const roomHost = await resolveUserByAnyId(ctx, room.hostUid);

    if (!caller || !newCaptain) {
      throw new Error("User not found");
    }

    const isHost = !!roomHost && roomHost._id === caller._id;

    const callerIsRoomMember = isCurrentRoomMember(room, String(caller._id));
    if (!callerIsRoomMember || ((!currentCaptain || currentCaptain._id !== caller._id) && !isHost)) {
      throw new Error("Only the current captain or the host can transfer leadership.");
    }

    // Verify new captain is in the team
    const slots = args.team === "A" ? room.slotsA : room.slotsB;
    const isMember = (slots || []).some((s: any) => String(s?.uid || s?.user?.uid || "") === String(newCaptain._id));
    if (!isMember) {
      throw new Error("Target player must be in your team to become captain.");
    }

    const now = Date.now();
    const updateData: any = { updatedAt: now };
    if (args.team === "A") {
      updateData.captainUidA = String(newCaptain._id);
    } else {
      updateData.captainUidB = String(newCaptain._id);
    }

    await ctx.db.patch(args.matchroomId, updateData);
    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "match.captain_transferred",
      toUid: newCaptain._id,
      fromUid: caller._id,
      fromUsername: caller.username || caller.fullName || "Captain",
      status: "accepted",
      dedupeKey: `match.captain_transferred:${String(args.matchroomId)}:${String(newCaptain._id)}:${args.team}`,
      dedupePolicy: "replace_active",
      matchroomId: args.matchroomId,
      route: `/matchrooms/${String(args.matchroomId)}`,
      title: "You are now captain",
      body: `Captaincy for team ${args.team} in ${room.title} was transferred to you.`,
      data: {
        matchroomId: String(args.matchroomId),
        team: args.team,
        href: `/matchrooms/${String(args.matchroomId)}`,
      },
    });

    if (currentCaptain && String(currentCaptain._id) !== String(newCaptain._id)) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "match.captain_transferred",
        toUid: currentCaptain._id,
        fromUid: newCaptain._id,
        fromUsername: newCaptain.username || newCaptain.fullName || "Captain",
        status: "accepted",
        dedupeKey: `match.captain_transferred:${String(args.matchroomId)}:${String(currentCaptain._id)}:${args.team}`,
        dedupePolicy: "replace_active",
        matchroomId: args.matchroomId,
        route: `/matchrooms/${String(args.matchroomId)}`,
        title: "Captaincy transferred",
        body: `Captaincy for team ${args.team} in ${room.title} was transferred to ${newCaptain.username || newCaptain.fullName || "a teammate"}.`,
        data: {
          matchroomId: String(args.matchroomId),
          team: args.team,
          href: `/matchrooms/${String(args.matchroomId)}`,
        },
      });
    }
    return { ok: true, message: `Captaincy successfully transferred to ${args.team} teammate.` };
  },
});

// Cancel all pending matchroom join requests for a user
export const cancelUserPendingMatchroomRequests = mutation({
  args: { userUid: v.id("users") },
  handler: async (ctx, args) => {
    const actor = await requireCurrentUser(ctx);
    if (String(actor.user._id) !== String(args.userUid)) throw new Error("Not authorized");
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_fromUid", (q) => q.eq("fromUid", args.userUid))
      .collect();

    const pending = notifications.filter(
      (n) => isMatchJoinRequestNotification(n) && n.status === "pending"
    );

    const now = Date.now();
    for (const notif of pending) {
      await ctx.db.patch(notif._id, { status: "expired", updatedAt: now });
    }

    return { ok: true, count: pending.length };
  },
});

// ============================================
// INTERNAL MUTATIONS
// ============================================

// A terminal broadcast search with no confirmed venue is a terminal matchroom
// failure as well. Reuse the regular expiry ledger paths so booking holds,
// captured seat payments, challenge holds, allocated resources, and any exact
// evidence-backed room-create payment are settled idempotently.
export const settleBroadcastFailure = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { settled: false, reason: "missing_room" };
    if (
      room.locationMode !== "broadcast" ||
      !["failed", "expired"].includes(String(room.broadcastRequestStatus || "")) ||
      room.venueConfirmedAt || room.confirmedZoneId
    ) {
      return { settled: false, reason: "broadcast_not_failed" };
    }

    const reason = `broadcast_${args.reason}`;
    if (room.status !== "expired" && room.status !== "cancelled") {
      await expireMatchroomForInvalidLifecycle(ctx, args.matchroomId, room, reason);
    }

    // Terminal expiry is idempotent; retry the money legs explicitly as well
    // so a previously terminal room can finish a partially completed repair.
    const releaseResult = await releaseHeldBookingIntentsForMatchroom(ctx, args.matchroomId, reason);
    if (releaseResult.errors.length) {
      throw new Error("Broadcast booking holds require settlement review.");
    }
    const refundResult = await refundCapturedBookingIntentsForMatchroom(ctx, args.matchroomId, reason);
    if (refundResult.errors.length) {
      throw new Error("Broadcast captured payments require settlement review.");
    }
    await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
      matchroomId: args.matchroomId,
      action: "release",
      reason,
    });
    const createRefund = await refundDirectMatchroomCreatePayment(ctx, args.matchroomId, reason);

    const remainingIntents = await ctx.db
      .query("bookingIntents")
      .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", args.matchroomId))
      .collect();
    if (remainingIntents.some((intent: any) => intent.heldStatus === "held" || intent.heldStatus === "captured")) {
      throw new Error("Broadcast booking funds remain unsettled and require review.");
    }

    return {
      settled: true,
      reason,
      releasedHolds: releaseResult.releasedCount,
      refundedCaptures: refundResult.refundedCount,
      refundedCreatePayment: createRefund.refunded,
    };
  },
});

// Check and expire matchrooms (called by scheduled job)
export const checkExpiration = internalMutation({
  args: { matchroomId: v.id("matchrooms") },
  handler: async (ctx, args) => {
    const matchroom = await ctx.db.get(args.matchroomId);
    if (matchroom?.status === "expired") {
      try {
        await assertMatchroomCancellationFundsSettled(ctx, args.matchroomId);
        return { changed: false, reason: "already_expired_settled" };
      } catch {
        return await expireMatchroomForInvalidLifecycle(
          ctx,
          args.matchroomId,
          matchroom,
          String(matchroom.cancelReason || "matchroom_expired"),
        );
      }
    }
    if (matchroom && shouldExpireForNotFull(matchroom, Date.now())) {
      return await expireMatchroomForInvalidLifecycle(ctx, args.matchroomId, matchroom, "matchroom_expired");
    }
    return { changed: false, reason: "not_expirable" };
  },
});

export const runLifecycleSweep = internalMutation({
  args: {
    batchSize: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!isMaintenanceJobEnabled("MATCHHAI_ENABLE_LIFECYCLE_CRON")) {
      return {
        disabled: true,
        inspectedRooms: 0,
        changedRooms: 0,
        expiredNotifications: 0,
        useIndexedSweep: false,
      };
    }

    const batchSize = Math.max(1, Math.min(50, Math.floor(Number(args.batchSize || 25))));
    const now = Date.now();
    // Keep the status scan available during the schema/backfill rollout. The
    // production flag is enabled only after every existing room has a due time.
    const useIndexedSweep = true;
    let changedRooms = 0;
    let expiredNotifications = 0;
    let inspectedRooms = 0;

    let remainingRooms = batchSize;
    for (const status of ["open", "locked", "in-progress", "completed"]) {
      if (remainingRooms <= 0) break;
      const rooms = useIndexedSweep
        ? await ctx.db
            .query("matchrooms")
            .withIndex("by_status_and_lifecycleDueAt", (q: any) =>
              q
                .eq("status", status)
                .gte("lifecycleDueAt", 0)
                .lte("lifecycleDueAt", now),
            )
            .take(remainingRooms)
        : await ctx.db
            .query("matchrooms")
            .withIndex("by_status", (q: any) => q.eq("status", status))
            .take(remainingRooms);

      for (const room of rooms) {
        remainingRooms -= 1;
        inspectedRooms += 1;
        if (shouldExpireForNotFull(room, now)) {
          const result = await expireMatchroomForInvalidLifecycle(
            ctx,
            room._id,
            room,
            "scheduled_start_roster_incomplete",
          );
          if (result.changed) changedRooms += 1;
          continue;
        }

        const selectedVenueLockAt = getRoomLockAtMs(room);
        if (
          room.locationMode === "zone" && room.zoneId &&
          !room.venueConfirmedAt && !room.confirmedZoneId && room.zoneAdminApproved !== true &&
          typeof selectedVenueLockAt === "number" && selectedVenueLockAt <= now
        ) {
          const result = await expireMatchroomForInvalidLifecycle(
            ctx, room._id, room, "selected_venue_acceptance_deadline",
          );
          if (result.changed) changedRooms += 1;
          continue;
        }

        if (
          room.locationMode === "broadcast" &&
          !room.venueConfirmedAt &&
          !room.confirmedZoneId &&
          !["zone_confirmed", "failed", "expired", "cancelled"].includes(String(room.broadcastRequestStatus || ""))
        ) {
          const lockAt = getRoomLockAtMs(room);
          const isPastLockAt = typeof lockAt === "number" && lockAt <= now;

          if (room.broadcastRequestStatus === "waiting_for_fill" || room.broadcastRequestStatus === "idle") {
            const result = isPastLockAt
              ? await finalizeBroadcastFailure(ctx, room._id, "no_zone_response")
              : await dispatchBroadcastZoneRequestsForMatchroom(ctx, room._id);
            if ((result as any).changed || (result as any).dispatched) changedRooms += 1;
            if ((result as any).changed || (result as any).dispatched) continue;
          } else if (
            room.broadcastRequestStatus === "waiting_for_zones" &&
            Number(room.broadcastRequestExpiresAt || 0) > 0 &&
            Number(room.broadcastRequestExpiresAt) <= now
          ) {
            const result = await finalizeBroadcastFailure(ctx, room._id, "no_zone_response");
            if ((result as any).changed) changedRooms += 1;
            if ((result as any).changed) continue;
          }
        }

        if (room.status === "open" || room.status === "locked") {
          await maybeSendMatchroomReminders(ctx, room, now);

          // Auto-start full rooms whose kickoff is due so they don't linger in
          // "locked"/"full" forever when no privileged user re-opens the room
          // (the QA "completed match still shows Lobby Full" case). Mirrors the
          // start transition in `syncLifecycleIfDue`. Money-safe: fund capture
          // and venue payout only happen at COMPLETION, which stays gated to the
          // captain/admin result flow and is never auto-triggered here. Rooms
          // still awaiting a venue are skipped so we never start an
          // unconfirmed booking.
          if (canStartMatchroom(room, now).ok) {
            await ctx.db.patch(room._id, withLifecycleDueAt(room, {
              status: "in-progress",
              startTime: room.startTime || room.scheduledStartAt,
              startedAt: now,
              startedWithFullRoster: true,
              startedPlayerCount: getConfirmedPlayerCount(room),
              captainUidA: getTeamACaptainUid(room) || undefined,
              updatedAt: now,
            }, now));
            changedRooms += 1;
            continue;
          }
        }

        if (room.status === "in-progress") {
          if (shouldExpireInProgressRoom(room, now)) {
            const result = await expireMatchroomForInvalidLifecycle(
              ctx,
              room._id,
              room,
              "in_progress_roster_incomplete",
            );
            if (result.changed) changedRooms += 1;
            continue;
          }
          const durationMinutes = Math.max(1, Number(room.durationMinutes || 60));
          const startMs = getScheduleRoomStartMs(room);
          const completeDue = Boolean(startMs && startMs + durationMinutes * 60 * 1000 <= now);
          const validation = canCompleteMatchroom(room, now);
          if (completeDue && !validation.ok) {
            const result = await expireMatchroomForInvalidLifecycle(
              ctx,
              room._id,
              room,
              `invalid_in_progress_${validation.reason}`,
            );
            if (result.changed) changedRooms += 1;
            continue;
          }
          if (validation.ok) {
            const result = await completeMatchroomForResultVerification(ctx, room._id, room, now);
            if (result.changed) changedRooms += 1;
          }
          continue;
        }

        if (room.status === "completed") {
          const rv: any = room.resultVerification || {};
          const validation = canEnterResultVerification(room);
          if (rv.status !== "resolved" && rv.status !== "admin_review" && !validation.ok) {
            await markInvalidResultVerificationForAdminReview(
              ctx,
              room._id,
              room,
              validation.reason,
            );
            changedRooms += 1;
          } else if (validation.ok && (!rv.status || rv.status === "pending")) {
            // Result verification is open and valid — remind captains to report.
            await maybeSendResultVerificationRequired(ctx, room);
            await ctx.db.patch(room._id, {
              resultVerification: {
                ...rv,
                status: rv.status || "pending",
                lifecyclePromptedAt: now,
              },
              lifecycleDueAt: undefined,
              updatedAt: now,
            });
            changedRooms += 1;
          }
          continue;
        }

        // A due room that did not transition has reached the next meaningful
        // reminder/expiry/start time. Move it forward once so the indexed sweep
        // never keeps rereading it every two minutes.
        const lifecycleDueAt = getLifecycleDueAt(room, now);
        if (room.lifecycleDueAt !== lifecycleDueAt) {
          await ctx.db.patch(room._id, { lifecycleDueAt, updatedAt: now });
        }
      }
    }

    const pendingNotifications = useIndexedSweep
      ? await ctx.db
          .query("notifications")
          .withIndex("by_status_and_expiresAt", (q: any) =>
            q
              .eq("status", "pending")
              .gte("expiresAt", 0)
              .lte("expiresAt", now),
          )
          .take(batchSize)
      : await ctx.db
          .query("notifications")
          .withIndex("by_status", (q: any) => q.eq("status", "pending"))
          .take(batchSize);
    for (const notification of pendingNotifications) {
      if (!isMatchJoinRequestNotification(notification)) continue;
      if (!notification.expiresAt || notification.expiresAt > now) continue;
      await ctx.db.patch(notification._id, {
        status: "expired",
        updatedAt: now,
        data: {
          ...(notification.data || {}),
          expiredReason: "join_request_ttl_elapsed",
        },
      });
      expiredNotifications += 1;
    }

    return { inspectedRooms, changedRooms, expiredNotifications, useIndexedSweep };
  },
});

export const captureBookingIntentHold = internalMutation({
  args: { intentId: v.id("bookingIntents") },
  handler: async (ctx, args) => {
    const intent = await ctx.db.get(args.intentId);
    if (!intent || intent.heldStatus !== "held" || !intent.heldReference) {
      return { captured: false, reason: "not_held" };
    }

    const room = await ctx.db.get(intent.matchroomId);
    if (!room) {
      return await releaseBookingIntentHold(ctx, intent, "missing_matchroom");
    }
    if (room.status === "cancelled" || room.status === "expired") {
      return await releaseBookingIntentHold(ctx, intent, `matchroom_${room.status}`);
    }

    if (isAwaitingVenueApproval(room) && getHoldCaptureAt(room) <= Date.now()) {
      await performAdminCancel(ctx, {
        matchroomId: intent.matchroomId,
        adminUid: "system:venue_approval_deadline",
        reason: "venue_not_approved_by_kickoff",
        note: "The venue request was still pending at kickoff.",
      });
      return { captured: false, reason: "venue_not_approved_by_kickoff" };
    }

    const amount = Number(intent.heldAmount || intent.pricing?.totalCost || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { captured: false, reason: "invalid_amount" };
    }

    const captureReference = getBookingCaptureReference(args.intentId);
    await ctx.runMutation(internal.wallet.captureHeldFunds, {
      userId: intent.createdByUid,
      amount,
      reference: captureReference,
      originalHoldReference: intent.heldReference,
      metadata: {
        source: "booking_hold_capture",
        intentId: String(args.intentId),
        matchroomId: String(intent.matchroomId),
      },
    });

    const now = Date.now();
    await ctx.db.patch(args.intentId, {
      heldStatus: "captured",
      heldCapturedAt: now,
      updatedAt: now,
    });

    await maybeMarkMerchantCapturedAfterHoldCapture(ctx, intent.matchroomId);
    return { captured: true, reference: captureReference, amount };
  },
});

export const releaseBookingIntentHoldForReason = internalMutation({
  args: {
    intentId: v.id("bookingIntents"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const intent = await ctx.db.get(args.intentId);
    return await releaseBookingIntentHold(ctx, intent, args.reason);
  },
});

export const releaseHoldsForMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const result = await releaseHeldBookingIntentsForMatchroom(ctx, args.matchroomId, args.reason);
    // Team Challenge: also return both captains' held funds (zone-reject path).
    await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
      matchroomId: args.matchroomId,
      action: "release",
      reason: args.reason,
    });
    return result;
  },
});

export const refundCapturedHoldsForMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    return await refundCapturedBookingIntentsForMatchroom(ctx, args.matchroomId, args.reason);
  },
});

export const refundCreatePaymentForMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
  },
  handler: async (ctx, args): Promise<MatchroomCreateRefundResult> => {
    return await refundDirectMatchroomCreatePayment(ctx, args.matchroomId, args.reason);
  },
});

export const notifyPlayersOfMatchroomCancellation = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { notified: 0, skipped: "missing_matchroom" };
    return await notifyMatchroomCancelledPlayers(ctx, room, args.matchroomId, args.reason, args.note);
  },
});

export const notifyAreaPlayersOfNewMatchroomBatch = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    targetAreas: v.array(v.string()),
    targetCity: v.optional(v.string()),
    venueLabel: v.string(),
    gameLabel: v.string(),
    scheduleLabel: v.string(),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return { notified: 0, skipped: "missing_matchroom" };
    if (["cancelled", "expired", "completed"].includes(String(room.status || ""))) {
      return { notified: 0, skipped: "terminal_matchroom" };
    }
    if (room.isPrivate === true || String(room.bookingSource || "").toLowerCase() === "walkin") {
      return { notified: 0, skipped: "private_or_walkin_matchroom" };
    }

    const targetAreaKeys = new Set(
      args.targetAreas.map((area) => normalizeAudienceToken(area)).filter(Boolean),
    );
    if (targetAreaKeys.size === 0) return { notified: 0, skipped: "missing_area" };

    const targetCityKey = normalizeAudienceToken(args.targetCity);
    const joinedUids = new Set(getMatchroomNotificationRecipientUids(room));
    const page = await ctx.db
      .query("users")
      .withIndex("by_accountType_updatedAt", (q: any) => q.eq("accountType", "player"))
      .order("desc")
      .paginate({
        numItems: NEW_MATCHROOM_AREA_NOTIFICATION_BATCH_SIZE,
        cursor: args.cursor || null,
      });

    let notified = 0;
    const notificationErrors: Array<{ userId: string; message: string }> = [];
    for (const user of page.page) {
      if (!user || joinedUids.has(String(user._id))) continue;
      if (isUserHiddenFromPublic(user)) continue;
      if (isAccountSuspensionActive(user)) continue;
      if (user.onboardingCompleted !== true) continue;
      if (!isGameEnabledForUser(user, room.game)) continue;
      if (targetCityKey) {
        const userCityKey = normalizeAudienceToken(user.city);
        if (userCityKey && userCityKey !== targetCityKey) continue;
      }
      const userAreaKeys = new Set(
        (Array.isArray(user.areasPreferred) ? user.areasPreferred : [])
          .map((area: any) => normalizeAudienceToken(area))
          .filter(Boolean),
      );
      let areaMatches = false;
      for (const key of targetAreaKeys) {
        if (userAreaKeys.has(key)) {
          areaMatches = true;
          break;
        }
      }
      if (!areaMatches) continue;

      try {
        await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
          type: NEW_MATCHROOM_AREA_NOTIFICATION_TYPE,
          toUid: user._id,
          status: "pending",
          dedupeKey: `${NEW_MATCHROOM_AREA_NOTIFICATION_TYPE}:${String(args.matchroomId)}:${String(user._id)}`,
          dedupePolicy: "upsert_active",
          pushPolicy: "eligible",
          matchroomId: args.matchroomId,
          entity: { kind: "matchroom", id: String(args.matchroomId) },
          route: `/matchrooms/${String(args.matchroomId)}`,
          title: `${args.gameLabel} matchroom created near you`,
          body: `${room.title || "A matchroom"} at ${args.venueLabel} is scheduled for ${args.scheduleLabel}.`,
          data: {
            matchroomId: args.matchroomId,
            matchroomTitle: room.title || "Matchroom",
            game: room.game,
            gameLabel: args.gameLabel,
            venueLabel: args.venueLabel,
            scheduleLabel: args.scheduleLabel,
            targetAreas: args.targetAreas,
            href: `/matchrooms/${String(args.matchroomId)}`,
          },
        });
        notified += 1;
      } catch (error: any) {
        notificationErrors.push({
          userId: String(user._id),
          message: String(error?.message || error || "Failed to notify player."),
        });
      }
    }

    if (!page.isDone) {
      if (!page.continueCursor || page.continueCursor === args.cursor) {
        throw new Error("Matchroom-area notification pagination made no progress.");
      }
      await ctx.scheduler.runAfter(0, internal.matchrooms.notifyAreaPlayersOfNewMatchroomBatch, {
        matchroomId: args.matchroomId,
        targetAreas: args.targetAreas,
        targetCity: args.targetCity,
        venueLabel: args.venueLabel,
        gameLabel: args.gameLabel,
        scheduleLabel: args.scheduleLabel,
        cursor: page.continueCursor,
      });
    }

    return { notified, notificationErrors, isDone: page.isDone };
  },
});

export const returnPaymentsForCancelledMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const errors: Array<{ stage: string; message: string }> = [];

    let creatorRefund: MatchroomCreateRefundResult | null = null;
    try {
      creatorRefund = await refundDirectMatchroomCreatePayment(ctx, args.matchroomId, args.reason);
    } catch (error: any) {
      errors.push({
        stage: "creator_refund",
        message: String(error?.message || error || "Failed to refund matchroom creator payment."),
      });
    }

    let releaseResult: any = null;
    try {
      releaseResult = await releaseHeldBookingIntentsForMatchroom(ctx, args.matchroomId, args.reason);
      for (const error of releaseResult?.errors || []) {
        errors.push({
          stage: "booking_hold_release",
          message: `Intent ${error.intentId}: ${error.message}`,
        });
      }
    } catch (error: any) {
      errors.push({
        stage: "booking_hold_release",
        message: String(error?.message || error || "Failed to release booking holds."),
      });
    }

    let capturedRefundResult: any = null;
    try {
      capturedRefundResult = await refundCapturedBookingIntentsForMatchroom(ctx, args.matchroomId, args.reason);
      for (const error of capturedRefundResult?.errors || []) {
        errors.push({
          stage: "booking_capture_refund",
          message: `Intent ${error.intentId}: ${error.message}`,
        });
      }
    } catch (error: any) {
      errors.push({
        stage: "booking_capture_refund",
        message: String(error?.message || error || "Failed to refund captured booking holds."),
      });
    }

    let teamChallengeResult: any = null;
    try {
      teamChallengeResult = await ctx.runMutation(internal.teamChallenges.settleForMatchroom, {
        matchroomId: args.matchroomId,
        action: "release",
        reason: args.reason,
      });
      const challenge = await ctx.db
        .query("teamChallenges")
        .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", args.matchroomId))
        .first();
      if (challenge?.teamAPaymentState === "held" || challenge?.teamBPaymentState === "held") {
        errors.push({
          stage: "team_challenge_release",
          message: "A Team Challenge payment remains held after cancellation settlement.",
        });
      }
    } catch (error: any) {
      errors.push({
        stage: "team_challenge_release",
        message: String(error?.message || error || "Failed to release team challenge holds."),
      });
    }

    let cancellationNotificationResult: any = null;
    let cancellationNotificationError: string | null = null;
    try {
      const room = await ctx.db.get(args.matchroomId);
      if (room?.status === "cancelled") {
        cancellationNotificationResult = await notifyMatchroomCancelledPlayers(
          ctx,
          room,
          args.matchroomId,
          args.reason,
        );
      }
    } catch (error: any) {
      cancellationNotificationError = String(error?.message || error || "Failed to notify cancelled matchroom players.");
    }

    try {
      await assertMatchroomCancellationFundsSettled(ctx, args.matchroomId);
    } catch (error: any) {
      errors.push({
        stage: "settlement_postcondition",
        message: String(error?.message || error || "Matchroom funds remain unsettled."),
      });
    }

    return {
      ok: errors.length === 0,
      creatorRefund,
      releaseResult,
      capturedRefundResult,
      teamChallengeResult,
      cancellationNotificationResult,
      cancellationNotificationError,
      errors,
    };
  },
});

function summarizeWalletTransaction(transaction: any) {
  if (!transaction) return null;
  return {
    id: String(transaction._id),
    userId: String(transaction.userId || ""),
    type: transaction.type,
    amount: transaction.amount,
    status: transaction.status,
    reference: transaction.reference || null,
    metadata: transaction.metadata || null,
    createdAt: transaction.createdAt || null,
  };
}

export const diagnoseMatchroomRefundState = internalQuery({
  args: {
    matchroomId: v.id("matchrooms"),
  },
  handler: async (ctx, args) => {
    const context = await getMatchroomCreateRefundContext(ctx, args.matchroomId);
    const intents = await ctx.db
      .query("bookingIntents")
      .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", args.matchroomId))
      .collect();

    return {
      matchroom: context.room
        ? {
            id: String(context.room._id),
            status: context.room.status,
            cancelReason: context.room.cancelReason || null,
            hostUid: context.room.hostUid,
            paymentStatus: context.room.paymentStatus || null,
            paymentAmount: context.room.paymentAmount || null,
            refundStatus: context.room.refundStatus || null,
            refundCompletedAt: context.room.refundCompletedAt || null,
          }
        : null,
      hostUser: context.hostUser
        ? {
            id: String(context.hostUser._id),
            username: context.hostUser.username || null,
            email: context.hostUser.email || null,
            walletBalance: context.hostUser.walletBalance || 0,
            walletHeldBalance: context.hostUser.walletHeldBalance || 0,
          }
        : null,
      createReference: context.createReference,
      refundReference: context.refundReference,
      originalCreatePayment: summarizeWalletTransaction(context.originalPayment),
      exactCreateTransactions: context.exactCreateTransactions.map(summarizeWalletTransaction),
      existingCreateRefunds: context.existingRefunds.map(summarizeWalletTransaction),
      hostMatchroomTransactions: context.hostRecentTransactions
        .filter((transaction: any) => String(transaction?.metadata?.matchroomId || "") === String(args.matchroomId))
        .map(summarizeWalletTransaction),
      bookingIntents: intents.map((intent: any) => ({
        id: String(intent._id),
        createdByUid: String(intent.createdByUid || ""),
        status: intent.status || null,
        paymentStatus: intent.paymentStatus || null,
        heldStatus: intent.heldStatus || null,
        heldAmount: intent.heldAmount || null,
        heldReference: intent.heldReference || null,
        pricingTotalCost: intent.pricing?.totalCost || null,
        selectedSlotIds: intent.selectedSlotIds || [],
      })),
    };
  },
});

export const repairMissingCreateRefundForMatchroom = internalMutation({
  args: {
    matchroomId: v.id("matchrooms"),
    confirm: v.string(),
    reason: v.optional(v.string()),
    allowFallback: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<MatchroomCreateRefundResult & { ok: boolean }> => {
    if (args.confirm !== "REFUND_MATCHROOM_CREATE_PAYMENT") {
      throw new Error('Pass confirm: "REFUND_MATCHROOM_CREATE_PAYMENT" to repair this matchroom refund.');
    }

    const room = await ctx.db.get(args.matchroomId);
    if (!room) {
      return { ok: false, refunded: false, reason: "matchroom_not_found" };
    }
    if (room.status !== "cancelled") {
      return { ok: false, refunded: false, reason: "matchroom_not_cancelled" };
    }
    if (String(room.paymentStatus || "") !== "paid") {
      return { ok: false, refunded: false, reason: "matchroom_payment_not_paid" };
    }

    const result = await refundDirectMatchroomCreatePayment(
      ctx,
      args.matchroomId,
      args.reason || String(room.cancelReason || "manual_repair_missing_create_refund"),
      { allowFallback: args.allowFallback !== false },
    );

    if (result.refunded || result.alreadyApplied) {
      await ctx.db.patch(args.matchroomId, {
        refundStatus: "completed",
        refundCompletedAt: Date.now(),
        updatedAt: Date.now(),
      });
    }

    return { ok: result.refunded || Boolean(result.alreadyApplied), ...result };
  },
});

export const repairRecentMissingCreateRefundsForCancelledMatchrooms = internalMutation({
  args: {
    confirm: v.string(),
    limit: v.optional(v.number()),
    allowFallback: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (args.confirm !== "REFUND_RECENT_CANCELLED_MATCHROOM_CREATE_PAYMENTS") {
      throw new Error(
        'Pass confirm: "REFUND_RECENT_CANCELLED_MATCHROOM_CREATE_PAYMENTS" to repair recent cancelled matchroom refunds.',
      );
    }

    const limit = Math.min(100, Math.max(1, Math.floor(Number(args.limit || 25))));
    const rooms = await ctx.db
      .query("matchrooms")
      .withIndex("by_status", (q: any) => q.eq("status", "cancelled"))
      .order("desc")
      .take(limit);

    const results: Array<{
      matchroomId: string;
      hostUid: string;
      result: MatchroomCreateRefundResult;
    }> = [];

    for (const room of rooms) {
      if (String(room.paymentStatus || "") !== "paid") continue;
      const amount = Number(room.paymentAmount || 0);
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const result = await refundDirectMatchroomCreatePayment(
        ctx,
        room._id,
        String(room.cancelReason || "manual_recent_cancelled_refund_repair"),
        { allowFallback: args.allowFallback === true },
      );

      if (result.refunded || result.alreadyApplied) {
        await ctx.db.patch(room._id, {
          refundStatus: "completed",
          refundCompletedAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      results.push({
        matchroomId: String(room._id),
        hostUid: String(room.hostUid || ""),
        result,
      });
    }

    return {
      ok: true,
      scanned: rooms.length,
      touched: results.length,
      refunded: results.filter((entry) => entry.result.refunded).length,
      alreadyApplied: results.filter((entry) => entry.result.alreadyApplied).length,
      skipped: results.filter((entry) => !entry.result.refunded && !entry.result.alreadyApplied).length,
      results,
    };
  },
});
