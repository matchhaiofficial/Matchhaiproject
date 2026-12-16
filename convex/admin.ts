import { hashPassword, verifyPassword } from "better-auth/crypto";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { components, internal } from "./_generated/api";
import { Id, type Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { authComponent } from "./auth";
import { migrateZoneBranchesInternal } from "./zoneBranchMigration";
import { notifyKycStatusUpdated } from "./kycNotifications";
import { notifyZoneAdminWithdrawalDecision } from "./withdrawalNotifications";
import { performAdminCancel, resolveUserByAnyId } from "./matchrooms";
import {
  accountDeletionLocksReactivation,
  isAccountSuspensionActive,
} from "./accountStatusPolicy";
import { deductWalletFunds, interruptAccountDeletionForIncomingFunds, refundFundsInTransaction } from "./wallet";
import { checkedMinorUnits, walletSum } from "./walletMoney";
import { cumulativeCommissionReversal, recordMatchhaiRevenueEvent } from "./revenueAccounting";
import { safeProviderStatus, safePaymentMethod, safePaymentError, safeProviderDescription, safeProviderContext, safeProviderAnomaly } from "./paymentDiagnosticProjection";
import { getSafeScheduleAt } from "./schedulingSafety";
import { assertCanManuallyVerifyKyc } from "./adminKycPolicy";
import { insertSuperAdminAuditLog, resolveSuperAdminAuditIdentity } from "./superAdminAudit";
import {
  SUPER_ADMIN_ROLE,
  LEGACY_SUPER_ADMIN_ROLE,
  getSuperAdminAllowlist,
  isAuthorizedSuperAdmin,
  isSuperAdminRole,
  resolveSuperAdminAccessSource,
} from "./superAdminAccess";

// Super Admin role/allowlist resolution is centralized in ./superAdminAccess so
// every server gate authorizes identically. The one-time primary bootstrap reads
// its target only from server-side SUPER_ADMIN_EMAIL.
const ACTIVE_USER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function normalizeEmail(email: string) {
  return String(email || "").trim().toLowerCase();
}

async function scheduleZoneLiveNearbyNotifications(ctx: any, zoneId: Id<"zones">) {
  await ctx.scheduler.runAfter(0, internal.zones.notifyZoneLiveNearbyPlayersBatch, {
    zoneId,
    cursor: null,
  });
}

function normalizeUsername(username: string) {
  return String(username || "").trim().toLowerCase();
}

function normalizePhone(phone?: string | null) {
  const trimmed = String(phone || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return undefined;
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("92")) return `+${digits}`;
  if (digits.startsWith("0")) return `+92${digits.slice(1)}`;
  return `+${digits}`;
}

function addMonthsClamped(timestamp: number, months: number) {
  const start = new Date(timestamp);
  const target = new Date(timestamp);
  const day = start.getDate();
  target.setDate(1);
  target.setMonth(target.getMonth() + months);
  const lastDayOfTargetMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDayOfTargetMonth));
  return target.getTime();
}

function redactSupportText(input: string) {
  return String(input || "")
    .replace(/\b(?:otp|pin|password|token|secret)\s*[:=]?\s*[A-Z0-9@#$%^&*._-]{3,}\b/gi, "[redacted-secret]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/(?:\+?92|0)?3[0-9][\s-]?[0-9]{3}[\s-]?[0-9]{4}\b/g, "[redacted-phone]")
    .replace(/\b(?:\d[ -]?){13,19}\b/g, "[redacted-card]")
    .replace(/\b(?:easypaisa|jazzcash|wallet)\s*[:=]?\s*(?:\+?92|0)?3[0-9][\s-]?[0-9]{3}[\s-]?[0-9]{4}\b/gi, "[redacted-wallet]")
    .replace(/\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g, "[redacted-cnic]")
    .replace(/\b(?:EP|TXN|TRX|PAY|ORD|REF)[-_]?(?=[A-Z0-9-]*\d)[A-Z0-9-]{6,}\b/gi, "[redacted-reference]")
    .replace(/\b[A-F0-9]{12,}\b/gi, "[redacted-id]");
}

function supportRecipientRole(value?: string | null): "player" | "zone_admin" {
  return value === "zone_admin" || value === "zone" ? "zone_admin" : "player";
}

function supportRouteForRecipientRole(role: "player" | "zone_admin") {
  return role === "zone_admin" ? "/zone/modules/ai-support" : "/(player)/support";
}

function maskAdminEmail(email?: string | null) {
  const text = normalizeEmail(email || "");
  const [local, domain] = text.split("@");
  if (!local || !domain) return null;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

function truncateAdminProviderText(value?: string | null) {
  return safeProviderDescription(value);
}

async function notifySupportTicketStatusChanged(ctx: any, ticket: any, status: "open" | "in_review" | "resolved") {
  const recipientRole = supportRecipientRole(ticket.userRole);
  const route = supportRouteForRecipientRole(recipientRole);
  await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
    type: "support.ticket_status_changed",
    toUid: ticket.userId,
    recipientRole,
    status: "pending",
    dedupeKey: `support.ticket_status_changed:${String(ticket._id)}:${status}`,
    dedupePolicy: "replace_active",
    pushPolicy: "eligible",
    route,
    entity: { kind: "supportTicket", id: String(ticket._id) },
    entityId: String(ticket._id),
    title: "Support ticket updated",
    body: `Your support ticket ${ticket.reference} has been updated.`,
    data: {
      ticketId: String(ticket._id),
      ticketReference: ticket.reference,
      status,
      userRole: ticket.userRole || null,
      route,
      href: route,
    },
  });
}

function serializeAdminNotification(notification: any) {
  if (!notification) return null;
  const route = normalizeSuperAdminNotificationRoute(notification);
  const body = normalizeSuperAdminNotificationBody(notification);
  return {
    id: String(notification._id),
    _id: String(notification._id),
    type: notification.type,
    status: notification.status,
    title: notification.title || "",
    body,
    route,
    data: notification.data || null,
    isRead: notification.isRead === true,
    isArchived: notification.isArchived === true,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
  };
}

function superAdminRouteValue(value: unknown) {
  const text = String(value ?? "").trim();
  return text || null;
}

function superAdminMatchroomRoute(matchroomId: unknown) {
  const id = superAdminRouteValue(matchroomId);
  return id ? `/super-admin/matchroom/${encodeURIComponent(id)}` : "/super-admin";
}

function normalizeSuperAdminNotificationRoute(notification: any) {
  const rawRoute = superAdminRouteValue(notification.route || notification.data?.href || notification.data?.route);
  const role = String(notification.recipientRole || notification.data?.recipientRole || "super_admin").toLowerCase();
  const type = String(notification.type || notification.data?.canonicalType || "").toLowerCase();
  const matchroomId = notification.matchroomId || notification.data?.matchroomId;

  if (role === "super_admin" || role === "super-admin") {
    if (type === "payments.booking_credit") return superAdminMatchroomRoute(matchroomId);
    if (rawRoute?.startsWith("/matchrooms/")) {
      const routeMatchroomId = matchroomId || rawRoute.match(/^\/matchrooms\/([^/?#]+)/)?.[1];
      return superAdminMatchroomRoute(routeMatchroomId);
    }
  }

  return rawRoute;
}

function adminBookingCreditReasonText(reason: unknown) {
  switch (String(reason || "")) {
    case "left_before_lock":
      return "because the player left before the matchroom locked";
    case "matchroom_expired":
    case "expired":
      return "because the matchroom expired before it became final";
    case "matchroom_cancelled":
    case "cancelled":
      return "because the matchroom was cancelled";
    case "zone_schedule_rejected":
      return "because the proposed venue schedule was rejected";
    case "zone_rejected":
    case "zone_admin_rejected":
      return "because the venue could not confirm the booking";
    case "missing_matchroom":
      return "because the matchroom is no longer available";
    default:
      return "because the matchroom did not become final";
  }
}

function normalizeSuperAdminNotificationBody(notification: any) {
  const body = String(notification.body || "");
  const type = String(notification.type || notification.data?.canonicalType || "").toLowerCase();
  if (type !== "payments.booking_credit") return body;

  const reason = notification.data?.reason;
  if (!reason) return body;

  const reasonText = adminBookingCreditReasonText(reason);
  const rawReasonPattern = new RegExp(`\\(${String(reason).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`, "g");
  return body.replace(rawReasonPattern, reasonText);
}

async function getOwnedAdminNotification(ctx: any, adminUserId: Id<"users">, notificationId: Id<"notifications">) {
  const notification = await ctx.db.get(notificationId);
  if (!notification || String(notification.toUid) !== String(adminUserId)) {
    throw new Error("Notification not found.");
  }
  if (notification.recipientRole && notification.recipientRole !== "super_admin") {
    throw new Error("Notification not found.");
  }
  return notification;
}

async function getAuthenticatedAdmin(ctx: any, sessionToken: string) {
  const session = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: "session",
    where: [{ field: "token", operator: "eq", value: sessionToken }],
  });

  if (!session?.userId || session.expiresAt <= Date.now()) {
    throw new Error("Unauthenticated");
  }

  const [authUser, profile] = await Promise.all([
    ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "_id", operator: "eq", value: session.userId }],
    }),
    ctx.db
      .query("users")
      .withIndex("by_authId", (q: any) => q.eq("authId", session.userId))
      .unique(),
  ]);

  if (!authUser) throw new Error("Unauthenticated");

  const email = normalizeEmail(authUser.email || "");
  const isSuperAdmin = isAuthorizedSuperAdmin(profile, email);

  if (!profile || isAccountSuspensionActive(profile) || !isSuperAdmin) {
    throw new Error("Super admin access required");
  }

  return { authUser, profile };
}

async function getAuditIdentityFromSession(ctx: any, sessionToken: string) {
  const session = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: "session",
    where: [{ field: "token", operator: "eq", value: sessionToken }],
  });
  if (!session?.userId) return { authUser: null, profile: null };
  const [authUser, profile] = await Promise.all([
    ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "_id", operator: "eq", value: session.userId }],
    }),
    ctx.db
      .query("users")
      .withIndex("by_authId", (q: any) => q.eq("authId", session.userId))
      .unique(),
  ]);
  return { authUser, profile };
}

function toCountMap<T extends string>(items: Array<T>) {
  return items.reduce<Record<string, number>>((acc, item) => {
    acc[item] = (acc[item] || 0) + 1;
    return acc;
  }, {});
}

function formatSupportTicketExcerpt(ticket: any) {
  const messages = Array.isArray(ticket.conversationExcerpt) ? ticket.conversationExcerpt : [];
  const lastUserMessage = [...messages].reverse().find((message) => message?.role === "user");
  const fallback = messages[messages.length - 1];
  return String(lastUserMessage?.text || fallback?.text || "").slice(0, 180);
}

function summarizeSupportTicketMetadata(metadata: any) {
  const knownNonSensitiveDetails = metadata?.knownNonSensitiveDetails || {};
  const safeSupportContext = metadata?.safeSupportContext || {};
  return {
    knownNonSensitiveDetails,
    emailStatus: metadata?.emailStatus || safeSupportContext?.emailStatus || "not_configured",
    aiSummary: metadata?.aiSummary || metadata?.summary,
    user: safeSupportContext?.user
      ? {
          role: safeSupportContext.user.role,
          accountType: safeSupportContext.user.accountType,
          displayName: safeSupportContext.user.displayName,
          username: safeSupportContext.user.username,
          onboardingCompleted: safeSupportContext.user.onboardingCompleted,
          onboardingStep: safeSupportContext.user.onboardingStep,
          isVerified: safeSupportContext.user.isVerified,
          city: safeSupportContext.user.city,
        }
      : undefined,
    zones: Array.isArray(safeSupportContext?.zones)
      ? safeSupportContext.zones.slice(0, 3).map((zone: any) => ({
          id: zone.id,
          name: zone.name,
          status: zone.status,
          onboardingStep: zone.onboardingStep,
          city: zone.city,
          branchCount: zone.branchCount,
          primaryBranch: zone.primaryBranch,
        }))
      : [],
    recentPayments: Array.isArray(safeSupportContext?.recentPayments)
      ? safeSupportContext.recentPayments.slice(0, 3).map((payment: any) => ({
          id: payment.id,
          kind: payment.kind,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          maskedReference: payment.maskedReference || payment.orderRefNum,
          providerStatus: payment.providerStatus,
          providerReference: payment.providerReference,
          createdAt: payment.createdAt,
        }))
      : [],
    recentMatchrooms: Array.isArray(safeSupportContext?.recentMatchrooms)
      ? safeSupportContext.recentMatchrooms.slice(0, 3).map((room: any) => ({
          id: room.id,
          title: room.title,
          game: room.game,
          status: room.status,
          paymentStatus: room.paymentStatus,
          paymentAmount: room.paymentAmount,
          scheduledDate: room.scheduledDate,
          scheduledTime: room.scheduledTime,
          createdAt: room.createdAt,
        }))
      : [],
    recentReports: Array.isArray(safeSupportContext?.recentReports)
      ? safeSupportContext.recentReports.slice(0, 3)
      : [],
  };
}

function isZoneWithdrawalRequest(row: any) {
  return row?.type === "withdrawal" && row?.metadata?.source === "zone_admin_withdrawal_request";
}

function withdrawalDecisionEvidence(withdrawal: Doc<"walletTransactions">, user: Doc<"users">) {
  checkedMinorUnits(withdrawal.amount);
  checkedMinorUnits(user.walletBalance ?? 0, true);
  const metadata = withdrawal.metadata || {};
  if (metadata.currency != null && metadata.currency !== "PKR") {
    throw new Error("Withdrawal currency requires financial review.");
  }
  const fundsReserved = metadata.fundsReservedAt != null;
  if (fundsReserved && (!Number.isSafeInteger(metadata.fundsReservedAt) || metadata.fundsReservedAt <= 0)) {
    throw new Error("Withdrawal reservation evidence requires financial review.");
  }
  const reservationStatus = metadata.fundsReservationStatus;
  if (reservationStatus != null && reservationStatus !== (fundsReserved ? "reserved" : "not_reserved")) {
    throw new Error("Withdrawal reservation state conflicts with pending request; financial review required.");
  }
  return { amount: withdrawal.amount, currentBalance: user.walletBalance ?? 0, fundsReserved };
}

async function countUnreadSuperAdminNotifications(ctx: any, adminUserId: Id<"users">, limit = 300) {
  const cappedLimit = Math.min(Math.max(limit, 1), 1000);
  const notifications = await ctx.db
    .query("notifications")
    .withIndex("by_toUid", (q: any) => q.eq("toUid", adminUserId))
    .order("desc")
    .take(cappedLimit);
  return {
    count: notifications.filter((notification: any) =>
      notification.isArchived !== true
      && notification.isRead !== true
      && (!notification.recipientRole || notification.recipientRole === "super_admin")
    ).length,
    capped: notifications.length >= cappedLimit,
  };
}

function sanitizeWithdrawalDecisionReason(reason: string) {
  return String(reason || "")
    .trim()
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]")
    .slice(0, 300);
}

const withdrawalNullableString = v.union(v.string(), v.null());
const withdrawalNullableDecisionTime = v.union(v.number(), v.string(), v.null());
const adminZoneWithdrawalBaseFields = {
  id: v.string(),
  _id: v.id("walletTransactions"),
  userId: v.string(),
  amount: v.number(),
  status: v.union(v.literal("pending"), v.literal("completed"), v.literal("failed")),
  reference: withdrawalNullableString,
  createdAt: v.number(),
  branchId: withdrawalNullableString,
  branchName: withdrawalNullableString,
  venueName: withdrawalNullableString,
  bankName: withdrawalNullableString,
  accountNumberMasked: withdrawalNullableString,
  accountNumberLast4: withdrawalNullableString,
  ownerName: withdrawalNullableString,
  ownerEmail: withdrawalNullableString,
  adminDecision: withdrawalNullableString,
  decidedAt: withdrawalNullableDecisionTime,
  rejectionReason: withdrawalNullableString,
};
const adminZoneWithdrawalValidator = v.object(adminZoneWithdrawalBaseFields);
const adminZoneWithdrawalEnrichedValidator = v.object({
  ...adminZoneWithdrawalBaseFields,
  ownerPhone: withdrawalNullableString,
  ownerCity: withdrawalNullableString,
  ownerKycStatus: withdrawalNullableString,
  ownerAccountStatus: withdrawalNullableString,
  availableBalance: v.union(v.number(), v.null()),
  zoneStatus: withdrawalNullableString,
  zoneCity: withdrawalNullableString,
  zoneName: withdrawalNullableString,
});

function serializeAdminZoneWithdrawal(row: any) {
  const metadata = row.metadata || {};
  return {
    id: String(row._id),
    _id: row._id,
    userId: String(row.userId),
    amount: Number(row.amount || 0),
    status: row.status,
    reference: row.reference || null,
    createdAt: row.createdAt,
    branchId: metadata.branchId || null,
    branchName: metadata.branchName || null,
    venueName: metadata.venueName || null,
    bankName: metadata.bankName || null,
    accountNumberMasked: metadata.accountNumberMasked || null,
    accountNumberLast4: metadata.accountNumberLast4 || null,
    ownerName: metadata.ownerName || null,
    ownerEmail: metadata.ownerEmail || null,
    adminDecision: metadata.adminDecision || null,
    decidedAt: metadata.decidedAt || null,
    rejectionReason: metadata.rejectionReasonSafe || null,
  };
}

// Enriched serializer used by the paginated Super Admin withdrawal query.
// Accepts pre-fetched user/zone maps to avoid N+1 reads.
// Only called from Super Admin queries; never exposed on Zone Admin paths.
function serializeAdminZoneWithdrawalEnriched(
  row: any,
  userMap: Map<string, any>,
  zoneMap: Map<string, any>,
) {
  const metadata = row.metadata || {};
  const user = userMap.get(String(row.userId ?? "")) ?? null;
  const zoneId = metadata.zoneId;
  const zone = zoneId ? (zoneMap.get(String(zoneId)) ?? null) : null;

  return {
    id: String(row._id),
    _id: row._id,
    userId: String(row.userId),
    amount: Number(row.amount || 0),
    status: row.status,
    reference: row.reference || null,
    createdAt: row.createdAt,
    branchId: metadata.branchId || null,
    branchName: metadata.branchName || null,
    // Prefer zone's official name; fall back to metadata value stored at request time
    venueName: zone?.venueBrandName || metadata.venueName || null,
    bankName: metadata.bankName || null,
    accountNumberMasked: metadata.accountNumberMasked || null,
    accountNumberLast4: metadata.accountNumberLast4 || null,
    // Owner identity — metadata stored at request time, verified from user record
    ownerName: metadata.ownerName || user?.fullName || user?.username || null,
    ownerEmail: metadata.ownerEmail || user?.email || null,
    // Safe masked phone; never expose raw phone
    ownerPhone: user?.phoneNumberMasked || null,
    ownerCity: user?.city || null,
    ownerKycStatus: user?.kycVerificationStatus || null,
    ownerAccountStatus: user?.accountStatus || null,
    // Current wallet balance at query time (pre-deduction for pending)
    availableBalance: typeof user?.walletBalance === "number" ? user.walletBalance : null,
    // Zone context
    zoneStatus: zone?.status || null,
    zoneCity: zone?.city || null,
    zoneName: zone?.venueBrandName || zone?.name || metadata.venueName || null,
    // Admin decision fields
    adminDecision: metadata.adminDecision || null,
    decidedAt: metadata.decidedAt || null,
    rejectionReason: metadata.rejectionReasonSafe || null,
  };
}

const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;

function getKarachiPeriodStarts(now = Date.now()) {
  const local = new Date(now + KARACHI_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const date = local.getUTCDate();
  const startOfToday = Date.UTC(year, month, date) - KARACHI_OFFSET_MS;
  const day = local.getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  const startOfWeek = Date.UTC(year, month, date - mondayOffset) - KARACHI_OFFSET_MS;
  const startOfMonth = Date.UTC(year, month, 1) - KARACHI_OFFSET_MS;
  return { startOfToday, startOfWeek, startOfMonth };
}

function addToZoneFinanceBucket(
  buckets: Map<string, any>,
  key: string,
  seed: Partial<{
    zoneId: string | null;
    zoneName: string | null;
    zoneAdminId: string | null;
    zoneAdminName: string | null;
    zoneAdminEmail: string | null;
    availableBalance: number | null;
  }>,
) {
  const existing = buckets.get(key);
  if (existing) {
    Object.assign(existing, Object.fromEntries(Object.entries(seed).filter(([, value]) => value !== undefined && value !== null)));
    return existing;
  }
  const next = {
    id: key,
    zoneId: seed.zoneId || null,
    zoneName: seed.zoneName || "Unknown zone",
    zoneAdminId: seed.zoneAdminId || null,
    zoneAdminName: seed.zoneAdminName || "Unknown admin",
    zoneAdminEmail: seed.zoneAdminEmail || null,
    earnedToday: 0,
    earnedThisWeek: 0,
    earnedThisMonth: 0,
    withdrawnToday: 0,
    withdrawnThisWeek: 0,
    withdrawnThisMonth: 0,
    pendingWithdrawalAmount: 0,
    availableBalance: seed.availableBalance ?? null,
    lastWithdrawalAt: null as number | null,
  };
  buckets.set(key, next);
  return next;
}

function previewFromReportMessage(report: any, message: any, textField: "content" | "text" = "content") {
  if (report?.messagePreview) return String(report.messagePreview).slice(0, 300);
  if (!message) return null;
  const type = String(message.type || "text");
  if (type === "voice") return "Voice message";
  if (type === "image") return "Photo";
  if (type === "file") return message.attachment?.fileName ? `File: ${String(message.attachment.fileName).slice(0, 120)}` : "File";
  return String(message[textField] || "").trim().slice(0, 300) || null;
}

async function enrichAdminReport(ctx: any, report: any, includeDetail = false) {
  const [
    reporter,
    reportedUser,
    zone,
    matchroom,
    reviewedBy,
    resolvedBy,
    chatroom,
    chatMessage,
    teamChallengeMessage,
    supportTicket,
  ] = await Promise.all([
    ctx.db.get(report.reporterUid),
    report.reportedUserId ? ctx.db.get(report.reportedUserId) : Promise.resolve(null),
    report.zoneId ? ctx.db.get(report.zoneId) : Promise.resolve(null),
    report.matchroomId ? ctx.db.get(report.matchroomId) : Promise.resolve(null),
    includeDetail && report.reviewedByUid ? ctx.db.get(report.reviewedByUid) : Promise.resolve(null),
    includeDetail && report.resolvedByUid ? ctx.db.get(report.resolvedByUid) : Promise.resolve(null),
    report.chatroomId ? ctx.db.get(report.chatroomId) : Promise.resolve(null),
    includeDetail && report.chatMessageId ? ctx.db.get(report.chatMessageId) : Promise.resolve(null),
    includeDetail && report.teamChallengeChatMessageId ? ctx.db.get(report.teamChallengeChatMessageId) : Promise.resolve(null),
    report.supportTicketId ? ctx.db.get(report.supportTicketId) : Promise.resolve(null),
  ]);

  let chatContextLabel: string | null = null;
  if (report.type === "friend_chat_message_report") chatContextLabel = "Friend chat message";
  if (report.type === "matchroom_chat_message_report") chatContextLabel = "Matchroom chat message";
  if (report.type === "team_challenge_chat_message_report") chatContextLabel = "Team challenge chat message";
  if (report.source === "support_chatbot_moderation_report") chatContextLabel = "Support chatbot moderation report";

  const targetMissing = Boolean(
    (report.chatMessageId && includeDetail && !chatMessage)
    || (report.teamChallengeChatMessageId && includeDetail && !teamChallengeMessage)
    || (report.matchroomId && !matchroom)
    || (report.zoneId && !zone)
    || (report.reportedUserId && !reportedUser)
    || (report.supportTicketId && !supportTicket)
  );

  return {
    id: report._id,
    ...report,
    chatroomId: report.chatroomId ? String(report.chatroomId) : null,
    chatMessageId: report.chatMessageId ? String(report.chatMessageId) : null,
    teamChallengeChatId: report.teamChallengeChatId ? String(report.teamChallengeChatId) : null,
    teamChallengeChatMessageId: report.teamChallengeChatMessageId ? String(report.teamChallengeChatMessageId) : null,
    supportConversationId: report.supportConversationId ? String(report.supportConversationId) : null,
    supportTicketId: report.supportTicketId ? String(report.supportTicketId) : null,
    source: report.source || null,
    targetType: report.targetType || null,
    targetReference: report.targetReference || null,
    chatContextLabel,
    messagePreview: previewFromReportMessage(
      report,
      chatMessage || teamChallengeMessage,
      teamChallengeMessage ? "text" : "content",
    ),
    targetMissing,
    reporterName: reporter?.fullName || reporter?.username || "Unknown user",
    reportedUserName: reportedUser?.fullName || reportedUser?.username || null,
    reportedUserStatus: reportedUser?.accountStatus || (reportedUser ? "active" : null),
    zoneName: zone?.venueBrandName || zone?.name || null,
    zoneStatus: zone?.status || null,
    matchroomTitle: matchroom?.title || null,
    matchroomStatus: matchroom?.status || null,
    reviewedByName: reviewedBy?.fullName || reviewedBy?.username || null,
    resolvedByName: resolvedBy?.fullName || resolvedBy?.username || null,
  };
}

function buildWithdrawalDecisionMetadata(row: any, input: {
  adminUserId: Id<"users">;
  decision: "approved" | "rejected";
  now: number;
  rejectionReasonSafe?: string;
}) {
  return {
    ...(row.metadata || {}),
    adminDecision: input.decision,
    decidedAt: input.now,
    decidedBy: String(input.adminUserId),
    ...(input.rejectionReasonSafe ? { rejectionReasonSafe: input.rejectionReasonSafe } : {}),
  };
}

async function serializeSupportTicket(ctx: any, ticket: any, includeDetail = false) {
  const user = await ctx.db.get(ticket.userId);
  const assignedAdmin = ticket.assignedAdminId ? await ctx.db.get(ticket.assignedAdminId) : null;
  let deletionJob = includeDetail && ticket.category === "account_deletion"
    ? await ctx.db.query("accountDeletionJobs")
        .withIndex("by_ticketId", (q: any) => q.eq("ticketId", ticket._id))
        .order("desc")
        .first()
    : null;
  if (!deletionJob && includeDetail && ticket.category === "account_deletion" && user?.accountDeletionJobId) {
    const linkedJob = await ctx.db.get(user.accountDeletionJobId);
    if (linkedJob && (linkedJob.ticketIds || []).some((id: Id<"supportTickets">) => String(id) === String(ticket._id))) {
      deletionJob = linkedJob;
    }
  }
  const base = {
    id: ticket._id,
    _id: ticket._id,
    reference: ticket.reference,
    caseType: ticket.caseType,
    bookingCaseStatus: ticket.bookingCaseStatus,
    bookingCasePreservationHold: ticket.bookingCasePreservationHold || null,
    bookingCaseCategory: ticket.bookingCaseCategory,
    bookingCaseWindowEndsAt: ticket.bookingCaseWindowEndsAt,
    bookingCaseDecisionBy: ticket.bookingCaseDecisionBy ? String(ticket.bookingCaseDecisionBy) : undefined,
    bookingCaseDecisionAt: ticket.bookingCaseDecisionAt,
    bookingCaseDecisionReason: ticket.bookingCaseDecisionReason,
    bookingCaseRefundAmount: ticket.bookingCaseRefundAmount,
    bookingCaseRefundStatus: ticket.bookingCaseRefundStatus,
    bookingCaseContribution: ticket.caseType === "booking_support" && ticket.bookingCaseContribution ? {
      ...ticket.bookingCaseContribution,
      intentId: ticket.bookingCaseContribution.intentId ? String(ticket.bookingCaseContribution.intentId) : undefined,
    } : undefined,
    userRole: ticket.userRole,
    category: ticket.category,
    subcategory: ticket.subcategory,
    intent: ticket.intent,
    priority: ticket.priority,
    issueSummary: ticket.issueSummary,
    suggestedAdminAction: ticket.suggestedAdminAction,
    relatedMatchroomId: ticket.relatedMatchroomId ? String(ticket.relatedMatchroomId) : undefined,
    relatedPaymentId: ticket.relatedPaymentId ? String(ticket.relatedPaymentId) : undefined,
    relatedBookingId: ticket.relatedBookingId ? String(ticket.relatedBookingId) : undefined,
    relatedTeamId: ticket.relatedTeamId ? String(ticket.relatedTeamId) : undefined,
    relatedZoneId: ticket.relatedZoneId ? String(ticket.relatedZoneId) : undefined,
    conversationId: ticket.conversationId ? String(ticket.conversationId) : undefined,
    assignedAdminId: ticket.assignedAdminId ? String(ticket.assignedAdminId) : undefined,
    assignedAdminName: assignedAdmin?.fullName || assignedAdmin?.username || undefined,
    lastAdminResponseAt: ticket.lastAdminResponseAt,
    lastUserResponseAt: ticket.lastUserResponseAt,
    resolutionSummary: ticket.resolutionSummary,
    internalTags: ticket.internalTags || [],
    status: ticket.status,
    source: ticket.source,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    userDisplayName: user?.fullName || user?.username || "Unknown user",
    userEmail: user?.email,
    excerptPreview: formatSupportTicketExcerpt(ticket),
    accountDeletionJob: deletionJob ? {
      id: String(deletionJob._id),
      status: deletionJob.status,
      stage: deletionJob.stage,
      error: deletionJob.error || null,
      attempts: deletionJob.attempts,
      updatedAt: deletionJob.updatedAt,
      completedAt: deletionJob.completedAt || null,
    } : null,
  };

  if (!includeDetail) return base;

  const [notes, supportMessages] = await Promise.all([
    ctx.db
      .query("supportTicketNotes")
      .withIndex("by_ticketId_createdAt", (q: any) => q.eq("ticketId", ticket._id))
      .order("asc")
      .take(50),
    ticket.conversationId
      ? ctx.db
          .query("supportMessages")
          .withIndex("by_conversationId_createdAt", (q: any) => q.eq("conversationId", ticket.conversationId))
          .order("asc")
          .take(80)
      : Promise.resolve([]),
  ]);
  const bookingEvents = ticket.caseType === "booking_support"
    ? await ctx.db.query("bookingSupportEvents").withIndex("by_ticketId_createdAt", (q: any) => q.eq("ticketId", ticket._id)).order("asc").take(100)
    : [];
  const bookingEvidence = ticket.caseType === "booking_support"
    ? await ctx.db.query("bookingSupportEvidence").withIndex("by_ticketId_createdAt", (q: any) => q.eq("ticketId", ticket._id)).order("asc").take(3)
    : [];

  return {
    ...base,
    conversationExcerpt: ticket.conversationExcerpt || [],
    internalNotes: notes.map((note: any) => ({
      id: String(note._id),
      author: note.author,
      adminId: note.adminId ? String(note.adminId) : undefined,
      text: note.textRedacted,
      createdAt: note.createdAt,
    })),
    conversationMessages: supportMessages.map((message: any) => ({
      id: String(message._id),
      role: message.role,
      text: message.textRedacted,
      createdAt: message.createdAt,
      metadata: message.metadata,
    })),
    bookingEvents: bookingEvents.map((event: any) => ({
      id: String(event._id), actorId: event.actorId ? String(event.actorId) : undefined,
      visibility: event.visibility, eventType: event.eventType, message: event.message, createdAt: event.createdAt,
    })),
    bookingEvidence: (await Promise.all(bookingEvidence.map(async (file: any) => ({
      url: file.storageId ? await ctx.storage.getUrl(file.storageId) : null, deletedAt: file.deletedAt || null, mimeType: file.mimeType,
      size: file.size, width: file.width, height: file.height, createdAt: file.createdAt,
    })))),
    metadataSummary: summarizeSupportTicketMetadata(ticket.metadata),
  };
}

function zoneStatusNotificationCopy(status: string, rejectionReason?: string | null) {
  switch (status) {
    case "active":
      return {
        title: "Zone approved",
        body: "Your zone is now active and available in MatchHai.",
      };
    case "approved_pending_migration":
      return {
        title: "Zone approved",
        body: "Your zone was approved and is being prepared for activation.",
      };
    case "rejected":
      return {
        title: "Zone rejected",
        body: rejectionReason?.trim()
          ? `Your zone submission was rejected: ${rejectionReason.trim()}`
          : "Your zone submission was rejected.",
      };
    case "suspended":
      return {
        title: "Zone suspended",
        body: "Your zone has been suspended. Review the admin notes for next steps.",
      };
    case "pending-review":
    default:
      return {
        title: "Zone pending review",
        body: "Your zone is pending super-admin review.",
      };
  }
}

export const getDashboardSummary = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const badgeCountLimit = 100;
    const unreadNotificationLimit = 300;

    const [
      allUsers,
      activeZones,
      pendingZones,
      pendingMigrationZones,
      rejectedZones,
      suspendedZones,
      pendingReports,
      reviewedReports,
      resolvedReports,
      openMatches,
      inProgressMatches,
      completedMatches,
      legacyPaidBookingPayments,
      capturedBookingPayments,
      legacyBookingWalletPayments,
      teams,
      notStartedKyc,
      pendingKyc,
      inProgressKyc,
      inReviewKyc,
      openSupportTickets,
      inReviewSupportTickets,
      pendingWithdrawalCandidates,
      unreadNotifications,
    ] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "active")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "pending-review")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "approved_pending_migration")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "rejected")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "suspended")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "pending")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "reviewed")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "resolved")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "open")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "in-progress")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "completed")).collect(),
      ctx.db.query("paymentTransactions").withIndex("by_provider_and_status_and_createdAt", (q) => q.eq("provider", "easypaisa").eq("status", "paid")).collect(),
      ctx.db.query("walletTransactions").withIndex("by_type", (q) => q.eq("type", "hold_capture")).collect(),
      ctx.db.query("walletTransactions").withIndex("by_type", (q) => q.eq("type", "booking_payment")).collect(),
      ctx.db.query("teams").collect(),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "not_started")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "pending")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "in_progress")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "in_review")).take(badgeCountLimit),
      ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", "open")).take(badgeCountLimit),
      ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", "in_review")).take(badgeCountLimit),
      ctx.db.query("walletTransactions").withIndex("by_type_and_status", (q) => q.eq("type", "withdrawal").eq("status", "pending")).take(badgeCountLimit),
      countUnreadSuperAdminNotifications(ctx, admin.profile._id, unreadNotificationLimit),
    ]);

    const pendingKycRows = [
      ...notStartedKyc,
      ...pendingKyc,
      ...inProgressKyc,
      ...inReviewKyc,
    ];
    const pendingZoneWithdrawalRows = pendingWithdrawalCandidates.filter(isZoneWithdrawalRequest);

    const legacyBookingWalletReferences = new Set(
      legacyBookingWalletPayments
        .map((row) => String(row.reference || ""))
        .filter(Boolean),
    );
    const legacyPaymentRevenue = legacyPaidBookingPayments
      .filter((row) => row.kind === "booking_intent")
      .filter((row) => row.providerPayload?.bookingFundsMode !== "wallet_hold")
      .filter((row) => !legacyBookingWalletReferences.has(`easypaisa:${row.orderRefNum}`))
      .reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const capturedBookingRevenue = capturedBookingPayments.reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0,
    );
    const legacyBookingWalletRevenue = legacyBookingWalletPayments.reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0,
    );

    const dayMs = 24 * 60 * 60 * 1000;
    const todayStartAt = Math.floor(Date.now() / dayMs) * dayMs;
    const revenueWindowStartAt = todayStartAt - 29 * dayMs;
    const revenueDays = await ctx.db.query("matchhaiRevenueDailyTotals")
      .withIndex("by_dayStartAt", (q) => q.gte("dayStartAt", revenueWindowStartAt))
      .order("asc")
      .take(31);
    const commissionRecognizedMinor = revenueDays.reduce((sum, day) => sum + day.commissionRecognizedMinor, 0);
    const commissionReversedMinor = revenueDays.reduce((sum, day) => sum + day.commissionReversedMinor, 0);
    const cancellationFeeMinor = revenueDays.reduce((sum, day) => sum + day.cancellationFeeMinor, 0);

    const userRoles = toCountMap(allUsers.map((user) => user.role || "none"));
    const accountTypes = toCountMap(allUsers.map((user) => user.accountType || "unknown"));
    const activeCutoff = Date.now() - ACTIVE_USER_WINDOW_MS;
    const activeUsers30d = allUsers.filter((user) => Number(user.lastActiveAt || 0) >= activeCutoff).length;

    return {
      counts: {
        users: allUsers.length,
        zones: activeZones.length + pendingZones.length + pendingMigrationZones.length + rejectedZones.length + suspendedZones.length,
        reports: pendingReports.length + reviewedReports.length + resolvedReports.length,
        matchrooms: openMatches.length + inProgressMatches.length + completedMatches.length,
        teams: teams.length,
      },
      users: {
        active30d: activeUsers30d || allUsers.length,
        activeSource: activeUsers30d ? "lastActiveAt" : "totalUsersFallback",
        players: accountTypes["player"] || 0,
        zoneAdmins: accountTypes["zone"] || 0,
        // Count both canonical "super_admin" and legacy "super-admin" (CR-05).
        superAdmins: allUsers.filter((user) => isSuperAdminRole(user.role)).length,
      },
      zones: {
        pending: pendingZones.length,
        pendingMigration: pendingMigrationZones.length,
        active: activeZones.length,
        rejected: rejectedZones.length,
        suspended: suspendedZones.length,
      },
      reports: {
        pending: pendingReports.length,
        reviewed: reviewedReports.length,
        resolved: resolvedReports.length,
      },
      matchrooms: {
        open: openMatches.length,
        inProgress: inProgressMatches.length,
        completed: completedMatches.length,
      },
      revenue: {
        total: capturedBookingRevenue + legacyBookingWalletRevenue + legacyPaymentRevenue,
        currency: "PKR",
      },
      platformRevenue: {
        last30Days: (commissionRecognizedMinor + commissionReversedMinor + cancellationFeeMinor) / 100,
        commissionRecognized: commissionRecognizedMinor / 100,
        commissionReversed: Math.abs(commissionReversedMinor) / 100,
        cancellationFees: cancellationFeeMinor / 100,
        currency: "PKR",
        windowStartAt: revenueWindowStartAt,
        recordedEventCount: revenueDays.reduce((sum, day) => sum + day.eventCount, 0),
      },
      badges: {
        pendingZones: pendingZones.length + pendingMigrationZones.length,
        pendingZonesCapped: false,
        pendingKyc: pendingKycRows.length,
        pendingKycCapped: [notStartedKyc, pendingKyc, inProgressKyc, inReviewKyc].some((rows) => rows.length >= badgeCountLimit),
        supportNeedsAttention: openSupportTickets.length + inReviewSupportTickets.length,
        supportNeedsAttentionCapped: [openSupportTickets, inReviewSupportTickets].some((rows) => rows.length >= badgeCountLimit),
        pendingReports: pendingReports.length,
        pendingWithdrawals: pendingZoneWithdrawalRows.length,
        pendingWithdrawalsCapped: pendingWithdrawalCandidates.length >= badgeCountLimit,
        unreadNotifications: unreadNotifications.count,
        unreadNotificationsCapped: unreadNotifications.capped,
      },
    };
  },
})

export const getDashboardSummaryAudited = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const badgeCountLimit = 100;
    const unreadNotificationLimit = 300;

    const [
      allUsers,
      activeZones,
      pendingZones,
      pendingMigrationZones,
      rejectedZones,
      suspendedZones,
      pendingReports,
      reviewedReports,
      resolvedReports,
      openMatches,
      inProgressMatches,
      completedMatches,
      legacyPaidBookingPayments,
      capturedBookingPayments,
      legacyBookingWalletPayments,
      teams,
      notStartedKyc,
      pendingKyc,
      inProgressKyc,
      inReviewKyc,
      openSupportTickets,
      inReviewSupportTickets,
      pendingWithdrawalCandidates,
      unreadNotifications,
    ] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "active")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "pending-review")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "approved_pending_migration")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "rejected")).collect(),
      ctx.db.query("zones").withIndex("by_status", (q) => q.eq("status", "suspended")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "pending")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "reviewed")).collect(),
      ctx.db.query("reports").withIndex("by_status", (q) => q.eq("status", "resolved")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "open")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "in-progress")).collect(),
      ctx.db.query("matchrooms").withIndex("by_status", (q) => q.eq("status", "completed")).collect(),
      ctx.db.query("paymentTransactions").withIndex("by_provider_and_status_and_createdAt", (q) => q.eq("provider", "easypaisa").eq("status", "paid")).collect(),
      ctx.db.query("walletTransactions").withIndex("by_type", (q) => q.eq("type", "hold_capture")).collect(),
      ctx.db.query("walletTransactions").withIndex("by_type", (q) => q.eq("type", "booking_payment")).collect(),
      ctx.db.query("teams").collect(),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "not_started")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "pending")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "in_progress")).take(badgeCountLimit),
      ctx.db.query("identityVerifications").withIndex("by_status_and_submittedAt", (q) => q.eq("status", "in_review")).take(badgeCountLimit),
      ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", "open")).take(badgeCountLimit),
      ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", "in_review")).take(badgeCountLimit),
      ctx.db.query("walletTransactions").withIndex("by_type_and_status", (q) => q.eq("type", "withdrawal").eq("status", "pending")).take(badgeCountLimit),
      countUnreadSuperAdminNotifications(ctx, admin.profile._id, unreadNotificationLimit),
    ]);

    const pendingKycRows = [
      ...notStartedKyc,
      ...pendingKyc,
      ...inProgressKyc,
      ...inReviewKyc,
    ];
    const pendingZoneWithdrawalRows = pendingWithdrawalCandidates.filter(isZoneWithdrawalRequest);

    const legacyBookingWalletReferences = new Set(
      legacyBookingWalletPayments
        .map((row) => String(row.reference || ""))
        .filter(Boolean),
    );
    const legacyPaymentRevenue = legacyPaidBookingPayments
      .filter((row) => row.kind === "booking_intent")
      .filter((row) => row.providerPayload?.bookingFundsMode !== "wallet_hold")
      .filter((row) => !legacyBookingWalletReferences.has(`easypaisa:${row.orderRefNum}`))
      .reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const capturedBookingRevenue = capturedBookingPayments.reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0,
    );
    const legacyBookingWalletRevenue = legacyBookingWalletPayments.reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0,
    );

    const dayMs = 24 * 60 * 60 * 1000;
    const todayStartAt = Math.floor(Date.now() / dayMs) * dayMs;
    const revenueWindowStartAt = todayStartAt - 29 * dayMs;
    const revenueDays = await ctx.db.query("matchhaiRevenueDailyTotals")
      .withIndex("by_dayStartAt", (q) => q.gte("dayStartAt", revenueWindowStartAt))
      .order("asc")
      .take(31);
    const commissionRecognizedMinor = revenueDays.reduce((sum, day) => sum + day.commissionRecognizedMinor, 0);
    const commissionReversedMinor = revenueDays.reduce((sum, day) => sum + day.commissionReversedMinor, 0);
    const cancellationFeeMinor = revenueDays.reduce((sum, day) => sum + day.cancellationFeeMinor, 0);

    const userRoles = toCountMap(allUsers.map((user) => user.role || "none"));
    const accountTypes = toCountMap(allUsers.map((user) => user.accountType || "unknown"));
    const activeCutoff = Date.now() - ACTIVE_USER_WINDOW_MS;
    const activeUsers30d = allUsers.filter((user) => Number(user.lastActiveAt || 0) >= activeCutoff).length;

    const result = {
      counts: {
        users: allUsers.length,
        zones: activeZones.length + pendingZones.length + pendingMigrationZones.length + rejectedZones.length + suspendedZones.length,
        reports: pendingReports.length + reviewedReports.length + resolvedReports.length,
        matchrooms: openMatches.length + inProgressMatches.length + completedMatches.length,
        teams: teams.length,
      },
      users: {
        active30d: activeUsers30d || allUsers.length,
        activeSource: activeUsers30d ? "lastActiveAt" : "totalUsersFallback",
        players: accountTypes["player"] || 0,
        zoneAdmins: accountTypes["zone"] || 0,
        // Count both canonical "super_admin" and legacy "super-admin" (CR-05).
        superAdmins: allUsers.filter((user) => isSuperAdminRole(user.role)).length,
      },
      zones: {
        pending: pendingZones.length,
        pendingMigration: pendingMigrationZones.length,
        active: activeZones.length,
        rejected: rejectedZones.length,
        suspended: suspendedZones.length,
      },
      reports: {
        pending: pendingReports.length,
        reviewed: reviewedReports.length,
        resolved: resolvedReports.length,
      },
      matchrooms: {
        open: openMatches.length,
        inProgress: inProgressMatches.length,
        completed: completedMatches.length,
      },
      revenue: {
        total: capturedBookingRevenue + legacyBookingWalletRevenue + legacyPaymentRevenue,
        currency: "PKR",
      },
      platformRevenue: {
        last30Days: (commissionRecognizedMinor + commissionReversedMinor + cancellationFeeMinor) / 100,
        commissionRecognized: commissionRecognizedMinor / 100,
        commissionReversed: Math.abs(commissionReversedMinor) / 100,
        cancellationFees: cancellationFeeMinor / 100,
        currency: "PKR",
        windowStartAt: revenueWindowStartAt,
        recordedEventCount: revenueDays.reduce((sum, day) => sum + day.eventCount, 0),
      },
      badges: {
        pendingZones: pendingZones.length + pendingMigrationZones.length,
        pendingZonesCapped: false,
        pendingKyc: pendingKycRows.length,
        pendingKycCapped: [notStartedKyc, pendingKyc, inProgressKyc, inReviewKyc].some((rows) => rows.length >= badgeCountLimit),
        supportNeedsAttention: openSupportTickets.length + inReviewSupportTickets.length,
        supportNeedsAttentionCapped: [openSupportTickets, inReviewSupportTickets].some((rows) => rows.length >= badgeCountLimit),
        pendingReports: pendingReports.length,
        pendingWithdrawals: pendingZoneWithdrawalRows.length,
        pendingWithdrawalsCapped: pendingWithdrawalCandidates.length >= badgeCountLimit,
        unreadNotifications: unreadNotifications.count,
        unreadNotificationsCapped: unreadNotifications.capped,
      },
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_dashboard_summary",
      module: "dashboard",
      status: "success",
      metadataSafe: { section: "overview", includesFinancialAggregates: true },
    });
    return result;
  },
});

export const getSuperAdminAllowlistConfig = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    return getSuperAdminAllowlist().map((entry) => ({
      displayName: entry.displayName,
      email: entry.email,
      role: entry.role,
      permissions: entry.permissions || [],
      isActive: entry.isActive,
    }));
  },
})

export const getSuperAdminAllowlistConfigAudited = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const result = getSuperAdminAllowlist().map((entry) => ({
      displayName: entry.displayName,
      email: entry.email,
      role: entry.role,
      permissions: entry.permissions || [],
      isActive: entry.isActive,
    }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_super_admin_access_configuration",
      module: "super_admin",
      status: "success",
      metadataSafe: { scope: "allowlist_config", count: result.length },
    });
    return result;
  },
});

export const recordSuperAdminAudit = mutation({
  args: {
    sessionToken: v.string(),
    action: v.string(),
    module: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    status: v.union(v.literal("success"), v.literal("failed"), v.literal("denied")),
    reason: v.optional(v.string()),
    metadataSafe: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    if (args.status === "denied") {
      const auditIdentity = await getAuditIdentityFromSession(ctx, args.sessionToken);
      await insertSuperAdminAuditLog(ctx, auditIdentity, {
        action: args.action,
        module: args.module,
        targetType: args.targetType,
        targetId: args.targetId,
        status: "denied",
        reason: args.reason || "not_authorized",
        metadataSafe: args.metadataSafe,
      });
      return { ok: true };
    }

    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    await insertSuperAdminAuditLog(ctx, admin, {
      action: args.action,
      module: args.module,
      targetType: args.targetType,
      targetId: args.targetId,
      status: args.status,
      reason: args.reason,
      metadataSafe: args.metadataSafe,
    });
    return { ok: true };
  },
});

export const listSuperAdminAuditLogs = query({
  args: {
    sessionToken: v.string(),
    superAdminEmail: v.optional(v.string()),
    action: v.optional(v.string()),
    module: v.optional(v.string()),
    status: v.optional(v.union(v.literal("success"), v.literal("failed"), v.literal("denied"))),
    targetId: v.optional(v.string()),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    let rows = await ctx.db.query("superAdminAuditLogs").withIndex("by_createdAt").order("desc").take(limit * 3);
    rows = rows.filter((row) => {
      if (args.superAdminEmail && row.superAdminEmail !== normalizeEmail(args.superAdminEmail)) return false;
      if (args.action && row.action !== args.action) return false;
      if (args.module && row.module !== args.module) return false;
      if (args.status && row.status !== args.status) return false;
      if (args.targetId && !String(row.targetId || "").toLowerCase().includes(args.targetId.toLowerCase())) return false;
      if (args.from && row.createdAt < args.from) return false;
      if (args.to && row.createdAt > args.to) return false;
      return true;
    });
    return rows.slice(0, limit).map((row) => ({
      id: row._id,
      superAdminUserId: row.superAdminUserId || null,
      superAdminAuthId: row.superAdminAuthId || null,
      superAdminName: row.superAdminName,
      superAdminEmail: row.superAdminEmail,
      action: row.action,
      module: row.module,
      targetType: row.targetType || null,
      targetId: row.targetId || null,
      status: row.status,
      reason: row.reason || null,
      metadataSafe: row.metadataSafe || null,
      createdAt: row.createdAt,
    }));
  },
})

export const listSuperAdminAuditLogsAudited = mutation({
  args: {
    sessionToken: v.string(),
    superAdminEmail: v.optional(v.string()),
    action: v.optional(v.string()),
    module: v.optional(v.string()),
    status: v.optional(v.union(v.literal("success"), v.literal("failed"), v.literal("denied"))),
    targetId: v.optional(v.string()),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    let rows = await ctx.db.query("superAdminAuditLogs").withIndex("by_createdAt").order("desc").take(limit * 3);
    rows = rows.filter((row) => {
      if (args.superAdminEmail && row.superAdminEmail !== normalizeEmail(args.superAdminEmail)) return false;
      if (args.action && row.action !== args.action) return false;
      if (args.module && row.module !== args.module) return false;
      if (args.status && row.status !== args.status) return false;
      if (args.targetId && !String(row.targetId || "").toLowerCase().includes(args.targetId.toLowerCase())) return false;
      if (args.from && row.createdAt < args.from) return false;
      if (args.to && row.createdAt > args.to) return false;
      return true;
    });
    const result = rows.slice(0, limit).map((row) => ({
      id: row._id,
      superAdminUserId: row.superAdminUserId || null,
      superAdminAuthId: row.superAdminAuthId || null,
      superAdminName: row.superAdminName,
      superAdminEmail: row.superAdminEmail,
      action: row.action,
      module: row.module,
      targetType: row.targetType || null,
      targetId: row.targetId || null,
      status: row.status,
      reason: row.reason || null,
      metadataSafe: row.metadataSafe || null,
      createdAt: row.createdAt,
    }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_super_admin_audit_logs",
      module: "super_admin",
      status: "success",
      metadataSafe: {
        filtered: Boolean(args.superAdminEmail || args.action || args.module || args.status || args.targetId || args.from !== undefined || args.to !== undefined),
        count: result.length,
      },
    });
    return result;
  },
});

const identityVerificationStatuses = new Set([
  "not_started", "pending", "in_progress", "in_review", "verified", "rejected", "expired", "all",
]);
const identityVerificationRoles = new Set([
  "player", "zone_owner", "venue_admin", "high_risk_dispute", "tournament_organizer", "all",
]);
function safeIdentityVerificationAuditFilter(value: string | undefined, allowed: Set<string>): string {
  if (!value) return "all";
  return allowed.has(value) ? value : "other";
}

const identityVerificationValidator = v.object({
  id: v.id("identityVerifications"),
  userId: v.id("users"),
  userName: v.string(),
  userEmail: v.union(v.string(), v.null()),
  role: v.union(v.literal("player"), v.literal("zone_owner"), v.literal("venue_admin"),
    v.literal("high_risk_dispute"), v.literal("tournament_organizer")),
  provider: v.literal("didit"),
  workflowId: v.string(),
  status: v.union(v.literal("not_started"), v.literal("pending"), v.literal("in_progress"),
    v.literal("in_review"), v.literal("verified"), v.literal("rejected"), v.literal("expired")),
  submittedAt: v.number(),
  verifiedAt: v.union(v.number(), v.null()),
  rejectedAt: v.union(v.number(), v.null()),
  rejectionReason: v.union(v.string(), v.null()),
  emailVerificationStatus: v.union(v.string(), v.null()),
  idVerificationStatus: v.union(v.string(), v.null()),
  livenessStatus: v.union(v.string(), v.null()),
  faceMatchStatus: v.union(v.string(), v.null()),
  amlStatus: v.union(v.string(), v.null()),
  ipAnalysisStatus: v.union(v.string(), v.null()),
});

export const listIdentityVerifications = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.string()),
    role: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    const pendingLikeStatuses = new Set(["not_started", "pending", "in_progress", "in_review"]);
    const rows = args.status === "pending"
      ? (await ctx.db
          .query("identityVerifications")
          .order("desc")
          .take(Math.min(limit * 4, 500)))
          .filter((row) => pendingLikeStatuses.has(row.status))
          .slice(0, limit)
      : args.status
        ? await ctx.db
          .query("identityVerifications")
          .withIndex("by_status_and_submittedAt", (q) => q.eq("status", args.status as any))
          .order("desc")
          .take(limit)
        : await ctx.db.query("identityVerifications").order("desc").take(limit);
    const filtered = args.role ? rows.filter((row) => row.role === args.role) : rows;
    return await Promise.all(
      filtered.map(async (row) => {
        const user = await ctx.db.get(row.userId);
        return {
          id: row._id,
          userId: row.userId,
          userName: user?.fullName || user?.username || "Unknown user",
          userEmail: user?.email || null,
          role: row.role,
          provider: row.provider,
          workflowId: row.workflowId,
          status: row.status,
          submittedAt: row.submittedAt,
          verifiedAt: row.verifiedAt || null,
          rejectedAt: row.rejectedAt || null,
          rejectionReason: row.rejectionReason || null,
          emailVerificationStatus: row.emailVerificationStatus || null,
          idVerificationStatus: row.idVerificationStatus || null,
          livenessStatus: row.livenessStatus || null,
          faceMatchStatus: row.faceMatchStatus || null,
          amlStatus: row.amlStatus || null,
          ipAnalysisStatus: row.ipAnalysisStatus || null,
        };
      }),
    );
  },
})

export const listIdentityVerificationsAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.string()),
    role: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  returns: v.array(identityVerificationValidator),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    const pendingLikeStatuses = new Set(["not_started", "pending", "in_progress", "in_review"]);
    const rows = args.status === "pending"
      ? (await ctx.db
          .query("identityVerifications")
          .order("desc")
          .take(Math.min(limit * 4, 500)))
          .filter((row) => pendingLikeStatuses.has(row.status))
          .slice(0, limit)
      : args.status
        ? await ctx.db
          .query("identityVerifications")
          .withIndex("by_status_and_submittedAt", (q) => q.eq("status", args.status as any))
          .order("desc")
          .take(limit)
        : await ctx.db.query("identityVerifications").order("desc").take(limit);
    const filtered = args.role ? rows.filter((row) => row.role === args.role) : rows;
    const result = await Promise.all(
      filtered.map(async (row) => {
        const user = await ctx.db.get(row.userId);
        return {
          id: row._id,
          userId: row.userId,
          userName: user?.fullName || user?.username || "Unknown user",
          userEmail: user?.email || null,
          role: row.role,
          provider: row.provider,
          workflowId: row.workflowId,
          status: row.status,
          submittedAt: row.submittedAt,
          verifiedAt: row.verifiedAt || null,
          rejectedAt: row.rejectedAt || null,
          rejectionReason: row.rejectionReason || null,
          emailVerificationStatus: row.emailVerificationStatus || null,
          idVerificationStatus: row.idVerificationStatus || null,
          livenessStatus: row.livenessStatus || null,
          faceMatchStatus: row.faceMatchStatus || null,
          amlStatus: row.amlStatus || null,
          ipAnalysisStatus: row.ipAnalysisStatus || null,
        };
      }),
    );
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_identity_verifications",
      module: "identity",
      status: "success",
      metadataSafe: {
        status: safeIdentityVerificationAuditFilter(args.status, identityVerificationStatuses),
        role: safeIdentityVerificationAuditFilter(args.role, identityVerificationRoles),
        count: result.length,
      },
    });
    return result;
  },
});

export const manuallyVerifyIdentityVerification = mutation({
  args: {
    sessionToken: v.string(),
    verificationId: v.id("identityVerifications"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const reason = String(args.reason || "").trim();
    if (reason.length < 8) {
      throw new Error("Manual verification reason is required.");
    }

    const verification = await ctx.db.get(args.verificationId);
    if (!verification) throw new Error("Identity verification not found.");
    const user = await ctx.db.get(verification.userId);
    if (!user) throw new Error("User profile not found.");
    assertCanManuallyVerifyKyc(String(admin.profile._id), String(verification.userId));

    const now = Date.now();
    const safeReason = reason.slice(0, 240);

    await ctx.db.patch(args.verificationId, {
      status: "verified",
      decision: "manual_super_admin_approved",
      rejectionReason: undefined,
      verifiedAt: now,
      reviewedAt: now,
      updatedAt: now,
    });

    const userPatch: Record<string, unknown> = {
      kycVerificationStatus: "verified",
      kycVerifiedAt: now,
      kycProvider: "didit",
      identityVerificationId: String(args.verificationId),
      updatedAt: now,
    };

    let pendingEmailAuthSyncStatus: "not_attempted" | "synced" | "missing_auth_id" | "failed" = "not_attempted";
    if (user.pendingEmail) {
      const pendingEmailToSync = normalizeEmail(user.pendingEmail);
      if (user.authId) {
        try {
          await ctx.runMutation(components.betterAuth.adapter.updateOne, {
            input: {
              model: "user",
              where: [{ field: "_id", operator: "eq", value: user.authId }],
              update: {
                email: pendingEmailToSync,
                emailVerified: true,
                updatedAt: now,
              },
            },
          });
          userPatch.email = pendingEmailToSync;
          userPatch.pendingEmail = null;
          pendingEmailAuthSyncStatus = "synced";
        } catch {
          pendingEmailAuthSyncStatus = "failed";
        }
      } else {
        pendingEmailAuthSyncStatus = "missing_auth_id";
      }
    }

    await ctx.db.patch(verification.userId, userPatch);

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "manual_kyc_verify",
      module: "identity",
      targetType: "identityVerification",
      targetId: String(args.verificationId),
      status: "success",
      reason: safeReason,
      metadataSafe: {
        userId: String(verification.userId),
        previousStatus: verification.status,
        role: verification.role,
        provider: verification.provider,
        pendingEmailAuthSyncStatus,
      },
    });

    if (verification.status !== "verified") {
      await notifyKycStatusUpdated(ctx, {
        verificationId: args.verificationId,
        userId: verification.userId,
        role: verification.role,
        status: "verified",
        now,
      });
    }

    return { ok: true };
  },
});

function isRoomFull(room: any) {
  const slots = [...(room.slotsA || []), ...(room.slotsB || [])];
  if (slots.length > 0) {
    return slots.every((slot: any) => String(slot?.status || "").toLowerCase() === "confirmed");
  }
  return Number(room.currentPlayers || 0) >= Number(room.maxPlayers || 0);
}

function needsZoneApproval(room: any) {
  return Boolean(room.zoneId || room.confirmedZoneId || room.locationMode === "zone" || room.broadcastRequestStatus);
}

function mapMatchroomLifecycle(room: any) {
  const status = String(room.status || "").toLowerCase();
  if (status === "in-progress") return "in-progress";
  if (status === "completed") return "completed";
  if (status === "cancelled" || status === "expired") return "cancelled_expired";

  const zoneApprovalNeeded = needsZoneApproval(room);
  const zoneApproved = !zoneApprovalNeeded || room.zoneAdminApproved === true || room.broadcastRequestStatus === "zone_confirmed";
  const paid = room.paymentStatus === "paid";

  if (!zoneApproved) return "waiting_zone_approval";
  if (!isRoomFull(room)) return "waiting_lobby_fill";
  if (paid || status === "locked") return "confirmed";
  return "created_open";
}

function mapAdminMatchroom(room: any) {
  return {
    id: room._id,
    _id: room._id,
    title: room.title,
    game: room.game,
    location: room.location || room.confirmedBranchId || room.branchId || "Location TBD",
    status: room.status,
    lifecycleStatus: mapMatchroomLifecycle(room),
    paymentStatus: room.paymentStatus || null,
    zoneAdminApproved: room.zoneAdminApproved ?? null,
    broadcastRequestStatus: room.broadcastRequestStatus || null,
    resultVerificationStatus: room.resultVerification?.status || null,
    scheduledDate: room.scheduledDate || null,
    scheduledTime: room.scheduledTime || null,
    scheduledStartAt: room.scheduledStartAt || room.startTime || null,
    currentPlayers: room.currentPlayers,
    maxPlayers: room.maxPlayers,
    hostName: room.hostName,
    matchCode: room.matchCode || null,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

export const listSuperAdminMatchrooms = query({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    const docs = await ctx.db.query("matchrooms").withIndex("by_createdAt").order("desc").take(limit);
    return docs.map(mapAdminMatchroom);
  },
})

export const listSuperAdminMatchroomsAudited = mutation({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 100, 200));
    const docs = await ctx.db.query("matchrooms").withIndex("by_createdAt").order("desc").take(limit);
    const result = docs.map(mapAdminMatchroom);
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_matchrooms",
      module: "matchrooms",
      status: "success",
      metadataSafe: { count: result.length },
    });
    return result;
  },
});

export const listSuperAdminMatchroomsPage = query({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = await ctx.db.query("matchrooms").withIndex("by_createdAt").order("desc").take(takeLimit);
    const page = docs.slice(offset, offset + limit).map(mapAdminMatchroom);
    const nextOffset = offset + page.length;
    return {
      page,
      isDone: docs.length < takeLimit || page.length < limit,
      continueCursor: docs.length < takeLimit || page.length < limit ? null : String(nextOffset),
      total: docs.length,
    };
  },
})

export const listSuperAdminMatchroomsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = await ctx.db.query("matchrooms").withIndex("by_createdAt").order("desc").take(takeLimit);
    const page = docs.slice(offset, offset + limit).map(mapAdminMatchroom);
    const nextOffset = offset + page.length;
    const result = {
      page,
      isDone: docs.length < takeLimit || page.length < limit,
      continueCursor: docs.length < takeLimit || page.length < limit ? null : String(nextOffset),
      total: docs.length,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_matchrooms",
      module: "matchrooms",
      status: "success",
      metadataSafe: { paginated: true, count: page.length },
    });
    return result;
  },
});

export const getSuperAdminMatchroomById = query({
  args: {
    sessionToken: v.string(),
    matchroomId: v.id("matchrooms"),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const room = await ctx.db.get(args.matchroomId);
    if (!room) return null;
    const [zone, host] = await Promise.all([
      room.zoneId ? ctx.db.get(room.zoneId as Id<"zones">) : Promise.resolve(null),
      ctx.db
        .query("users")
        .withIndex("by_authId", (q: any) => q.eq("authId", String(room.hostUid || "")))
        .unique()
        .catch(() => null),
    ]);
    return {
      ...mapAdminMatchroom(room),
      description: room.description || null,
      zoneName: zone?.venueBrandName || zone?.name || null,
      hostUserName: host?.fullName || host?.username || room.hostName || null,
      players: room.players || [],
      slotsA: room.slotsA || [],
      slotsB: room.slotsB || [],
      pricing: room.pricing,
    };
  },
})

export const getSuperAdminMatchroomByIdAudited = mutation({
  args: {
    sessionToken: v.string(),
    matchroomId: v.id("matchrooms"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const room = await ctx.db.get(args.matchroomId);
    if (!room) {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "view_matchroom",
        module: "matchrooms",
        targetType: "matchroom",
        targetId: String(args.matchroomId),
        status: "success",
        metadataSafe: { found: false },
      });
      return null;
    }
    const [zone, host] = await Promise.all([
      room.zoneId ? ctx.db.get(room.zoneId as Id<"zones">) : Promise.resolve(null),
      ctx.db
        .query("users")
        .withIndex("by_authId", (q: any) => q.eq("authId", String(room.hostUid || "")))
        .unique()
        .catch(() => null),
    ]);
    const result = {
      ...mapAdminMatchroom(room),
      description: room.description || null,
      zoneName: zone?.venueBrandName || zone?.name || null,
      hostUserName: host?.fullName || host?.username || room.hostName || null,
      players: room.players || [],
      slotsA: room.slotsA || [],
      slotsB: room.slotsB || [],
      pricing: room.pricing,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_matchroom",
      module: "matchrooms",
      targetType: "matchroom",
      targetId: String(args.matchroomId),
      status: "success",
      metadataSafe: { found: true },
    });
    return result;
  },
});

const paymentDiagnosticString = v.union(v.string(), v.null());
const paymentDiagnosticNumber = v.union(v.number(), v.null());
const paymentProviderContextFields = {
  flow: paymentDiagnosticString, lastSyncAt: paymentDiagnosticNumber, lastProviderStatus: paymentDiagnosticString,
};
const paymentListRowValidator = v.object({
  id: v.id("paymentTransactions"), _id: v.id("paymentTransactions"), paymentTransactionId: v.optional(v.string()),
  kind: v.string(), amount: v.number(), currency: v.string(), orderRefNum: v.string(), status: v.string(), accountOwnerName: v.string(),
  providerStatus: paymentDiagnosticString, providerDescription: paymentDiagnosticString, providerReference: paymentDiagnosticString,
  processedAt: paymentDiagnosticNumber, expiresAt: v.optional(paymentDiagnosticNumber), lastError: paymentDiagnosticString,
  callbackCount: v.number(), createdAt: v.number(), updatedAt: v.number(), bookingIntentId: v.optional(paymentDiagnosticString),
  providerPayload: v.object({ ipn: v.optional(v.null()), hosted: v.optional(v.null()), ...paymentProviderContextFields }),
  reconciliation: v.optional(v.union(v.null(), v.object({
    paidNoWalletTx: v.boolean(), walletTxWithoutPaid: v.boolean(), bookingIntentUnpaidButPaymentPaid: v.boolean(),
    pendingPastExpiry: v.boolean(), failedButWalletTxExists: v.boolean(),
  }))),
});
const paymentDetailValidator = v.object({
  paymentTransaction: v.object({
    _id: v.string(), orderRefNum: v.string(), kind: v.string(), status: v.string(), amount: v.number(), currency: v.string(), provider: v.string(),
    paymentMethod: paymentDiagnosticString, providerReference: paymentDiagnosticString, providerStatus: paymentDiagnosticString,
    providerDescription: paymentDiagnosticString, providerDescriptionTruncated: v.boolean(),
    createdAt: v.number(), expiresAt: paymentDiagnosticNumber, processedAt: paymentDiagnosticNumber, updatedAt: v.number(),
    callbackCount: v.number(), lastCallbackAt: paymentDiagnosticNumber, lastError: paymentDiagnosticString,
  }),
  providerContext: v.object({ ...paymentProviderContextFields, anomaly: v.union(v.null(), v.object({
    reason: v.string(), source: paymentDiagnosticString, expectedOrderRefNum: paymentDiagnosticString, providerOrderRef: paymentDiagnosticString,
    expectedAmount: paymentDiagnosticNumber, providerAmount: paymentDiagnosticNumber, detectedAt: paymentDiagnosticNumber,
  })) }),
  linkedWalletTransaction: v.union(v.null(), v.object({ _id: v.string(), type: v.string(), status: v.string(), amount: v.number(),
    createdAt: v.number(), reference: paymentDiagnosticString, metadataSource: paymentDiagnosticString })),
  linkedBookingIntent: v.union(v.null(), v.object({ _id: v.string(), matchroomId: v.string(), paymentStatus: v.string(),
    pricingTotalCost: paymentDiagnosticNumber, createdAt: v.number() })),
  linkedMatchroom: v.union(v.null(), v.object({ _id: v.string(), title: v.string(), status: v.string(), scheduledDate: paymentDiagnosticString,
    scheduledTime: paymentDiagnosticString, scheduledStartAt: paymentDiagnosticNumber, createdAt: v.number() })),
  linkedUser: v.union(v.null(), v.object({ _id: v.string(), displayName: v.string(), username: paymentDiagnosticString, emailMasked: paymentDiagnosticString })),
  support: v.object({ orderRefNum: v.string(), paymentTransactionId: v.string(), walletTransactionId: paymentDiagnosticString,
    bookingIntentId: paymentDiagnosticString, matchroomId: paymentDiagnosticString, userId: v.string() }),
  reconciliation: v.object({ paymentPaidNoWalletTx: v.boolean(), walletTxWithoutPaid: v.boolean(), bookingIntentUnpaidButPaymentPaid: v.boolean(),
    paymentFailedButWalletTxExists: v.boolean(), paymentPendingPastExpiry: v.boolean(), bookingIntentMissing: v.boolean(), matchroomMissing: v.boolean(), messages: v.array(v.string()) }),
});

export const listEasypaisaTransactions = query({
  args: {
    sessionToken: v.string(),
    orderRefNum: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  returns: v.array(paymentListRowValidator),
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = Math.max(1, Math.min(args.limit || 20, 50));
    const orderRefFilter = String(args.orderRefNum || "").trim().toLowerCase();
    const statuses = [
      "created",
      "redirected",
      "token_received",
      "pending",
      "paid",
      "failed",
      "expired",
      "cancelled",
    ] as const;

    const grouped = await Promise.all(
      statuses.map((status) =>
        ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q) => q.eq("provider", "easypaisa").eq("status", status))
          .order("desc")
          .take(limit)
      )
    );

    const deduped = new Map<string, any>();
    for (const rows of grouped) {
      for (const row of rows) {
        deduped.set(String(row._id), row);
      }
    }

    const filtered = [...deduped.values()]
      .filter((row) => {
        if (row.provider !== "easypaisa") return false;
        if (!orderRefFilter) return true;
        return String(row.orderRefNum || "").toLowerCase().includes(orderRefFilter);
      })
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0))
      .slice(0, limit);

    return await Promise.all(filtered.map(async (row) => {
      const owner: any = await ctx.db.get(row.userId);
      return {
        id: row._id,
        _id: row._id,
        kind: row.kind,
        amount: row.amount,
        currency: row.currency,
        orderRefNum: row.orderRefNum,
        status: row.status,
        accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
        providerStatus: safeProviderStatus(row.providerStatus),
        providerDescription: safeProviderDescription(row.providerDescription).text,
        providerReference: row.providerReference || null,
        processedAt: row.processedAt || null,
        lastError: safePaymentError(row.lastError),
        callbackCount: row.callbackCount || 0,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        providerPayload: {
          ipn: null,
          hosted: null,
          ...safeProviderContext(row.providerPayload),
        },
      };
    }));
  },
})

export const listEasypaisaTransactionsAudited = mutation({
  args: {
    sessionToken: v.string(),
    orderRefNum: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  returns: v.array(paymentListRowValidator),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = Math.max(1, Math.min(args.limit || 20, 50));
    const orderRefFilter = String(args.orderRefNum || "").trim().toLowerCase();
    const statuses = [
      "created",
      "redirected",
      "token_received",
      "pending",
      "paid",
      "failed",
      "expired",
      "cancelled",
    ] as const;

    const grouped = await Promise.all(
      statuses.map((status) =>
        ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q) => q.eq("provider", "easypaisa").eq("status", status))
          .order("desc")
          .take(limit)
      )
    );

    const deduped = new Map<string, any>();
    for (const rows of grouped) {
      for (const row of rows) {
        deduped.set(String(row._id), row);
      }
    }

    const filtered = [...deduped.values()]
      .filter((row) => {
        if (row.provider !== "easypaisa") return false;
        if (!orderRefFilter) return true;
        return String(row.orderRefNum || "").toLowerCase().includes(orderRefFilter);
      })
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0))
      .slice(0, limit);

    const result = await Promise.all(filtered.map(async (row) => {
      const owner: any = await ctx.db.get(row.userId);
      return {
        id: row._id,
        _id: row._id,
        kind: row.kind,
        amount: row.amount,
        currency: row.currency,
        orderRefNum: row.orderRefNum,
        status: row.status,
        accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
        providerStatus: safeProviderStatus(row.providerStatus),
        providerDescription: safeProviderDescription(row.providerDescription).text,
        providerReference: row.providerReference || null,
        processedAt: row.processedAt || null,
        lastError: safePaymentError(row.lastError),
        callbackCount: row.callbackCount || 0,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        providerPayload: {
          ipn: null,
          hosted: null,
          ...safeProviderContext(row.providerPayload),
        },
      };
    }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_transaction",
      module: "payments",
      status: "success",
      metadataSafe: {
        provider: "easypaisa",
        list: "legacy",
        orderRefNum: orderRefFilter ? "filtered" : "all",
        count: result.length,
      },
    });
    return result;
  },
});

export const getPaymentDetailByOrderRefNum = query({
  args: {
    sessionToken: v.string(),
    orderRefNum: v.string(),
  },
  returns: v.union(v.null(), paymentDetailValidator),
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const orderRefNum = String(args.orderRefNum || "").trim();
    if (!orderRefNum) return null;

    const paymentRows = await ctx.db
      .query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum))
      .take(2);

    if (paymentRows.length > 1) throw new Error("Ambiguous payment reference requires financial review.");

    const payment = paymentRows
      .filter((row) => row.provider === "easypaisa")
      .sort((left, right) => {
        const createdDiff = Number(right.createdAt || 0) - Number(left.createdAt || 0);
        if (createdDiff !== 0) return createdDiff;
        return Number(right._creationTime || 0) - Number(left._creationTime || 0);
      })[0];

    if (!payment) return null;

    const walletRows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", `easypaisa:${orderRefNum}`))
      .take(2);
    if (walletRows.length > 1) throw new Error("Ambiguous wallet reference requires financial review.");
    const walletTransaction = walletRows
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0))[0] || null;

    const [bookingIntent, linkedUser] = await Promise.all([
      payment.bookingIntentId ? ctx.db.get(payment.bookingIntentId as Id<"bookingIntents">) : Promise.resolve(null),
      ctx.db.get(payment.userId),
    ]);
    const linkedMatchroom = bookingIntent?.matchroomId
      ? await ctx.db.get(bookingIntent.matchroomId as Id<"matchrooms">)
      : null;

    const providerDescription = truncateAdminProviderText(payment.providerDescription || null);
    const providerAnomaly = safeProviderAnomaly(payment.providerPayload?.anomaly);
    const paymentIsPaid = payment.status === "paid";
    const walletTxExists = Boolean(walletTransaction);
    const bookingIntentMissing = payment.kind === "booking_intent" && Boolean(payment.bookingIntentId) && !bookingIntent;
    const matchroomMissing = Boolean(bookingIntent?.matchroomId) && !linkedMatchroom;
    const reconciliationMessages = [
      paymentIsPaid && !walletTxExists ? "Payment is paid but no linked wallet transaction was found." : null,
      walletTxExists && !paymentIsPaid ? "A linked wallet transaction exists while the payment is not paid." : null,
      paymentIsPaid && bookingIntent?.paymentStatus === "unpaid" ? "Payment is paid but the linked booking intent is still unpaid." : null,
      payment.status === "failed" && walletTxExists ? "Payment failed but a linked wallet transaction exists." : null,
      ["created", "redirected", "token_received", "pending"].includes(payment.status) && Boolean(payment.expiresAt) && Number(payment.expiresAt) < Date.now()
        ? "Payment is still pending after its expiry time."
        : null,
      bookingIntentMissing ? "Payment points to a booking intent that was not found." : null,
      matchroomMissing ? "Booking intent points to a matchroom that was not found." : null,
      providerAnomaly?.reason === "provider_amount_mismatch"
        ? "Provider amount does not match the expected payment amount."
        : null,
      providerAnomaly?.reason === "provider_order_reference_mismatch"
        ? "Provider order reference does not match this payment transaction."
        : null,
    ].filter(Boolean) as string[];

    return {
      paymentTransaction: {
        _id: String(payment._id),
        orderRefNum: payment.orderRefNum,
        kind: payment.kind,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        provider: payment.provider,
        paymentMethod: safePaymentMethod(payment.paymentMethod),
        providerReference: payment.providerReference || null,
        providerStatus: safeProviderStatus(payment.providerStatus),
        providerDescription: providerDescription.text,
        providerDescriptionTruncated: providerDescription.truncated,
        createdAt: payment.createdAt,
        expiresAt: payment.expiresAt || null,
        processedAt: payment.processedAt || null,
        updatedAt: payment.updatedAt,
        callbackCount: payment.callbackCount || 0,
        lastCallbackAt: payment.lastCallbackAt || null,
        lastError: safePaymentError(payment.lastError),
      },
      providerContext: {
        ...safeProviderContext(payment.providerPayload),
        anomaly: providerAnomaly,
      },
      linkedWalletTransaction: walletTransaction
        ? {
            _id: String(walletTransaction._id),
            type: walletTransaction.type,
            status: walletTransaction.status,
            amount: walletTransaction.amount,
            createdAt: walletTransaction.createdAt,
            reference: walletTransaction.reference || null,
            metadataSource: walletTransaction.metadata?.source || null,
          }
        : null,
      linkedBookingIntent: bookingIntent
        ? {
            _id: String(bookingIntent._id),
            matchroomId: String(bookingIntent.matchroomId),
            paymentStatus: bookingIntent.paymentStatus,
            pricingTotalCost: bookingIntent.pricing?.totalCost || null,
            createdAt: bookingIntent.createdAt,
          }
        : null,
      linkedMatchroom: linkedMatchroom
        ? {
            _id: String(linkedMatchroom._id),
            title: linkedMatchroom.title || linkedMatchroom.matchCode || "Untitled matchroom",
            status: linkedMatchroom.status,
            scheduledDate: linkedMatchroom.scheduledDate || null,
            scheduledTime: linkedMatchroom.scheduledTime || null,
            scheduledStartAt: linkedMatchroom.scheduledStartAt || null,
            createdAt: linkedMatchroom.createdAt,
          }
        : null,
      linkedUser: linkedUser
        ? {
            _id: String(linkedUser._id),
            displayName: linkedUser.fullName || linkedUser.username || "Unknown user",
            username: linkedUser.username || null,
            emailMasked: maskAdminEmail(linkedUser.email),
          }
        : null,
      support: {
        orderRefNum: payment.orderRefNum,
        paymentTransactionId: String(payment._id),
        walletTransactionId: walletTransaction ? String(walletTransaction._id) : null,
        bookingIntentId: bookingIntent ? String(bookingIntent._id) : payment.bookingIntentId ? String(payment.bookingIntentId) : null,
        matchroomId: linkedMatchroom ? String(linkedMatchroom._id) : bookingIntent?.matchroomId ? String(bookingIntent.matchroomId) : null,
        userId: String(payment.userId),
      },
      reconciliation: {
        paymentPaidNoWalletTx: paymentIsPaid && !walletTxExists,
        walletTxWithoutPaid: walletTxExists && !paymentIsPaid,
        bookingIntentUnpaidButPaymentPaid: paymentIsPaid && bookingIntent?.paymentStatus === "unpaid",
        paymentFailedButWalletTxExists: payment.status === "failed" && walletTxExists,
        paymentPendingPastExpiry: ["created", "redirected", "token_received", "pending"].includes(payment.status)
          && Boolean(payment.expiresAt)
          && Number(payment.expiresAt) < Date.now(),
        bookingIntentMissing,
        matchroomMissing,
        messages: reconciliationMessages,
      },
    };
  },
})

export const getPaymentDetailByOrderRefNumAudited = mutation({
  args: {
    sessionToken: v.string(),
    orderRefNum: v.string(),
  },
  returns: v.union(v.null(), paymentDetailValidator),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const recordPaymentDetailRead = async (found: boolean, targetId?: string) => insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_detail",
      module: "payments",
      targetType: "payment",
      targetId,
      status: "success",
      metadataSafe: { found },
    });

    const orderRefNum = String(args.orderRefNum || "").trim();
    if (!orderRefNum) {
      await recordPaymentDetailRead(false);
      return null;
    }

    const paymentRows = await ctx.db
      .query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum))
      .take(2);

    if (paymentRows.length > 1) throw new Error("Ambiguous payment reference requires financial review.");

    const payment = paymentRows
      .filter((row) => row.provider === "easypaisa")
      .sort((left, right) => {
        const createdDiff = Number(right.createdAt || 0) - Number(left.createdAt || 0);
        if (createdDiff !== 0) return createdDiff;
        return Number(right._creationTime || 0) - Number(left._creationTime || 0);
      })[0];

    if (!payment) {
      await recordPaymentDetailRead(false);
      return null;
    }

    const walletRows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", `easypaisa:${orderRefNum}`))
      .take(2);
    if (walletRows.length > 1) throw new Error("Ambiguous wallet reference requires financial review.");
    const walletTransaction = walletRows
      .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0))[0] || null;

    const [bookingIntent, linkedUser] = await Promise.all([
      payment.bookingIntentId ? ctx.db.get(payment.bookingIntentId as Id<"bookingIntents">) : Promise.resolve(null),
      ctx.db.get(payment.userId),
    ]);
    const linkedMatchroom = bookingIntent?.matchroomId
      ? await ctx.db.get(bookingIntent.matchroomId as Id<"matchrooms">)
      : null;

    const providerDescription = truncateAdminProviderText(payment.providerDescription || null);
    const providerAnomaly = safeProviderAnomaly(payment.providerPayload?.anomaly);
    const paymentIsPaid = payment.status === "paid";
    const walletTxExists = Boolean(walletTransaction);
    const bookingIntentMissing = payment.kind === "booking_intent" && Boolean(payment.bookingIntentId) && !bookingIntent;
    const matchroomMissing = Boolean(bookingIntent?.matchroomId) && !linkedMatchroom;
    const reconciliationMessages = [
      paymentIsPaid && !walletTxExists ? "Payment is paid but no linked wallet transaction was found." : null,
      walletTxExists && !paymentIsPaid ? "A linked wallet transaction exists while the payment is not paid." : null,
      paymentIsPaid && bookingIntent?.paymentStatus === "unpaid" ? "Payment is paid but the linked booking intent is still unpaid." : null,
      payment.status === "failed" && walletTxExists ? "Payment failed but a linked wallet transaction exists." : null,
      ["created", "redirected", "token_received", "pending"].includes(payment.status) && Boolean(payment.expiresAt) && Number(payment.expiresAt) < Date.now()
        ? "Payment is still pending after its expiry time."
        : null,
      bookingIntentMissing ? "Payment points to a booking intent that was not found." : null,
      matchroomMissing ? "Booking intent points to a matchroom that was not found." : null,
      providerAnomaly?.reason === "provider_amount_mismatch"
        ? "Provider amount does not match the expected payment amount."
        : null,
      providerAnomaly?.reason === "provider_order_reference_mismatch"
        ? "Provider order reference does not match this payment transaction."
        : null,
    ].filter(Boolean) as string[];

    const detail = {
      paymentTransaction: {
        _id: String(payment._id),
        orderRefNum: payment.orderRefNum,
        kind: payment.kind,
        status: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        provider: payment.provider,
        paymentMethod: safePaymentMethod(payment.paymentMethod),
        providerReference: payment.providerReference || null,
        providerStatus: safeProviderStatus(payment.providerStatus),
        providerDescription: providerDescription.text,
        providerDescriptionTruncated: providerDescription.truncated,
        createdAt: payment.createdAt,
        expiresAt: payment.expiresAt || null,
        processedAt: payment.processedAt || null,
        updatedAt: payment.updatedAt,
        callbackCount: payment.callbackCount || 0,
        lastCallbackAt: payment.lastCallbackAt || null,
        lastError: safePaymentError(payment.lastError),
      },
      providerContext: {
        ...safeProviderContext(payment.providerPayload),
        anomaly: providerAnomaly,
      },
      linkedWalletTransaction: walletTransaction
        ? {
            _id: String(walletTransaction._id),
            type: walletTransaction.type,
            status: walletTransaction.status,
            amount: walletTransaction.amount,
            createdAt: walletTransaction.createdAt,
            reference: walletTransaction.reference || null,
            metadataSource: walletTransaction.metadata?.source || null,
          }
        : null,
      linkedBookingIntent: bookingIntent
        ? {
            _id: String(bookingIntent._id),
            matchroomId: String(bookingIntent.matchroomId),
            paymentStatus: bookingIntent.paymentStatus,
            pricingTotalCost: bookingIntent.pricing?.totalCost || null,
            createdAt: bookingIntent.createdAt,
          }
        : null,
      linkedMatchroom: linkedMatchroom
        ? {
            _id: String(linkedMatchroom._id),
            title: linkedMatchroom.title || linkedMatchroom.matchCode || "Untitled matchroom",
            status: linkedMatchroom.status,
            scheduledDate: linkedMatchroom.scheduledDate || null,
            scheduledTime: linkedMatchroom.scheduledTime || null,
            scheduledStartAt: linkedMatchroom.scheduledStartAt || null,
            createdAt: linkedMatchroom.createdAt,
          }
        : null,
      linkedUser: linkedUser
        ? {
            _id: String(linkedUser._id),
            displayName: linkedUser.fullName || linkedUser.username || "Unknown user",
            username: linkedUser.username || null,
            emailMasked: maskAdminEmail(linkedUser.email),
          }
        : null,
      support: {
        orderRefNum: payment.orderRefNum,
        paymentTransactionId: String(payment._id),
        walletTransactionId: walletTransaction ? String(walletTransaction._id) : null,
        bookingIntentId: bookingIntent ? String(bookingIntent._id) : payment.bookingIntentId ? String(payment.bookingIntentId) : null,
        matchroomId: linkedMatchroom ? String(linkedMatchroom._id) : bookingIntent?.matchroomId ? String(bookingIntent.matchroomId) : null,
        userId: String(payment.userId),
      },
      reconciliation: {
        paymentPaidNoWalletTx: paymentIsPaid && !walletTxExists,
        walletTxWithoutPaid: walletTxExists && !paymentIsPaid,
        bookingIntentUnpaidButPaymentPaid: paymentIsPaid && bookingIntent?.paymentStatus === "unpaid",
        paymentFailedButWalletTxExists: payment.status === "failed" && walletTxExists,
        paymentPendingPastExpiry: ["created", "redirected", "token_received", "pending"].includes(payment.status)
          && Boolean(payment.expiresAt)
          && Number(payment.expiresAt) < Date.now(),
        bookingIntentMissing,
        matchroomMissing,
        messages: reconciliationMessages,
      },
    };
    await recordPaymentDetailRead(true, String(payment._id));
    return detail;
  },
});

// Additive payments list. Financial/provider data is read-only; the mutation writes only
// the safe Super Admin access audit. Unlike listEasypaisaTransactions (per-status take +
// dedupe of ~20 rows), this orders by createdAt via index and supports server-side status,
// kind, date and amount filtering so the admin UI filters are honest. No payment/wallet/
// reconciliation writes occur here. Reconciliation flags are page-scoped and opt-in
// (includeReconciliation), computed only over the returned rows — never the full table.
export const listPaymentsV2 = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("created"),
        v.literal("redirected"),
        v.literal("token_received"),
        v.literal("pending"),
        v.literal("paid"),
        v.literal("failed"),
        v.literal("expired"),
        v.literal("cancelled"),
      ),
    ),
    kind: v.optional(v.union(v.literal("booking_intent"), v.literal("wallet_topup"))),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    includeReconciliation: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  returns: v.array(paymentListRowValidator),
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    // Scan a wider window than `limit` because kind/amount/search are applied in memory.
    const scanLimit = Math.min(Math.max(limit * 5, limit), 500);
    const searchNeedle = String(args.search || "").trim().toLowerCase();

    // Push status + date bounds into the index range; createdAt ordering comes from the index.
    const rows = args.status
      ? await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa").eq("status", args.status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa");
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit);

    const filtered = rows
      .filter((row) => {
        if (row.provider !== "easypaisa") return false;
        if (args.kind && row.kind !== args.kind) return false;
        const amount = Number(row.amount || 0);
        if (args.amountMin !== undefined && amount < args.amountMin) return false;
        if (args.amountMax !== undefined && amount > args.amountMax) return false;
        if (searchNeedle) {
          const haystack = `${row.orderRefNum || ""} ${row.providerReference || ""}`.toLowerCase();
          if (!haystack.includes(searchNeedle)) return false;
        }
        return true;
      })
      .slice(0, limit);

    return await Promise.all(
      filtered.map(async (row) => {
        const owner: any = await ctx.db.get(row.userId);
        const providerDescription = truncateAdminProviderText(row.providerDescription || null);

        let reconciliation: {
          paidNoWalletTx: boolean;
          walletTxWithoutPaid: boolean;
          bookingIntentUnpaidButPaymentPaid: boolean;
          pendingPastExpiry: boolean;
          failedButWalletTxExists: boolean;
        } | null = null;

        if (args.includeReconciliation) {
          // Page-scoped joins only (same lookups as getPaymentDetailByOrderRefNum). Read-only.
          const pendingPastExpiry =
            ["created", "redirected", "token_received", "pending"].includes(row.status) &&
            Boolean(row.expiresAt) &&
            Number(row.expiresAt) < Date.now();

          const walletRows = await ctx.db
            .query("walletTransactions")
            .withIndex("by_reference", (q) => q.eq("reference", `easypaisa:${row.orderRefNum}`))
            .take(2);
          const walletTxExists = walletRows.length > 0;

          const bookingIntent = row.bookingIntentId
            ? await ctx.db.get(row.bookingIntentId as Id<"bookingIntents">)
            : null;
          const paymentIsPaid = row.status === "paid";

          reconciliation = {
            paidNoWalletTx: paymentIsPaid && !walletTxExists,
            walletTxWithoutPaid: walletTxExists && !paymentIsPaid,
            bookingIntentUnpaidButPaymentPaid: paymentIsPaid && bookingIntent?.paymentStatus === "unpaid",
            pendingPastExpiry,
            failedButWalletTxExists: row.status === "failed" && walletTxExists,
          };
        }

        return {
          id: row._id,
          _id: row._id,
          paymentTransactionId: String(row._id),
          orderRefNum: row.orderRefNum,
          kind: row.kind,
          status: row.status,
          amount: row.amount,
          currency: row.currency,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          processedAt: row.processedAt || null,
          expiresAt: row.expiresAt || null,
          providerStatus: safeProviderStatus(row.providerStatus),
          providerReference: row.providerReference || null,
          providerDescription: providerDescription.text,
          accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
          bookingIntentId: row.bookingIntentId ? String(row.bookingIntentId) : null,
          lastError: safePaymentError(row.lastError),
          callbackCount: row.callbackCount || 0,
          providerPayload: {
            ...safeProviderContext(row.providerPayload),
          },
          reconciliation,
        };
      }),
    );
  },
})

export const listPaymentsV2Audited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("created"),
        v.literal("redirected"),
        v.literal("token_received"),
        v.literal("pending"),
        v.literal("paid"),
        v.literal("failed"),
        v.literal("expired"),
        v.literal("cancelled"),
      ),
    ),
    kind: v.optional(v.union(v.literal("booking_intent"), v.literal("wallet_topup"))),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    includeReconciliation: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  returns: v.array(paymentListRowValidator),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    // Scan a wider window than `limit` because kind/amount/search are applied in memory.
    const scanLimit = Math.min(Math.max(limit * 5, limit), 500);
    const searchNeedle = String(args.search || "").trim().toLowerCase();

    // Push status + date bounds into the index range; createdAt ordering comes from the index.
    const rows = args.status
      ? await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa").eq("status", args.status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa");
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit);

    const filtered = rows
      .filter((row) => {
        if (row.provider !== "easypaisa") return false;
        if (args.kind && row.kind !== args.kind) return false;
        const amount = Number(row.amount || 0);
        if (args.amountMin !== undefined && amount < args.amountMin) return false;
        if (args.amountMax !== undefined && amount > args.amountMax) return false;
        if (searchNeedle) {
          const haystack = `${row.orderRefNum || ""} ${row.providerReference || ""}`.toLowerCase();
          if (!haystack.includes(searchNeedle)) return false;
        }
        return true;
      })
      .slice(0, limit);

    const result = await Promise.all(
      filtered.map(async (row) => {
        const owner: any = await ctx.db.get(row.userId);
        const providerDescription = truncateAdminProviderText(row.providerDescription || null);

        let reconciliation: {
          paidNoWalletTx: boolean;
          walletTxWithoutPaid: boolean;
          bookingIntentUnpaidButPaymentPaid: boolean;
          pendingPastExpiry: boolean;
          failedButWalletTxExists: boolean;
        } | null = null;

        if (args.includeReconciliation) {
          // Page-scoped joins only (same lookups as getPaymentDetailByOrderRefNum). Read-only.
          const pendingPastExpiry =
            ["created", "redirected", "token_received", "pending"].includes(row.status) &&
            Boolean(row.expiresAt) &&
            Number(row.expiresAt) < Date.now();

          const walletRows = await ctx.db
            .query("walletTransactions")
            .withIndex("by_reference", (q) => q.eq("reference", `easypaisa:${row.orderRefNum}`))
            .take(2);
          const walletTxExists = walletRows.length > 0;

          const bookingIntent = row.bookingIntentId
            ? await ctx.db.get(row.bookingIntentId as Id<"bookingIntents">)
            : null;
          const paymentIsPaid = row.status === "paid";

          reconciliation = {
            paidNoWalletTx: paymentIsPaid && !walletTxExists,
            walletTxWithoutPaid: walletTxExists && !paymentIsPaid,
            bookingIntentUnpaidButPaymentPaid: paymentIsPaid && bookingIntent?.paymentStatus === "unpaid",
            pendingPastExpiry,
            failedButWalletTxExists: row.status === "failed" && walletTxExists,
          };
        }

        return {
          id: row._id,
          _id: row._id,
          paymentTransactionId: String(row._id),
          orderRefNum: row.orderRefNum,
          kind: row.kind,
          status: row.status,
          amount: row.amount,
          currency: row.currency,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          processedAt: row.processedAt || null,
          expiresAt: row.expiresAt || null,
          providerStatus: safeProviderStatus(row.providerStatus),
          providerReference: row.providerReference || null,
          providerDescription: providerDescription.text,
          accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
          bookingIntentId: row.bookingIntentId ? String(row.bookingIntentId) : null,
          lastError: safePaymentError(row.lastError),
          callbackCount: row.callbackCount || 0,
          providerPayload: {
            ...safeProviderContext(row.providerPayload),
          },
          reconciliation,
        };
      }),
    );
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_transaction",
      module: "payments",
      status: "success",
      metadataSafe: {
        provider: "easypaisa",
        list: "v2",
        status: args.status || "any",
        kind: args.kind || "any",
        reconciliation: args.includeReconciliation ? "on" : "off",
        count: result.length,
      },
    });
    return result;
  },
});

export const listPaymentsPageV2 = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("created"),
      v.literal("redirected"),
      v.literal("token_received"),
      v.literal("pending"),
      v.literal("paid"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("cancelled"),
    )),
    kind: v.optional(v.union(v.literal("booking_intent"), v.literal("wallet_topup"))),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    includeReconciliation: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.object({ page: v.array(paymentListRowValidator), isDone: v.boolean(), continueCursor: paymentDiagnosticString, total: v.number(), capped: v.boolean() }),
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 5, limit), 1000);
    const searchNeedle = String(args.search || "").trim().toLowerCase();
    const rows = args.status
      ? await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa").eq("status", args.status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa");
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit);

    const filtered = rows.filter((row) => {
      if (row.provider !== "easypaisa") return false;
      if (args.kind && row.kind !== args.kind) return false;
      const amount = Number(row.amount || 0);
      if (args.amountMin !== undefined && amount < args.amountMin) return false;
      if (args.amountMax !== undefined && amount > args.amountMax) return false;
      if (searchNeedle) {
        const haystack = `${row.orderRefNum || ""} ${row.providerReference || ""}`.toLowerCase();
        if (!haystack.includes(searchNeedle)) return false;
      }
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit);
    const page = await Promise.all(
      pageRows.map(async (row) => {
        const owner: any = await ctx.db.get(row.userId);
        const providerDescription = truncateAdminProviderText(row.providerDescription || null);
        return {
          id: row._id,
          _id: row._id,
          paymentTransactionId: String(row._id),
          orderRefNum: row.orderRefNum,
          kind: row.kind,
          status: row.status,
          amount: row.amount,
          currency: row.currency,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          processedAt: row.processedAt || null,
          expiresAt: row.expiresAt || null,
          providerStatus: safeProviderStatus(row.providerStatus),
          providerReference: row.providerReference || null,
          providerDescription: providerDescription.text,
          accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
          bookingIntentId: row.bookingIntentId ? String(row.bookingIntentId) : null,
          lastError: safePaymentError(row.lastError),
          callbackCount: row.callbackCount || 0,
          providerPayload: {
            ...safeProviderContext(row.providerPayload),
          },
          reconciliation: null,
        };
      }),
    );
    const nextOffset = offset + page.length;
    const capped = rows.length >= scanLimit;
    return {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
})

export const listPaymentsPageV2Audited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("created"),
      v.literal("redirected"),
      v.literal("token_received"),
      v.literal("pending"),
      v.literal("paid"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("cancelled"),
    )),
    kind: v.optional(v.union(v.literal("booking_intent"), v.literal("wallet_topup"))),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    includeReconciliation: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.object({ page: v.array(paymentListRowValidator), isDone: v.boolean(), continueCursor: paymentDiagnosticString, total: v.number(), capped: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 5, limit), 1000);
    const searchNeedle = String(args.search || "").trim().toLowerCase();
    const rows = args.status
      ? await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_status_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa").eq("status", args.status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("paymentTransactions")
          .withIndex("by_provider_and_createdAt", (q: any) => {
            let r = q.eq("provider", "easypaisa");
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit);

    const filtered = rows.filter((row) => {
      if (row.provider !== "easypaisa") return false;
      if (args.kind && row.kind !== args.kind) return false;
      const amount = Number(row.amount || 0);
      if (args.amountMin !== undefined && amount < args.amountMin) return false;
      if (args.amountMax !== undefined && amount > args.amountMax) return false;
      if (searchNeedle) {
        const haystack = `${row.orderRefNum || ""} ${row.providerReference || ""}`.toLowerCase();
        if (!haystack.includes(searchNeedle)) return false;
      }
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit);
    const page = await Promise.all(
      pageRows.map(async (row) => {
        const owner: any = await ctx.db.get(row.userId);
        const providerDescription = truncateAdminProviderText(row.providerDescription || null);
        return {
          id: row._id,
          _id: row._id,
          paymentTransactionId: String(row._id),
          orderRefNum: row.orderRefNum,
          kind: row.kind,
          status: row.status,
          amount: row.amount,
          currency: row.currency,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          processedAt: row.processedAt || null,
          expiresAt: row.expiresAt || null,
          providerStatus: safeProviderStatus(row.providerStatus),
          providerReference: row.providerReference || null,
          providerDescription: providerDescription.text,
          accountOwnerName: owner?.fullName || owner?.username || "Unknown user",
          bookingIntentId: row.bookingIntentId ? String(row.bookingIntentId) : null,
          lastError: safePaymentError(row.lastError),
          callbackCount: row.callbackCount || 0,
          providerPayload: {
            ...safeProviderContext(row.providerPayload),
          },
          reconciliation: null,
        };
      }),
    );
    const nextOffset = offset + page.length;
    const capped = rows.length >= scanLimit;
    const result = {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_transaction",
      module: "payments",
      status: "success",
      metadataSafe: { status: args.status || "any", kind: args.kind || "any", paginated: true, count: page.length },
    });
    return result;
  },
});

const payFastIpnReviewRowValidator = v.object({
  id: v.id("payfastIpnInbox"),
  attemptId: v.union(v.id("paymentTransactions"), v.null()),
  attemptStatus: v.union(v.literal("created"), v.literal("redirected"), v.literal("token_received"),
    v.literal("pending"), v.literal("paid"), v.literal("failed"), v.literal("expired"), v.literal("cancelled"), v.null()),
  attemptAmountMinor: v.union(v.number(), v.null()),
  attemptCurrency: v.union(v.string(), v.null()),
  basketId: v.union(v.string(), v.null()),
  transactionId: v.string(),
  state: v.union(v.literal("needs_review"), v.literal("conflict")),
  currency: v.string(),
  reportedAmount: v.string(),
  transactionAmount: v.union(v.string(), v.null()),
  errorCode: v.string(),
  qrType: v.union(v.string(), v.null()),
  amountBinding: v.union(v.literal("common_hash_only"), v.literal("static_qr")),
  amountMatchesQuote: v.union(v.boolean(), v.null()),
  issueCodes: v.array(v.string()),
  hasValidationData: v.boolean(),
  deliveryCount: v.number(),
  conflictCount: v.number(),
  firstReceivedAt: v.number(),
  lastReceivedAt: v.number(),
  ownerDisplayName: v.string(),
});

/** Bounded Super Admin queue; return only when its access audit commits. */
export const listPayFastIpnReviewPage = mutation({
  args: {
    sessionToken: v.string(),
    state: v.optional(v.union(v.literal("needs_review"), v.literal("conflict"))),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  returns: v.object({
    page: v.array(payFastIpnReviewRowValidator),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const state = args.state ?? "needs_review";
    const pagination = args.paginationOpts ?? { numItems: 50, cursor: null };
    const result = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_state_and_firstReceivedAt", (q) => q.eq("state", state))
      .order("desc")
      .paginate({ ...pagination, numItems: Math.min(100, Math.max(1, Math.floor(pagination.numItems))) });

    const page = await Promise.all(result.page.map(async (row) => {
      const [attempt, owner] = await Promise.all([
        row.attemptId ? ctx.db.get(row.attemptId) : Promise.resolve(null),
        row.userId ? ctx.db.get(row.userId) : Promise.resolve(null),
      ]);
      const linkedAttempt = attempt?.provider === "payfast"
        && attempt.environment === "sandbox"
        && attempt.kind === "wallet_topup"
        && attempt.orderRefNum === row.basketId
        && attempt.paymentIntentId !== undefined
        && attempt.paymentIntentId === row.intentId
        && attempt.userId === row.userId
        ? attempt
        : null;
      const linkedIntent = linkedAttempt?.paymentIntentId ? await ctx.db.get(linkedAttempt.paymentIntentId) : null;
      const quoteIsReliable = Boolean(linkedAttempt && linkedIntent
        && linkedIntent.userId === linkedAttempt.userId
        && linkedIntent.environment === "sandbox"
        && linkedIntent.purpose.kind === "wallet_topup"
        && linkedIntent.quote.currency === "PKR"
        && Number.isSafeInteger(linkedIntent.quote.amountMinor)
        && linkedIntent.quote.amountMinor > 0
        && linkedAttempt.currency === "PKR"
        && linkedAttempt.amountMinor === linkedIntent.quote.amountMinor
        && linkedAttempt.amount === linkedIntent.quote.amountMinor / 100);
      const parsedReportedMinor = row.reportedAmount.length <= 64 && /^\d+(?:\.\d{1,2})?$/.test(row.reportedAmount)
        ? (() => {
          const [whole, fraction = ""] = row.reportedAmount.split(".");
          const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
          return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
        })()
        : null;
      const attemptAmountIsUsable = Boolean(quoteIsReliable && linkedAttempt
        && Number.isSafeInteger(linkedAttempt.amountMinor)
        && linkedAttempt.amountMinor! > 0);
      return {
        id: row._id,
        attemptId: linkedAttempt?._id ?? null,
        attemptStatus: linkedAttempt?.status ?? null,
        attemptAmountMinor: attemptAmountIsUsable ? linkedAttempt!.amountMinor! : null,
        attemptCurrency: linkedAttempt?.currency ?? null,
        basketId: row.basketId ?? null,
        transactionId: row.transactionId,
        state: row.state === "conflict" ? "conflict" as const : "needs_review" as const,
        currency: row.currency,
        reportedAmount: row.reportedAmount,
        transactionAmount: row.transactionAmount ?? null,
        errorCode: row.errorCode,
        qrType: row.qrType ?? null,
        amountBinding: row.amountBinding,
        amountMatchesQuote: quoteIsReliable && linkedIntent
          ? row.currency === linkedIntent.quote.currency && parsedReportedMinor !== null
            ? parsedReportedMinor === linkedIntent.quote.amountMinor
            : false
          : null,
        issueCodes: row.issueCodes,
        hasValidationData: row.validationData !== undefined,
        deliveryCount: row.deliveryCount,
        conflictCount: row.conflictCount,
        firstReceivedAt: row.firstReceivedAt,
        lastReceivedAt: row.lastReceivedAt,
        ownerDisplayName: linkedAttempt ? owner?.fullName || owner?.username || "Unknown user" : "Unknown user",
      };
    }));

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_transaction",
      module: "payments",
      status: "success",
      metadataSafe: { provider: "payfast", evidenceQueue: true, state, count: page.length },
    });
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

const paymentRefundAdminRow = v.object({
  id: v.id("paymentRefunds"),
  userId: v.id("users"),
  ownerDisplayName: v.string(),
  kind: v.union(v.literal("internal_wallet"), v.literal("provider_original_instrument")),
  status: v.union(v.literal("requested"), v.literal("approved"), v.literal("submitted"),
    v.literal("pending_confirmation"), v.literal("completed"), v.literal("failed"),
    v.literal("unknown"), v.literal("needs_review"), v.literal("disputed"), v.literal("unresolved")),
  currency: v.literal("PKR"), amountMinor: v.number(), refundKey: v.string(),
  originalWalletTransactionId: v.id("walletTransactions"), refundWalletTransactionId: v.union(v.id("walletTransactions"), v.null()),
  originalPaymentReceiptId: v.union(v.id("paymentReceipts"), v.null()),
  originalType: v.union(v.literal("deposit"), v.literal("withdrawal"), v.literal("booking_payment"), v.literal("refund"), v.literal("hold"), v.literal("hold_release"), v.literal("hold_capture"), v.null()),
  originalReference: v.union(v.string(), v.null()), provider: v.union(v.literal("easypaisa"), v.literal("mock"), v.literal("payfast"), v.null()),
  environment: v.union(v.literal("sandbox"), v.literal("production"), v.literal("legacy"), v.null()),
  providerReference: v.union(v.string(), v.null()), evidenceSource: v.union(v.string(), v.null()),
  evidenceReference: v.union(v.string(), v.null()), reason: v.union(v.string(), v.null()),
  requestedBy: v.union(v.id("users"), v.null()), reviewedBy: v.union(v.id("users"), v.null()),
  requestedAt: v.union(v.number(), v.null()), reviewedAt: v.union(v.number(), v.null()), completedAt: v.union(v.number(), v.null()),
  createdAt: v.number(),
});

/** Bounded, audited refund ledger visibility. It does not execute provider refunds. */
export const listPaymentRefundsPage = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(v.literal("requested"), v.literal("approved"), v.literal("submitted"),
      v.literal("pending_confirmation"), v.literal("completed"), v.literal("failed"),
      v.literal("unknown"), v.literal("needs_review"), v.literal("disputed"), v.literal("unresolved"))),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  returns: v.object({ page: v.array(paymentRefundAdminRow), isDone: v.boolean(), continueCursor: v.union(v.string(), v.null()) }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const pagination = args.paginationOpts ?? { numItems: 50, cursor: null };
    const opts = { ...pagination, numItems: Math.min(50, Math.max(1, Math.floor(pagination.numItems))) };
    const query = args.status
      ? ctx.db.query("paymentRefunds").withIndex("by_status_and_createdAt", (q) => q.eq("status", args.status!))
      : ctx.db.query("paymentRefunds").withIndex("by_createdAt");
    const result = await query.order("desc").paginate(opts);
    const page = await Promise.all(result.page.map(async (refund) => {
      const [owner, original, refundLedger, reviewer, requester] = await Promise.all([
        ctx.db.get(refund.userId), ctx.db.get(refund.originalWalletTransactionId),
        refund.refundWalletTransactionId ? ctx.db.get(refund.refundWalletTransactionId) : Promise.resolve(null),
        refund.reviewedBy ? ctx.db.get(refund.reviewedBy) : Promise.resolve(null),
        refund.requestedBy ? ctx.db.get(refund.requestedBy) : Promise.resolve(null),
      ]);
      if (!original || original.userId !== refund.userId || checkedMinorUnits(original.amount) < refund.amountMinor) {
        throw new Error("Refund register linkage requires financial review.");
      }
      const refundLink = refundLedger?.metadata;
      const refundLinksOriginal = refundLink?.originalTransactionId === String(original._id)
        || (typeof original.reference === "string" && refundLink?.originalReference === original.reference)
        || (typeof original.reference === "string" && refundLink?.originalCaptureReference === original.reference);
      let providerRefundEvidenceVerified = false;
      if (refund.kind === "provider_original_instrument" && refund.originalPaymentReceiptId) {
        const [receipt, reviews] = await Promise.all([
          ctx.db.get(refund.originalPaymentReceiptId),
          ctx.db.query("payfastRefundReviews").withIndex("by_refundId_and_createdAt", (q) => q.eq("refundId", refund._id)).order("desc").take(2),
        ]);
        const latest = reviews[0] ?? null;
        if (!receipt || receipt.provider !== "payfast" || receipt.environment !== "production" || receipt.userId !== refund.userId
          || receipt.walletTransactionId !== original._id || !latest || latest.receiptId !== receipt._id
          || latest.providerRefundReference !== refund.providerReference || latest.amountMinor !== refund.amountMinor
          || latest.status !== refund.status || latest.evidenceReference !== refund.evidenceReference
          || latest.evidenceSource !== "payfast_merchant_portal") {
          throw new Error("Merchant Portal refund evidence linkage requires financial review.");
        }
        providerRefundEvidenceVerified = true;
      }
      if (refund.status === "completed" && refund.kind === "internal_wallet" && (!refundLedger || refundLedger.userId !== refund.userId
        || refundLedger.type !== "refund" || refundLedger.status !== "completed"
        || checkedMinorUnits(refundLedger.amount) !== refund.amountMinor || !refundLinksOriginal)) {
        throw new Error("Completed wallet refund ledger linkage requires financial review.");
      }
      if (refund.status === "completed" && refund.kind === "provider_original_instrument" && !providerRefundEvidenceVerified) {
        throw new Error("Completed provider refund requires current Merchant Portal confirmation.");
      }
      return {
        id: refund._id, userId: refund.userId, ownerDisplayName: owner?.fullName || owner?.username || "Unknown user",
        kind: refund.kind, status: refund.status, currency: refund.currency, amountMinor: refund.amountMinor,
        refundKey: refund.refundKey, originalWalletTransactionId: refund.originalWalletTransactionId,
        refundWalletTransactionId: refund.refundWalletTransactionId ?? null, originalType: original.type,
        originalPaymentReceiptId: refund.originalPaymentReceiptId ?? null,
        originalReference: original.reference ?? null,
        provider: refund.provider ?? (typeof original.metadata?.provider === "string"
          && ["easypaisa", "mock", "payfast"].includes(original.metadata.provider) ? original.metadata.provider as "easypaisa" | "mock" | "payfast" : null),
        environment: refund.environment ?? null, providerReference: refund.providerReference ?? null,
        evidenceSource: refund.evidenceSource ?? null, evidenceReference: refund.evidenceReference ?? null,
        reason: refund.reason ?? null, requestedBy: refund.requestedBy ?? null, reviewedBy: refund.reviewedBy ?? null,
        requestedAt: refund.requestedAt ?? null, reviewedAt: refund.reviewedAt ?? null,
        completedAt: refund.completedAt ?? null, createdAt: refund.createdAt,
      };
    }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_payment_refunds", module: "payments", status: "success",
      metadataSafe: { status: args.status ?? "all", count: page.length },
    });
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

const payfastRefundStatusValidator = v.union(v.literal("pending_confirmation"), v.literal("completed"),
  v.literal("failed"), v.literal("unknown"), v.literal("needs_review"), v.literal("disputed"), v.literal("unresolved"));

/** Records a Super Admin's manual check of refund state in the PayFast Merchant Portal. */
export const recordPayFastProductionRefundEvidence = mutation({
  args: { sessionToken: v.string(), receiptId: v.id("paymentReceipts"), providerRefundReference: v.string(),
    amountMinor: v.number(), status: payfastRefundStatusValidator, evidenceReference: v.string(), evidenceCheckedAt: v.number() },
  returns: v.object({ refundId: v.id("paymentRefunds"), status: payfastRefundStatusValidator, alreadyRecorded: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const now = Date.now();
    const reference = args.providerRefundReference.trim();
    const evidenceReference = args.evidenceReference.trim();
    if (!/^[A-Za-z0-9._:/-]{3,128}$/.test(reference) || !/^[A-Za-z0-9._:/-]{3,128}$/.test(evidenceReference)
      || !Number.isSafeInteger(args.amountMinor) || args.amountMinor <= 0
      || !Number.isSafeInteger(args.evidenceCheckedAt) || args.evidenceCheckedAt > now || args.evidenceCheckedAt < now - 30 * 24 * 60 * 60 * 1000) {
      throw new Error("PayFast refund evidence is invalid or stale.");
    }
    const receipt = await ctx.db.get(args.receiptId);
    const original = receipt?.walletTransactionId ? await ctx.db.get(receipt.walletTransactionId) : null;
    const intent = receipt ? await ctx.db.get(receipt.intentId) : null;
    const attempt = receipt ? await ctx.db.get(receipt.attemptId) : null;
    const review = receipt && receipt.provider === "payfast" && receipt.environment === "production"
      ? await ctx.db.get(receipt.reconciliationEvidenceId) : null;
    if (!receipt || receipt.provider !== "payfast" || receipt.environment !== "production" || receipt.merchantId !== "795495"
      || receipt.applicationState !== "applied" || !original || original.userId !== receipt.userId || original.status !== "completed"
      || !intent || intent.environment !== "production" || intent.userId !== receipt.userId
      || !attempt || attempt.environment !== "production" || attempt.provider !== "payfast" || attempt.userId !== receipt.userId
      || !review || review.attemptId !== attempt._id || review.intentId !== intent._id
      || review.transactionId !== receipt.providerTransactionId || review.amountMinor !== receipt.amountMinor
      || !Number.isSafeInteger(receipt.amountMinor) || receipt.amountMinor <= 0) {
      throw new Error("Original PayFast receipt and ledger evidence require financial review.");
    }
    const duplicateRefs = await ctx.db.query("paymentRefunds").withIndex("by_provider_and_providerReference", (q) =>
      q.eq("provider", "payfast").eq("providerReference", reference)).take(2);
    if (duplicateRefs.length > 1) throw new Error("Provider refund reference is ambiguous.");
    const byOriginal = await ctx.db.query("paymentRefunds")
      .withIndex("by_originalWalletTransactionId", (q) => q.eq("originalWalletTransactionId", original._id)).take(513);
    if (byOriginal.length > 512) throw new Error("Original payment refund history requires financial review.");
    const prior = duplicateRefs[0];
    if (prior && (prior.originalPaymentReceiptId !== receipt._id || prior.amountMinor !== args.amountMinor
      || prior.kind !== "provider_original_instrument" || prior.userId !== receipt.userId)) {
      throw new Error("PayFast refund reference conflicts with existing financial evidence.");
    }
    const capacityUsed = byOriginal.filter((row) => row._id !== prior?._id && row.status !== "failed")
      .reduce((sum, row) => sum + row.amountMinor, 0);
    const nextCapacityUsed = capacityUsed + (args.status === "failed" ? 0 : args.amountMinor);
    if (!Number.isSafeInteger(nextCapacityUsed) || nextCapacityUsed > receipt.amountMinor) {
      throw new Error("Cumulative refunds exceed the verified original receipt amount.");
    }
    const refundId = prior?._id ?? await ctx.db.insert("paymentRefunds", {
      refundKey: `payfast:${String(receipt._id)}:${reference}`, kind: "provider_original_instrument", status: args.status,
      userId: receipt.userId, currency: "PKR", amountMinor: args.amountMinor, originalWalletTransactionId: original._id,
      originalPaymentReceiptId: receipt._id, provider: "payfast", environment: "production", providerReference: reference,
      evidenceSource: "payfast_merchant_portal", evidenceReference, requestedBy: admin.profile._id,
      reviewedBy: admin.profile._id, requestedAt: now, reviewedAt: now,
      completedAt: args.status === "completed" ? now : undefined, createdAt: now, updatedAt: now,
    });
    if (prior) await ctx.db.patch(prior._id, { status: args.status, evidenceSource: "payfast_merchant_portal",
      evidenceReference, reviewedBy: admin.profile._id, reviewedAt: now, completedAt: args.status === "completed" ? now : undefined, updatedAt: now });
    const reviewId = await ctx.db.insert("payfastRefundReviews", { refundId, receiptId: receipt._id, reviewerId: admin.profile._id,
      merchantId: "795495", providerTransactionId: receipt.providerTransactionId, providerRefundReference: reference,
      amountMinor: args.amountMinor, status: args.status, evidenceSource: "payfast_merchant_portal",
      evidenceReference, evidenceCheckedAt: args.evidenceCheckedAt, createdAt: now });
    await insertSuperAdminAuditLog(ctx, admin, { action: "record_payfast_refund_evidence", module: "payments",
      targetType: "paymentRefund", targetId: String(refundId), status: "success", reason: "Manual Merchant Portal refund evidence recorded.",
      metadataSafe: { receiptId: String(receipt._id), refundReference: reference, amountMinor: args.amountMinor,
        refundStatus: args.status, evidenceReference, reviewId: String(reviewId) } });
    return { refundId, status: args.status, alreadyRecorded: Boolean(prior) };
  },
});

const settlementStatusValidator = v.union(v.literal("pending"), v.literal("reconciled"), v.literal("disputed"), v.literal("unresolved"));

/** Links Portal batch totals to the exact applied receipts and reviewed refunds included in that batch. */
export const recordPayFastSettlementEvidence = mutation({
  args: { sessionToken: v.string(), settlementReference: v.string(), settlementDate: v.number(),
    paymentReceiptIds: v.array(v.id("paymentReceipts")), paymentRefundIds: v.array(v.id("paymentRefunds")),
    grossMinor: v.number(), refundedMinor: v.number(), feeMinor: v.number(), taxMinor: v.number(), adjustmentMinor: v.number(), netMinor: v.number(),
    bankReference: v.optional(v.string()), status: settlementStatusValidator, evidenceReference: v.string(), evidenceCheckedAt: v.number() },
  returns: v.object({ settlementId: v.id("payfastSettlementEvidence"), status: settlementStatusValidator,
    discrepancyCodes: v.array(v.string()), alreadyRecorded: v.boolean() }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const now = Date.now();
    const reference = args.settlementReference.trim();
    const evidenceReference = args.evidenceReference.trim();
    const safeRef = /^[A-Za-z0-9._:/-]{3,128}$/;
    if (!safeRef.test(reference) || !safeRef.test(evidenceReference)
      || (args.bankReference !== undefined && !safeRef.test(args.bankReference.trim()))
      || !Number.isSafeInteger(args.settlementDate) || args.settlementDate <= 0 || args.settlementDate > now + 86400000
      || !Number.isSafeInteger(args.evidenceCheckedAt) || args.evidenceCheckedAt > now || args.evidenceCheckedAt < now - 30 * 86400000
      || args.paymentReceiptIds.length < 1 || args.paymentReceiptIds.length > 100 || args.paymentRefundIds.length > 100
      || new Set(args.paymentReceiptIds.map(String)).size !== args.paymentReceiptIds.length
      || new Set(args.paymentRefundIds.map(String)).size !== args.paymentRefundIds.length
      || ![args.grossMinor, args.refundedMinor, args.feeMinor, args.taxMinor, args.netMinor].every((n) => Number.isSafeInteger(n) && n >= 0)
      || !Number.isSafeInteger(args.adjustmentMinor)) {
      throw new Error("Merchant settlement evidence is invalid.");
    }
    const existingByRef = await ctx.db.query("payfastSettlementEvidence").withIndex("by_settlementReference", (q) => q.eq("settlementReference", reference)).take(2);
    if (existingByRef.length > 1) throw new Error("Merchant settlement reference is ambiguous.");
    const existing = existingByRef[0];
    if (existing && (existing.grossMinor !== args.grossMinor || existing.refundedMinor !== args.refundedMinor
      || existing.feeMinor !== args.feeMinor || existing.taxMinor !== args.taxMinor || existing.adjustmentMinor !== args.adjustmentMinor
      || existing.netMinor !== args.netMinor || existing.bankReference !== args.bankReference?.trim()
      || String(existing.paymentReceiptIds) !== String(args.paymentReceiptIds)
      || String(existing.paymentRefundIds) !== String(args.paymentRefundIds))) {
      throw new Error("Merchant settlement reference conflicts with existing reviewed evidence.");
    }
    const allSettlements = await ctx.db.query("payfastSettlementEvidence").withIndex("by_settlementDate").take(501);
    if (allSettlements.length > 500) throw new Error("Settlement allocation history requires bounded financial review.");
    if (args.paymentReceiptIds.some((id) => allSettlements.some((row) => row._id !== existing?._id && row.paymentReceiptIds.some((other) => other === id)))
      || args.paymentRefundIds.some((id) => allSettlements.some((row) => row._id !== existing?._id && row.paymentRefundIds.some((other) => other === id)))) {
      throw new Error("A receipt or refund is already allocated to another settlement batch.");
    }
    let actualGross = 0;
    for (const id of args.paymentReceiptIds) {
      const receipt = await ctx.db.get(id);
      const review = receipt?.provider === "payfast" && receipt.environment === "production"
        ? await ctx.db.get(receipt.reconciliationEvidenceId) : null;
      if (!receipt || receipt.provider !== "payfast" || receipt.environment !== "production" || receipt.merchantId !== "795495"
        || receipt.applicationState !== "applied" || !receipt.walletTransactionId || !review
        || review.attemptId !== receipt.attemptId || review.intentId !== receipt.intentId
        || review.transactionId !== receipt.providerTransactionId || review.amountMinor !== receipt.amountMinor) {
        throw new Error("Settlement includes a receipt without verified Portal and ledger evidence.");
      }
      actualGross += receipt.amountMinor;
      if (!Number.isSafeInteger(actualGross)) throw new Error("Settlement receipt total exceeds safe PKR precision.");
    }
    let actualRefunded = 0;
    let refundSetComplete = true;
    for (const id of args.paymentRefundIds) {
      const refund = await ctx.db.get(id);
      if (!refund || refund.kind !== "provider_original_instrument" || refund.provider !== "payfast" || refund.environment !== "production"
        || !refund.originalPaymentReceiptId || !args.paymentReceiptIds.includes(refund.originalPaymentReceiptId)) {
        throw new Error("Settlement includes a refund unrelated to its verified receipts.");
      }
      if (refund.status === "completed") {
        actualRefunded += refund.amountMinor;
        if (!Number.isSafeInteger(actualRefunded)) throw new Error("Settlement refund total exceeds safe PKR precision.");
      }
      else refundSetComplete = false;
    }
    const discrepancies: string[] = [];
    if (actualGross !== args.grossMinor) discrepancies.push("GROSS_RECEIPTS_MISMATCH");
    if (refundSetComplete && actualRefunded !== args.refundedMinor) discrepancies.push("REFUNDS_MISMATCH");
    if (!refundSetComplete) discrepancies.push("REFUND_CONFIRMATION_PENDING");
    if (args.grossMinor - args.refundedMinor - args.feeMinor - args.taxMinor + args.adjustmentMinor !== args.netMinor) discrepancies.push("NET_ARITHMETIC_MISMATCH");
    let status = args.status;
    if (discrepancies.some((code) => code.endsWith("MISMATCH"))) status = "disputed";
    if (discrepancies.includes("REFUND_CONFIRMATION_PENDING") && status === "reconciled") status = "unresolved";
    if (status === "reconciled" && discrepancies.length) status = "disputed";
    const settlementKey = JSON.stringify(["payfast", "production", reference]);
    const payload = { settlementKey, merchantId: "795495" as const, environment: "production" as const,
      settlementReference: reference, settlementDate: args.settlementDate, currency: "PKR" as const,
      paymentReceiptIds: args.paymentReceiptIds, paymentRefundIds: args.paymentRefundIds,
      grossMinor: args.grossMinor, refundedMinor: args.refundedMinor, feeMinor: args.feeMinor, taxMinor: args.taxMinor,
      adjustmentMinor: args.adjustmentMinor, netMinor: args.netMinor, bankReference: args.bankReference?.trim(),
      status, evidenceReference, evidenceCheckedAt: args.evidenceCheckedAt, reviewerId: admin.profile._id,
      discrepancyCodes: discrepancies, updatedAt: now };
    const settlementId = existing ? existing._id : await ctx.db.insert("payfastSettlementEvidence", { ...payload, createdAt: now });
    if (existing) await ctx.db.patch(existing._id, payload);
    await insertSuperAdminAuditLog(ctx, admin, { action: "record_payfast_settlement_evidence", module: "payments",
      targetType: "payfastSettlement", targetId: String(settlementId), status: "success",
      reason: "Manual Merchant Portal settlement evidence recorded and linked to receipt/refund records.",
      metadataSafe: { settlementReference: reference, status, grossMinor: args.grossMinor, refundedMinor: args.refundedMinor,
        feeMinor: args.feeMinor, taxMinor: args.taxMinor, adjustmentMinor: args.adjustmentMinor, netMinor: args.netMinor,
        receiptCount: args.paymentReceiptIds.length, refundCount: args.paymentRefundIds.length,
        evidenceReference, discrepancyCodes: discrepancies } });
    return { settlementId, status, discrepancyCodes: discrepancies, alreadyRecorded: Boolean(existing) };
  },
});

export const listPayFastSettlementEvidencePage = mutation({
  args: { sessionToken: v.string(), paginationOpts: v.optional(paginationOptsValidator), status: v.optional(settlementStatusValidator) },
  returns: v.object({ page: v.array(v.object({ id: v.id("payfastSettlementEvidence"), settlementReference: v.string(),
    settlementDate: v.number(), paymentReceiptIds: v.array(v.id("paymentReceipts")), paymentRefundIds: v.array(v.id("paymentRefunds")),
    grossMinor: v.number(), refundedMinor: v.number(), feeMinor: v.number(), taxMinor: v.number(), adjustmentMinor: v.number(), netMinor: v.number(),
    bankReference: v.union(v.string(), v.null()), status: settlementStatusValidator, evidenceReference: v.string(),
    evidenceCheckedAt: v.number(), discrepancyCodes: v.array(v.string()), createdAt: v.number() })),
    isDone: v.boolean(), continueCursor: v.union(v.string(), v.null()) }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const pagination = args.paginationOpts ?? { numItems: 50, cursor: null };
    const options = { ...pagination, numItems: Math.min(50, Math.max(1, Math.floor(pagination.numItems))) };
    const query = args.status
      ? ctx.db.query("payfastSettlementEvidence").withIndex("by_status_and_settlementDate", (q) => q.eq("status", args.status!))
      : ctx.db.query("payfastSettlementEvidence").withIndex("by_settlementDate");
    const result = await query.order("desc").paginate(options);
    await insertSuperAdminAuditLog(ctx, admin, { action: "view_payfast_settlement_evidence", module: "payments", status: "success",
      metadataSafe: { status: args.status ?? "all", count: result.page.length } });
    return { isDone: result.isDone, continueCursor: result.continueCursor, page: result.page.map((row) => ({ id: row._id, settlementReference: row.settlementReference,
      settlementDate: row.settlementDate, paymentReceiptIds: row.paymentReceiptIds, paymentRefundIds: row.paymentRefundIds,
      grossMinor: row.grossMinor, refundedMinor: row.refundedMinor, feeMinor: row.feeMinor, taxMinor: row.taxMinor,
      adjustmentMinor: row.adjustmentMinor, netMinor: row.netMinor, bankReference: row.bankReference ?? null,
      status: row.status, evidenceReference: row.evidenceReference, evidenceCheckedAt: row.evidenceCheckedAt,
      discrepancyCodes: row.discrepancyCodes, createdAt: row.createdAt })) };
  },
});

const payFastAdminPaymentRow = v.object({
  id: v.id("paymentTransactions"), userId: v.id("users"), ownerDisplayName: v.string(),
  provider: v.literal("payfast"), environment: v.union(v.literal("sandbox"), v.literal("production"), v.null()),
  merchantId: v.union(v.literal("102"), v.literal("14833"), v.literal("795495"), v.null()), basketId: v.string(),
  purpose: v.union(v.literal("wallet_topup"), v.literal("booking_intent"), v.literal("team_challenge_hold"), v.literal("legacy_unlinked")),
  amountMinor: v.union(v.number(), v.null()), currency: v.string(), attemptStatus: v.string(),
  tokenRequestState: v.union(v.literal("requesting"), v.literal("issued"), v.literal("unknown"), v.null()),
  receiptId: v.union(v.id("paymentReceipts"), v.null()), receiptOutcome: v.union(v.literal("paid"), v.null()),
  verification: v.union(v.literal("synthetic"), v.literal("payfast_ipn"), v.null()),
  applicationState: v.union(v.literal("pending"), v.literal("review"), v.literal("applied"), v.null()),
  fulfillmentState: v.union(v.literal("pending"), v.literal("fulfilled"), v.literal("wallet_credit_only"), v.literal("review"), v.null()),
  providerReference: v.union(v.string(), v.null()), walletTransactionId: v.union(v.id("walletTransactions"), v.null()),
  walletLedgerRecords: v.array(v.object({ id: v.id("walletTransactions"), type: v.string(), amountMinor: v.union(v.number(), v.null()), status: v.string(), reference: v.union(v.string(), v.null()) })),
  callbackEvidence: v.array(v.object({ id: v.id("payfastIpnInbox"), state: v.string(), transactionId: v.string(), issueCodes: v.array(v.string()), receivedAt: v.number() })),
  createdAt: v.number(), updatedAt: v.number(),
});

/** Read-only bounded PayFast attempt/receipt/ledger reconciliation projection. */
export const listPayFastPaymentsPage = mutation({
  args: { sessionToken: v.string(), paginationOpts: v.optional(paginationOptsValidator) },
  returns: v.object({ page: v.array(payFastAdminPaymentRow), isDone: v.boolean(), continueCursor: v.union(v.string(), v.null()) }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const pagination = args.paginationOpts ?? { numItems: 50, cursor: null };
    const result = await ctx.db.query("paymentTransactions")
      .withIndex("by_provider_and_createdAt", (q) => q.eq("provider", "payfast"))
      .order("desc")
      .paginate({ ...pagination, numItems: Math.min(50, Math.max(1, Math.floor(pagination.numItems))) });
    const page = await Promise.all(result.page.map(async (attempt) => {
      const [owner, intent, receipts, inboxRows] = await Promise.all([
        ctx.db.get(attempt.userId),
        attempt.paymentIntentId ? ctx.db.get(attempt.paymentIntentId) : Promise.resolve(null),
        ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2),
        ctx.db.query("payfastIpnInbox").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).order("desc").take(3),
      ]);
      if (attempt.provider !== "payfast" || receipts.length > 1) throw new Error("PayFast payment identity requires financial review.");
      const receipt = receipts[0] ?? null;
      if (receipt && (receipt.userId !== attempt.userId || receipt.attemptId !== attempt._id
        || receipt.provider !== "payfast" || receipt.environment !== attempt.environment
        || receipt.intentId !== attempt.paymentIntentId || attempt.receiptId !== receipt._id
        || receipt.amountMinor !== attempt.amountMinor || receipt.currency !== attempt.currency
        || (receipt.provider === "payfast" && (receipt.merchantId !== attempt.payfastMerchantId
          || receipt.basketId !== attempt.orderRefNum || receipt.providerTransactionId !== attempt.providerReference)))) {
        throw new Error("PayFast receipt linkage requires financial review.");
      }
      const linkedIds = new Set<string>();
      const ledgerRows = [];
      const receiptLedgerCandidates = receipt ? await ctx.db.query("walletTransactions")
        .withIndex("by_metadata_paymentReceiptId", (q) => q.eq("metadata.paymentReceiptId", String(receipt._id))).take(11) : [];
      if (receiptLedgerCandidates.length > 10) throw new Error("PayFast receipt has duplicate linked ledger rows; financial review required.");
      const candidateIds = [receipt?.walletTransactionId, ...receiptLedgerCandidates.map((row) => row._id)]
        .filter((id): id is Id<"walletTransactions"> => id !== undefined);
      for (const ledgerId of candidateIds) {
        if (linkedIds.has(String(ledgerId))) continue;
        linkedIds.add(String(ledgerId));
        const ledger = await ctx.db.get(ledgerId);
        if (!ledger || ledger.userId !== attempt.userId || checkedMinorUnits(ledger.amount) < 0) throw new Error("PayFast linked ledger requires financial review.");
        ledgerRows.push({ id: ledger._id, type: ledger.type, amountMinor: checkedMinorUnits(ledger.amount), status: ledger.status, reference: ledger.reference ?? null });
      }
      return {
        id: attempt._id, userId: attempt.userId, ownerDisplayName: owner?.fullName || owner?.username || "Unknown user",
        provider: "payfast" as const, environment: attempt.environment === "sandbox" || attempt.environment === "production" ? attempt.environment : null,
        merchantId: attempt.payfastMerchantId ?? null, basketId: attempt.orderRefNum,
        purpose: intent?.purpose.kind ?? "legacy_unlinked" as const,
        amountMinor: Number.isSafeInteger(attempt.amountMinor) ? attempt.amountMinor! : null,
        currency: attempt.currency, attemptStatus: attempt.status, tokenRequestState: attempt.payfastTokenRequestState ?? null,
        receiptId: receipt?._id ?? null, receiptOutcome: receipt?.outcome ?? null, verification: receipt?.verification ?? null,
        applicationState: receipt?.applicationState ?? null, fulfillmentState: receipt && "fulfillmentState" in receipt ? receipt.fulfillmentState ?? null : null,
        providerReference: attempt.providerReference ?? null, walletTransactionId: receipt?.walletTransactionId ?? null,
        walletLedgerRecords: ledgerRows,
        callbackEvidence: inboxRows.map((row) => ({ id: row._id, state: row.state, transactionId: row.transactionId,
          issueCodes: row.issueCodes.slice(0, 20), receivedAt: row.lastReceivedAt })),
        createdAt: attempt.createdAt, updatedAt: attempt.updatedAt,
      };
    }));
    await insertSuperAdminAuditLog(ctx, admin, { action: "view_payfast_reconciliation", module: "payments", status: "success", metadataSafe: { count: page.length } });
    return { page, isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

/** Resolve one successful production callback only after the official Merchant Portal row is matched. */
export const reconcilePayFastProductionPayment = mutation({
  args: { sessionToken: v.string(), inboxId: v.id("payfastIpnInbox"), merchantId: v.literal("795495"),
    basketId: v.string(), transactionId: v.string(), amountMinor: v.number(), currency: v.literal("PKR"),
    evidenceReference: v.string(), evidenceCheckedAt: v.number() },
  returns: v.object({ receiptId: v.id("paymentReceipts"), applicationState: v.literal("pending") }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const inbox = await ctx.db.get(args.inboxId);
    const now = Date.now();
    if (!inbox || inbox.environment !== "production" || inbox.merchantId !== "795495"
      || inbox.state !== "needs_review" || inbox.errorCode !== "000" && inbox.errorCode !== "00"
      || inbox.conflictCount !== 0 || inbox.conflictingTransactionId !== undefined
      || inbox.conflictingFingerprint !== undefined || !inbox.attemptId || !inbox.intentId || !inbox.userId
      || inbox.amountBinding !== "common_hash_only" && inbox.amountBinding !== "static_qr"
      || !/^[A-Za-z0-9._:/-]{3,128}$/.test(args.evidenceReference)
      || !Number.isSafeInteger(args.evidenceCheckedAt) || args.evidenceCheckedAt > now || args.evidenceCheckedAt < now - 30 * 24 * 60 * 60 * 1000) {
      throw new Error("Production payment evidence is not eligible for Merchant Portal reconciliation.");
    }
    const [attempt, intent, pilotAttempt, existingReceipts, existingReviews, sameTx] = await Promise.all([
      ctx.db.get(inbox.attemptId), ctx.db.get(inbox.intentId),
      inbox.pilotAttemptId ? ctx.db.get(inbox.pilotAttemptId) : null,
      ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", inbox.attemptId!)).take(2),
      ctx.db.query("payfastFinancialReviews").withIndex("by_attemptId", (q) => q.eq("attemptId", inbox.attemptId!)).take(2),
      ctx.db.query("payfastIpnInbox").withIndex("by_transactionId", (q) => q.eq("transactionId", args.transactionId)).take(3),
    ]);
    const reportedMinor = Number(inbox.reportedAmount);
    const callbackAmountMinor = Number.isFinite(reportedMinor) ? Math.round(reportedMinor * 100) : NaN;
    if (!attempt || !intent || attempt.provider !== "payfast" || attempt.environment !== "production"
      || attempt.payfastMerchantId !== args.merchantId || attempt.paymentIntentId !== intent._id || intent.environment !== "production"
      || !pilotAttempt || pilotAttempt.paymentAttemptId !== attempt._id || pilotAttempt.intentId !== intent._id
      || pilotAttempt.providerAttemptId !== attempt.orderRefNum || pilotAttempt.payerUserId !== attempt.userId
      || pilotAttempt.amountMinor !== args.amountMinor || pilotAttempt.state !== "needs_review"
      || attempt.userId !== intent.userId || inbox.userId !== attempt.userId || inbox.basketId !== attempt.orderRefNum
      || inbox.transactionId !== args.transactionId || args.basketId !== attempt.orderRefNum
      || attempt.providerReference !== args.transactionId || attempt.status !== "pending"
      || intent.quote.currency !== args.currency || intent.quote.amountMinor !== args.amountMinor
      || attempt.amountMinor !== args.amountMinor || attempt.currency !== args.currency
      || !Number.isSafeInteger(args.amountMinor) || args.amountMinor <= 0
      || inbox.currency !== args.currency || callbackAmountMinor !== args.amountMinor
      || (inbox.transactionAmount !== undefined && Math.round(Number(inbox.transactionAmount) * 100) !== args.amountMinor)
      || inbox.amountMatchesQuote !== true || existingReceipts.length !== 0 || existingReviews.length !== 0
      || sameTx.length !== 1 || sameTx[0]._id !== inbox._id || sameTx[0].basketId !== attempt.orderRefNum) {
      throw new Error("Merchant Portal evidence does not match the immutable PayFast payment identity and quote.");
    }
    const reviewId = await ctx.db.insert("payfastFinancialReviews", { attemptId: attempt._id, intentId: intent._id,
      inboxId: inbox._id, reviewerId: admin.profile._id, merchantId: "795495", basketId: attempt.orderRefNum,
      transactionId: args.transactionId, amountMinor: args.amountMinor, currency: "PKR",
      evidenceReference: args.evidenceReference, evidenceCheckedAt: args.evidenceCheckedAt, createdAt: now });
    const receiptId = await ctx.db.insert("paymentReceipts", { intentId: intent._id, attemptId: attempt._id, userId: attempt.userId,
      provider: "payfast", environment: "production", scope: "payfast_merchant_portal_review_v1", reference: attempt.orderRefNum,
      verification: "payfast_ipn", outcome: "paid", merchantId: "795495", basketId: attempt.orderRefNum,
      providerTransactionId: args.transactionId, transactionIdProvenance: "merchant_portal_transaction_detail",
      amountVerificationBasis: "merchant_portal_transaction_detail", currency: "PKR", amountMinor: args.amountMinor,
      verificationEvidenceId: inbox._id, reconciliationEvidenceId: reviewId, applicationState: "pending", createdAt: now, verifiedAt: now });
    await ctx.db.patch(inbox._id, { state: "verified", issueCodes: [...new Set([...inbox.issueCodes, "MERCHANT_PORTAL_EVIDENCE_VERIFIED"])], lastReceivedAt: now });
    await ctx.db.patch(attempt._id, { status: "paid", receiptId, updatedAt: now });
    await ctx.db.patch(pilotAttempt._id, { state: "paid", providerTransactionId: args.transactionId, updatedAt: now });
    await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
      actorKind: "payfast_adapter", kind: "payfast_ipn_verified", environment: "production", createdAt: now });
    await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
      actorKind: "payfast_adapter", kind: "receipt_recorded", environment: "production", createdAt: now });
    await insertSuperAdminAuditLog(ctx, admin, { action: "reconcile_payfast_production_payment", module: "payments",
      targetType: "paymentReceipt", targetId: String(receiptId), status: "success",
      reason: "Merchant Portal transaction detail matched to authenticated callback and immutable quote.",
      metadataSafe: { merchantId: "795495", basketId: attempt.orderRefNum, transactionId: args.transactionId,
        amountMinor: args.amountMinor, currency: "PKR", evidenceReference: args.evidenceReference, inboxId: String(inbox._id) } });
    await ctx.scheduler.runAfter(0, internal.payments.applyPayFastProductionReceipt, { receiptId });
    return { receiptId, applicationState: "pending" as const };
  },
});

export const listZones = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("pending-review"),
        v.literal("approved_pending_migration"),
        v.literal("active"),
        v.literal("rejected"),
        v.literal("suspended")
      )
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("zones")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("zones").withIndex("by_updatedAt").order("desc").take(limit);

    return docs
      .map((zone) => ({
        id: zone._id,
        ...zone,
      }));
  },
})

export const listZonesAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("pending-review"),
        v.literal("approved_pending_migration"),
        v.literal("active"),
        v.literal("rejected"),
        v.literal("suspended")
      )
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("zones")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("zones").withIndex("by_updatedAt").order("desc").take(limit);

    const result = docs
      .map((zone) => ({
        id: zone._id,
        ...zone,
      }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_zone",
      module: "zones",
      status: "success",
      metadataSafe: { status: args.status || "all", count: result.length },
    });
    return result;
  },
});

export const listZonesPage = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("pending-review"),
        v.literal("approved_pending_migration"),
        v.literal("active"),
        v.literal("rejected"),
        v.literal("suspended")
      )
    ),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = args.status
      ? await ctx.db
          .query("zones")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(takeLimit)
      : await ctx.db.query("zones").withIndex("by_updatedAt").order("desc").take(takeLimit);
    const page = docs.slice(offset, offset + limit).map((zone) => ({
      id: zone._id,
      ...zone,
    }));
    const nextOffset = offset + page.length;
    return {
      page,
      isDone: docs.length < takeLimit || page.length < limit,
      continueCursor: docs.length < takeLimit || page.length < limit ? null : String(nextOffset),
      total: docs.length,
    };
  },
})

export const listZonesPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(
        v.literal("pending-review"),
        v.literal("approved_pending_migration"),
        v.literal("active"),
        v.literal("rejected"),
        v.literal("suspended")
      )
    ),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = args.status
      ? await ctx.db
          .query("zones")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(takeLimit)
      : await ctx.db.query("zones").withIndex("by_updatedAt").order("desc").take(takeLimit);
    const page = docs.slice(offset, offset + limit).map((zone) => ({
      id: zone._id,
      ...zone,
    }));
    const nextOffset = offset + page.length;
    const result = {
      page,
      isDone: docs.length < takeLimit || page.length < limit,
      continueCursor: docs.length < takeLimit || page.length < limit ? null : String(nextOffset),
      total: docs.length,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_zone",
      module: "zones",
      status: "success",
      metadataSafe: { status: args.status || "all", paginated: true, count: page.length },
    });
    return result;
  },
});

export const getZoneById = query({
  args: {
    sessionToken: v.string(),
    zoneId: v.id("zones"),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const zone = await ctx.db.get(args.zoneId);
    if (!zone) return null;
    return {
      id: zone._id,
      ...zone,
    };
  },
})

export const getZoneByIdAudited = mutation({
  args: {
    sessionToken: v.string(),
    zoneId: v.id("zones"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const zone = await ctx.db.get(args.zoneId);
    if (!zone) {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "view_zone_detail",
        module: "zones",
        targetType: "zone",
        targetId: String(args.zoneId),
        status: "success",
        metadataSafe: { found: false },
      });
      return null;
    }
    const result = {
      id: zone._id,
      ...zone,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_zone_detail",
      module: "zones",
      targetType: "zone",
      targetId: String(args.zoneId),
      status: "success",
      metadataSafe: { found: true },
    });
    return result;
  },
});

export const listUsers = query({
  args: {
    sessionToken: v.string(),
    accountType: v.optional(v.union(v.literal("player"), v.literal("zone"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    // Exclude the currently authenticated Super Admin's own row from the normal
    // Users management list. Identity is server-derived, never client-passed.
    const actorId = String(admin.profile._id);

    const limit = args.limit || 150;
    const docs = args.accountType
      ? await ctx.db
          .query("users")
          .withIndex("by_accountType_updatedAt", (q) => q.eq("accountType", args.accountType!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("users").withIndex("by_updatedAt").order("desc").take(limit);

    return docs
      .filter((user) => String(user._id) !== actorId)
      .map((user) => ({
        id: user._id,
        ...user,
      }));
  },
})

export const listUsersAudited = mutation({
  args: {
    sessionToken: v.string(),
    accountType: v.optional(v.union(v.literal("player"), v.literal("zone"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    // Exclude the currently authenticated Super Admin's own row from the normal
    // Users management list. Identity is server-derived, never client-passed.
    const actorId = String(admin.profile._id);

    const limit = args.limit || 150;
    const docs = args.accountType
      ? await ctx.db
          .query("users")
          .withIndex("by_accountType_updatedAt", (q) => q.eq("accountType", args.accountType!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("users").withIndex("by_updatedAt").order("desc").take(limit);

    const result = docs
      .filter((user) => String(user._id) !== actorId)
      .map((user) => ({
        id: user._id,
        ...user,
      }));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_user",
      module: "users",
      status: "success",
      metadataSafe: { accountType: args.accountType || "all", count: result.length },
    });
    return result;
  },
});

export const listUsersPage = query({
  args: {
    sessionToken: v.string(),
    accountType: v.optional(v.union(v.literal("player"), v.literal("zone"))),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    // Exclude the currently authenticated Super Admin's own row from the normal
    // Users management list. Identity is server-derived, never client-passed.
    const actorId = String(admin.profile._id);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = args.accountType
      ? await ctx.db
          .query("users")
          .withIndex("by_accountType_updatedAt", (q) => q.eq("accountType", args.accountType!))
          .order("desc")
          .take(takeLimit)
      : await ctx.db.query("users").withIndex("by_updatedAt").order("desc").take(takeLimit);
    // Pagination math is kept identical to the unfiltered query: offsets index the
    // raw ordered window, and we advance the cursor by the raw window size. The
    // actor's single row is simply dropped from whichever page it falls in, so a
    // load-more / search / filter can never bring it back.
    const windowDocs = docs.slice(offset, offset + limit);
    const page = windowDocs
      .filter((user) => String(user._id) !== actorId)
      .map((user) => ({
        id: user._id,
        ...user,
      }));
    const nextOffset = offset + windowDocs.length;
    const isDone = docs.length < takeLimit || windowDocs.length < limit;
    return {
      page,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: docs.length,
    };
  },
})

export const listUsersPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    accountType: v.optional(v.union(v.literal("player"), v.literal("zone"))),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    // Exclude the currently authenticated Super Admin's own row from the normal
    // Users management list. Identity is server-derived, never client-passed.
    const actorId = String(admin.profile._id);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const takeLimit = offset + limit;
    const docs = args.accountType
      ? await ctx.db
          .query("users")
          .withIndex("by_accountType_updatedAt", (q) => q.eq("accountType", args.accountType!))
          .order("desc")
          .take(takeLimit)
      : await ctx.db.query("users").withIndex("by_updatedAt").order("desc").take(takeLimit);
    // Pagination math is kept identical to the unfiltered query: offsets index the
    // raw ordered window, and we advance the cursor by the raw window size. The
    // actor's single row is simply dropped from whichever page it falls in, so a
    // load-more / search / filter can never bring it back.
    const windowDocs = docs.slice(offset, offset + limit);
    const page = windowDocs
      .filter((user) => String(user._id) !== actorId)
      .map((user) => ({
        id: user._id,
        ...user,
      }));
    const nextOffset = offset + windowDocs.length;
    const isDone = docs.length < takeLimit || windowDocs.length < limit;
    const result = {
      page,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: docs.length,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_user",
      module: "users",
      status: "success",
      metadataSafe: { accountType: args.accountType || "all", paginated: true, count: page.length },
    });
    return result;
  },
});

export const listReports = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("pending"), v.literal("reviewed"), v.literal("resolved"))
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("reports")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("reports").withIndex("by_updatedAt").order("desc").take(limit);

    return await Promise.all(docs.map((report) => enrichAdminReport(ctx, report, false)));
  },
})

export const listReportsAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("pending"), v.literal("reviewed"), v.literal("resolved"))
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("reports")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("reports").withIndex("by_updatedAt").order("desc").take(limit);

    const result = await Promise.all(docs.map((report) => enrichAdminReport(ctx, report, false)));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_reports",
      module: "reports",
      status: "success",
      metadataSafe: { status: args.status || "all", count: result.length },
    });
    return result;
  },
});

export const listReportsPage = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(v.literal("pending"), v.literal("reviewed"), v.literal("resolved"))),
    typeGroup: v.optional(v.string()),
    game: v.optional(v.string()),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 4, limit), 1000);
    const needle = String(args.search || "").trim().toLowerCase();
    const docs = args.status
      ? await ctx.db
          .query("reports")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(scanLimit)
      : await ctx.db.query("reports").withIndex("by_updatedAt").order("desc").take(scanLimit);
    const filtered = docs.filter((report: any) => {
      if (args.game && args.game !== "All" && String(report.game || "") !== args.game) return false;
      const createdAt = Number(report.createdAt || 0);
      if (args.dateFrom !== undefined && createdAt < args.dateFrom) return false;
      if (args.dateTo !== undefined && createdAt > args.dateTo) return false;
      if (args.typeGroup && args.typeGroup !== "Any") {
        const source = String(report.source || "");
        const type = String(report.type || "");
        const group =
          source === "support_chatbot_moderation_report" ? "support"
          : type.includes("chat_message_report") ? "chat"
          : type === "zone_complaint" ? "zone"
          : type === "matchroom_complaint" ? "matchroom"
          : "player";
        if (group !== args.typeGroup) return false;
      }
      if (needle) {
        const haystack = [
          report.reason,
          report.description,
          report.game,
          report.type,
          report.source,
          report.targetType,
          report.targetReference,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit);
    const page = await Promise.all(pageRows.map((report) => enrichAdminReport(ctx, report, false)));
    const nextOffset = offset + page.length;
    const capped = docs.length >= scanLimit;
    return {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
})

export const listReportsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(v.literal("pending"), v.literal("reviewed"), v.literal("resolved"))),
    typeGroup: v.optional(v.string()),
    game: v.optional(v.string()),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 4, limit), 1000);
    const needle = String(args.search || "").trim().toLowerCase();
    const docs = args.status
      ? await ctx.db
          .query("reports")
          .withIndex("by_status_updatedAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(scanLimit)
      : await ctx.db.query("reports").withIndex("by_updatedAt").order("desc").take(scanLimit);
    const filtered = docs.filter((report: any) => {
      if (args.game && args.game !== "All" && String(report.game || "") !== args.game) return false;
      const createdAt = Number(report.createdAt || 0);
      if (args.dateFrom !== undefined && createdAt < args.dateFrom) return false;
      if (args.dateTo !== undefined && createdAt > args.dateTo) return false;
      if (args.typeGroup && args.typeGroup !== "Any") {
        const source = String(report.source || "");
        const type = String(report.type || "");
        const group =
          source === "support_chatbot_moderation_report" ? "support"
          : type.includes("chat_message_report") ? "chat"
          : type === "zone_complaint" ? "zone"
          : type === "matchroom_complaint" ? "matchroom"
          : "player";
        if (group !== args.typeGroup) return false;
      }
      if (needle) {
        const haystack = [
          report.reason,
          report.description,
          report.game,
          report.type,
          report.source,
          report.targetType,
          report.targetReference,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit);
    const page = await Promise.all(pageRows.map((report) => enrichAdminReport(ctx, report, false)));
    const nextOffset = offset + page.length;
    const capped = docs.length >= scanLimit;
    const result = {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_reports",
      module: "reports",
      status: "success",
      metadataSafe: {
        status: args.status || "all",
        typeGroupFiltered: Boolean(args.typeGroup && args.typeGroup !== "Any"),
        gameFiltered: Boolean(args.game && args.game !== "All"),
        dateFiltered: args.dateFrom !== undefined || args.dateTo !== undefined,
        searchUsed: Boolean(needle),
        paginated: true,
        count: page.length,
      },
    });
    return result;
  },
});

export const getReportById = query({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const report = await ctx.db.get(args.reportId);
    if (!report) {
      return null;
    }

    return await enrichAdminReport(ctx, report, true);
  },
})

export const getReportByIdAudited = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const report = await ctx.db.get(args.reportId);
    if (!report) {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "view_report",
        module: "reports",
        targetType: "report",
        targetId: String(args.reportId),
        status: "success",
        metadataSafe: { found: false },
      });
      return null;
    }

    const result = await enrichAdminReport(ctx, report, true);
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_report",
      module: "reports",
      targetType: "report",
      targetId: String(args.reportId),
      status: "success",
      metadataSafe: { found: true },
    });
    return result;
  },
});

export const listSupportTickets = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("open"), v.literal("in_review"), v.literal("resolved"))
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("supportTickets")
          .withIndex("by_status_createdAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("supportTickets").order("desc").take(limit);

    return await Promise.all(docs.map((ticket) => serializeSupportTicket(ctx, ticket, false)));
  },
})

export const listSupportTicketsAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("open"), v.literal("in_review"), v.literal("resolved"))
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const limit = args.limit || 100;
    const docs = args.status
      ? await ctx.db
          .query("supportTickets")
          .withIndex("by_status_createdAt", (q) => q.eq("status", args.status!))
          .order("desc")
          .take(limit)
      : await ctx.db.query("supportTickets").order("desc").take(limit);

    const result = await Promise.all(docs.map((ticket) => serializeSupportTicket(ctx, ticket, false)));
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_support_tickets",
      module: "support",
      status: "success",
      metadataSafe: { status: args.status || "all", caseType: "all", bookingCaseStatus: "all", count: result.length },
    });
    return result;
  },
});

export const listSupportTicketsPage = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("open"), v.literal("in_review"), v.literal("resolved"))
    ),
    caseType: v.optional(v.union(v.literal("all"), v.literal("ordinary"), v.literal("booking_support"))),
    bookingCaseStatus: v.optional(v.union(v.literal("all"), v.literal("submitted"), v.literal("under_review"), v.literal("awaiting_info"), v.literal("resolved_no_refund"), v.literal("refund_approved"), v.literal("refund_pending"), v.literal("refund_complete"), v.literal("rejected"), v.literal("financial_review"))),
    paginationOpts: v.optional(paginationOptsValidator),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const caseType = args.caseType || "all";
    const bookingCaseStatus = args.bookingCaseStatus && args.bookingCaseStatus !== "all" ? args.bookingCaseStatus : undefined;
    const rawCursor = args.paginationOpts?.cursor ?? args.cursor ?? null;
    const paginationOpts = { ...(args.paginationOpts || { cursor: rawCursor, numItems: limit }), numItems: Math.min(limit, args.paginationOpts?.numItems || limit) };
    const pageResult = bookingCaseStatus
      ? args.status
        ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_bookingCaseStatus_and_status_createdAt", (q) => q.eq("caseType", "booking_support").eq("bookingCaseStatus", bookingCaseStatus).eq("status", args.status!)).order("desc").paginate(paginationOpts)
        : await ctx.db.query("supportTickets").withIndex("by_caseType_and_bookingCaseStatus_createdAt", (q) => q.eq("caseType", "booking_support").eq("bookingCaseStatus", bookingCaseStatus)).order("desc").paginate(paginationOpts)
      : caseType === "booking_support"
        ? args.status
          ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", "booking_support").eq("status", args.status!)).order("desc").paginate(paginationOpts)
          : await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", "booking_support")).order("desc").paginate(paginationOpts)
        : caseType === "ordinary"
          ? args.status
            ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", undefined).eq("status", args.status!)).order("desc").paginate(paginationOpts)
            : await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", undefined)).order("desc").paginate(paginationOpts)
          : args.status
            ? await ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", args.status!)).order("desc").paginate(paginationOpts)
            : await ctx.db.query("supportTickets").order("desc").paginate(paginationOpts);
    const page = await Promise.all(pageResult.page.map((ticket) => serializeSupportTicket(ctx, ticket, false)));
    return {
      page,
      isDone: pageResult.isDone,
      continueCursor: pageResult.continueCursor,
      total: null,
    };
  },
})

export const listSupportTicketsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(
      v.union(v.literal("open"), v.literal("in_review"), v.literal("resolved"))
    ),
    caseType: v.optional(v.union(v.literal("all"), v.literal("ordinary"), v.literal("booking_support"))),
    bookingCaseStatus: v.optional(v.union(v.literal("all"), v.literal("submitted"), v.literal("under_review"), v.literal("awaiting_info"), v.literal("resolved_no_refund"), v.literal("refund_approved"), v.literal("refund_pending"), v.literal("refund_complete"), v.literal("rejected"), v.literal("financial_review"))),
    paginationOpts: v.optional(paginationOptsValidator),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const caseType = args.caseType || "all";
    const bookingCaseStatus = args.bookingCaseStatus && args.bookingCaseStatus !== "all" ? args.bookingCaseStatus : undefined;
    const rawCursor = args.paginationOpts?.cursor ?? args.cursor ?? null;
    const paginationOpts = { ...(args.paginationOpts || { cursor: rawCursor, numItems: limit }), numItems: Math.min(limit, args.paginationOpts?.numItems || limit) };
    const pageResult = bookingCaseStatus
      ? args.status
        ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_bookingCaseStatus_and_status_createdAt", (q) => q.eq("caseType", "booking_support").eq("bookingCaseStatus", bookingCaseStatus).eq("status", args.status!)).order("desc").paginate(paginationOpts)
        : await ctx.db.query("supportTickets").withIndex("by_caseType_and_bookingCaseStatus_createdAt", (q) => q.eq("caseType", "booking_support").eq("bookingCaseStatus", bookingCaseStatus)).order("desc").paginate(paginationOpts)
      : caseType === "booking_support"
        ? args.status
          ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", "booking_support").eq("status", args.status!)).order("desc").paginate(paginationOpts)
          : await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", "booking_support")).order("desc").paginate(paginationOpts)
        : caseType === "ordinary"
          ? args.status
            ? await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", undefined).eq("status", args.status!)).order("desc").paginate(paginationOpts)
            : await ctx.db.query("supportTickets").withIndex("by_caseType_and_status_createdAt", (q) => q.eq("caseType", undefined)).order("desc").paginate(paginationOpts)
          : args.status
            ? await ctx.db.query("supportTickets").withIndex("by_status_createdAt", (q) => q.eq("status", args.status!)).order("desc").paginate(paginationOpts)
            : await ctx.db.query("supportTickets").order("desc").paginate(paginationOpts);
    const page = await Promise.all(pageResult.page.map((ticket) => serializeSupportTicket(ctx, ticket, false)));
    const result = {
      page,
      isDone: pageResult.isDone,
      continueCursor: pageResult.continueCursor,
      total: null,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_support_tickets",
      module: "support",
      status: "success",
      metadataSafe: {
        status: args.status || "all",
        caseType,
        bookingCaseStatus: bookingCaseStatus || "all",
        paginated: true,
        count: page.length,
      },
    });
    return result;
  },
});

export const listSuperAdminAuditLogsPage = query({
  args: {
    sessionToken: v.string(),
    superAdminEmail: v.optional(v.string()),
    action: v.optional(v.string()),
    module: v.optional(v.string()),
    status: v.optional(v.union(v.literal("success"), v.literal("failed"), v.literal("denied"))),
    targetId: v.optional(v.string()),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 4, limit * 4), 1000);
    const rows = await ctx.db
      .query("superAdminAuditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(scanLimit);
    const normalizedEmailFilter = args.superAdminEmail ? normalizeEmail(args.superAdminEmail) : undefined;
    const filtered = rows.filter((row) => {
      if (normalizedEmailFilter && row.superAdminEmail !== normalizedEmailFilter) return false;
      if (args.action && row.action !== args.action) return false;
      if (args.module && row.module !== args.module) return false;
      if (args.status && row.status !== args.status) return false;
      if (args.targetId && !String(row.targetId || "").toLowerCase().includes(args.targetId.toLowerCase())) return false;
      if (args.from && row.createdAt < args.from) return false;
      if (args.to && row.createdAt > args.to) return false;
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit).map((row) => ({
      id: row._id,
      superAdminUserId: row.superAdminUserId || null,
      superAdminAuthId: row.superAdminAuthId || null,
      superAdminName: row.superAdminName,
      superAdminEmail: row.superAdminEmail,
      action: row.action,
      module: row.module,
      targetType: row.targetType || null,
      targetId: row.targetId || null,
      status: row.status,
      reason: row.reason || null,
      metadataSafe: row.metadataSafe || null,
      createdAt: row.createdAt,
    }));
    const nextOffset = offset + pageRows.length;
    const capped = rows.length >= scanLimit;
    const isDone = nextOffset >= filtered.length && !capped;
    return {
      page: pageRows,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
})

export const listSuperAdminAuditLogsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    superAdminEmail: v.optional(v.string()),
    action: v.optional(v.string()),
    module: v.optional(v.string()),
    status: v.optional(v.union(v.literal("success"), v.literal("failed"), v.literal("denied"))),
    targetId: v.optional(v.string()),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 4, limit * 4), 1000);
    const rows = await ctx.db
      .query("superAdminAuditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(scanLimit);
    const normalizedEmailFilter = args.superAdminEmail ? normalizeEmail(args.superAdminEmail) : undefined;
    const filtered = rows.filter((row) => {
      if (normalizedEmailFilter && row.superAdminEmail !== normalizedEmailFilter) return false;
      if (args.action && row.action !== args.action) return false;
      if (args.module && row.module !== args.module) return false;
      if (args.status && row.status !== args.status) return false;
      if (args.targetId && !String(row.targetId || "").toLowerCase().includes(args.targetId.toLowerCase())) return false;
      if (args.from && row.createdAt < args.from) return false;
      if (args.to && row.createdAt > args.to) return false;
      return true;
    });
    const pageRows = filtered.slice(offset, offset + limit).map((row) => ({
      id: row._id,
      superAdminUserId: row.superAdminUserId || null,
      superAdminAuthId: row.superAdminAuthId || null,
      superAdminName: row.superAdminName,
      superAdminEmail: row.superAdminEmail,
      action: row.action,
      module: row.module,
      targetType: row.targetType || null,
      targetId: row.targetId || null,
      status: row.status,
      reason: row.reason || null,
      metadataSafe: row.metadataSafe || null,
      createdAt: row.createdAt,
    }));
    const nextOffset = offset + pageRows.length;
    const capped = rows.length >= scanLimit;
    const isDone = nextOffset >= filtered.length && !capped;
    const result = {
      page: pageRows,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_super_admin_audit_logs",
      module: "super_admin",
      status: "success",
      metadataSafe: {
        filtered: Boolean(args.superAdminEmail || args.action || args.module || args.status || args.targetId || args.from !== undefined || args.to !== undefined),
        paginated: true,
        count: pageRows.length,
      },
    });
    return result;
  },
});

export const listIdentityVerificationsPage = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.string()),
    role: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 3, limit * 3), 600);
    const pendingLikeStatuses = new Set(["not_started", "pending", "in_progress", "in_review"]);
    const baseRows = args.status === "pending"
      ? (await ctx.db
          .query("identityVerifications")
          .order("desc")
          .take(scanLimit))
          .filter((row) => pendingLikeStatuses.has(row.status))
      : args.status
        ? await ctx.db
            .query("identityVerifications")
            .withIndex("by_status_and_submittedAt", (q) => q.eq("status", args.status as any))
            .order("desc")
            .take(scanLimit)
        : await ctx.db.query("identityVerifications").order("desc").take(scanLimit);
    const filtered = args.role ? baseRows.filter((row) => row.role === args.role) : baseRows;
    const pageDocs = filtered.slice(offset, offset + limit);
    const page = await Promise.all(
      pageDocs.map(async (row) => {
        const user = await ctx.db.get(row.userId);
        return {
          id: row._id,
          userId: row.userId,
          userName: user?.fullName || user?.username || "Unknown user",
          userEmail: user?.email || null,
          role: row.role,
          provider: row.provider,
          workflowId: row.workflowId,
          status: row.status,
          submittedAt: row.submittedAt,
          verifiedAt: row.verifiedAt || null,
          rejectedAt: row.rejectedAt || null,
          rejectionReason: row.rejectionReason || null,
          emailVerificationStatus: row.emailVerificationStatus || null,
          idVerificationStatus: row.idVerificationStatus || null,
          livenessStatus: row.livenessStatus || null,
          faceMatchStatus: row.faceMatchStatus || null,
          amlStatus: row.amlStatus || null,
          ipAnalysisStatus: row.ipAnalysisStatus || null,
        };
      }),
    );
    const nextOffset = offset + page.length;
    const capped = baseRows.length >= scanLimit;
    const isDone = nextOffset >= filtered.length && !capped;
    return {
      page,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
})

export const listIdentityVerificationsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.string()),
    role: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.object({
    page: v.array(identityVerificationValidator),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
    total: v.number(),
    capped: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 3, limit * 3), 600);
    const pendingLikeStatuses = new Set(["not_started", "pending", "in_progress", "in_review"]);
    const baseRows = args.status === "pending"
      ? (await ctx.db
          .query("identityVerifications")
          .order("desc")
          .take(scanLimit))
          .filter((row) => pendingLikeStatuses.has(row.status))
      : args.status
        ? await ctx.db
            .query("identityVerifications")
            .withIndex("by_status_and_submittedAt", (q) => q.eq("status", args.status as any))
            .order("desc")
            .take(scanLimit)
        : await ctx.db.query("identityVerifications").order("desc").take(scanLimit);
    const filtered = args.role ? baseRows.filter((row) => row.role === args.role) : baseRows;
    const pageDocs = filtered.slice(offset, offset + limit);
    const page = await Promise.all(
      pageDocs.map(async (row) => {
        const user = await ctx.db.get(row.userId);
        return {
          id: row._id,
          userId: row.userId,
          userName: user?.fullName || user?.username || "Unknown user",
          userEmail: user?.email || null,
          role: row.role,
          provider: row.provider,
          workflowId: row.workflowId,
          status: row.status,
          submittedAt: row.submittedAt,
          verifiedAt: row.verifiedAt || null,
          rejectedAt: row.rejectedAt || null,
          rejectionReason: row.rejectionReason || null,
          emailVerificationStatus: row.emailVerificationStatus || null,
          idVerificationStatus: row.idVerificationStatus || null,
          livenessStatus: row.livenessStatus || null,
          faceMatchStatus: row.faceMatchStatus || null,
          amlStatus: row.amlStatus || null,
          ipAnalysisStatus: row.ipAnalysisStatus || null,
        };
      }),
    );
    const nextOffset = offset + page.length;
    const capped = baseRows.length >= scanLimit;
    const isDone = nextOffset >= filtered.length && !capped;
    const result = {
      page,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_identity_verifications",
      module: "identity",
      status: "success",
      metadataSafe: {
        status: safeIdentityVerificationAuditFilter(args.status, identityVerificationStatuses),
        role: safeIdentityVerificationAuditFilter(args.role, identityVerificationRoles),
        paginated: true,
        count: page.length,
      },
    });
    return result;
  },
});

export const listMyNotificationsPage = query({
  args: {
    sessionToken: v.string(),
    tab: v.union(v.literal("unread"), v.literal("read")),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 4, limit * 4), 800);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_toUid", (q: any) => q.eq("toUid", admin.profile._id))
      .order("desc")
      .take(scanLimit);
    const filtered = rows
      .filter((notification: any) => notification.isArchived !== true)
      .filter((notification: any) => !notification.recipientRole || notification.recipientRole === "super_admin")
      .filter((notification: any) => (args.tab === "read" ? notification.isRead === true : notification.isRead !== true));
    const pageDocs = filtered.slice(offset, offset + limit);
    const page = pageDocs.map(serializeAdminNotification);
    const nextOffset = offset + page.length;
    const capped = rows.length >= scanLimit;
    const isDone = nextOffset >= filtered.length && !capped;
    return {
      page,
      isDone,
      continueCursor: isDone ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
});

export const listZoneWithdrawalRequests = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("any"),
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
    )),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const scanLimit = Math.min(limit * 10, 200);
    const status = args.status || "pending";
    const rows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_type", (q) => q.eq("type", "withdrawal"))
      .order("desc")
      .take(scanLimit);

    return rows
      .filter(isZoneWithdrawalRequest)
      .filter((row) => status === "any" || row.status === status)
      .slice(0, limit)
      .map(serializeAdminZoneWithdrawal);
  },
})

export const listZoneWithdrawalRequestsAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("any"),
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
    )),
    limit: v.optional(v.number()),
  },
  returns: v.array(adminZoneWithdrawalValidator),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const scanLimit = Math.min(limit * 10, 200);
    const status = args.status || "pending";
    const rows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_type", (q) => q.eq("type", "withdrawal"))
      .order("desc")
      .take(scanLimit);

    const result = rows
      .filter(isZoneWithdrawalRequest)
      .filter((row) => status === "any" || row.status === status)
      .slice(0, limit)
      .map(serializeAdminZoneWithdrawal);
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_withdrawals",
      module: "withdrawals",
      status: "success",
      metadataSafe: { status, count: result.length },
    });
    return result;
  },
});

export const listZoneWithdrawalRequestsPage = query({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("any"),
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
    )),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 8, limit), 1000);
    const status = args.status || "pending";
    const rows = status !== "any"
      ? await ctx.db
          .query("walletTransactions")
          .withIndex("by_type_and_status_and_createdAt", (q: any) => {
            let r = q.eq("type", "withdrawal").eq("status", status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("walletTransactions")
          .withIndex("by_type", (q) => q.eq("type", "withdrawal"))
          .order("desc")
          .take(scanLimit);
    const needle = String(args.search || "").trim().toLowerCase();
    const filtered = rows
      .filter(isZoneWithdrawalRequest)
      .filter((row) => {
        const createdAt = Number(row.createdAt || 0);
        if (args.dateFrom !== undefined && createdAt < args.dateFrom) return false;
        if (args.dateTo !== undefined && createdAt > args.dateTo) return false;
        const amount = Number(row.amount || 0);
        if (args.amountMin !== undefined && amount < args.amountMin) return false;
        if (args.amountMax !== undefined && amount > args.amountMax) return false;
        if (needle) {
          const metadata = row.metadata || {};
          const haystack = [
            row.reference,
            metadata.ownerName,
            metadata.ownerEmail,
            metadata.venueName,
            metadata.branchName,
            metadata.bankName,
            metadata.accountNumberMasked,
            String(row.amount || ""),
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(needle)) return false;
        }
        return true;
      });
    const pageRows = filtered.slice(offset, offset + limit);

    // Batch-fetch users and zones for enriched context (deduplicated, O(unique_ids) reads)
    const uniqueUserIds = [...new Set(pageRows.map((r: any) => String(r.userId || "")).filter(Boolean))];
    const uniqueZoneIds = [...new Set(
      pageRows.map((r: any) => r.metadata?.zoneId ? String(r.metadata.zoneId) : "").filter(Boolean)
    )];
    const [userDocs, zoneDocs] = await Promise.all([
      Promise.all(uniqueUserIds.map((id: any) => ctx.db.get(id).catch(() => null))),
      Promise.all(uniqueZoneIds.map((id: any) => ctx.db.get(id).catch(() => null))),
    ]);
    const userMap = new Map<string, any>();
    for (const u of userDocs) { if (u) userMap.set(String(u._id), u); }
    const zoneMap = new Map<string, any>();
    for (const z of zoneDocs) { if (z) zoneMap.set(String(z._id), z); }

    const page = pageRows.map((row: any) => serializeAdminZoneWithdrawalEnriched(row, userMap, zoneMap));
    const nextOffset = offset + page.length;
    const capped = rows.length >= scanLimit;
    return {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
  },
})

export const listZoneWithdrawalRequestsPageAudited = mutation({
  args: {
    sessionToken: v.string(),
    status: v.optional(v.union(
      v.literal("any"),
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
    )),
    dateFrom: v.optional(v.number()),
    dateTo: v.optional(v.number()),
    amountMin: v.optional(v.number()),
    amountMax: v.optional(v.number()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.object({
    page: v.array(adminZoneWithdrawalEnrichedValidator),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
    total: v.number(),
    capped: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const scanLimit = Math.min(Math.max((offset + limit) * 8, limit), 1000);
    const status = args.status || "pending";
    const rows = status !== "any"
      ? await ctx.db
          .query("walletTransactions")
          .withIndex("by_type_and_status_and_createdAt", (q: any) => {
            let r = q.eq("type", "withdrawal").eq("status", status);
            if (args.dateFrom !== undefined) r = r.gte("createdAt", args.dateFrom);
            if (args.dateTo !== undefined) r = r.lte("createdAt", args.dateTo);
            return r;
          })
          .order("desc")
          .take(scanLimit)
      : await ctx.db
          .query("walletTransactions")
          .withIndex("by_type", (q) => q.eq("type", "withdrawal"))
          .order("desc")
          .take(scanLimit);
    const needle = String(args.search || "").trim().toLowerCase();
    const filtered = rows
      .filter(isZoneWithdrawalRequest)
      .filter((row) => {
        const createdAt = Number(row.createdAt || 0);
        if (args.dateFrom !== undefined && createdAt < args.dateFrom) return false;
        if (args.dateTo !== undefined && createdAt > args.dateTo) return false;
        const amount = Number(row.amount || 0);
        if (args.amountMin !== undefined && amount < args.amountMin) return false;
        if (args.amountMax !== undefined && amount > args.amountMax) return false;
        if (needle) {
          const metadata = row.metadata || {};
          const haystack = [
            row.reference,
            metadata.ownerName,
            metadata.ownerEmail,
            metadata.venueName,
            metadata.branchName,
            metadata.bankName,
            metadata.accountNumberMasked,
            String(row.amount || ""),
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(needle)) return false;
        }
        return true;
      });
    const pageRows = filtered.slice(offset, offset + limit);

    // Batch-fetch users and zones for enriched context (deduplicated, O(unique_ids) reads)
    const uniqueUserIds = [...new Set(pageRows.map((r: any) => String(r.userId || "")).filter(Boolean))];
    const uniqueZoneIds = [...new Set(
      pageRows.map((r: any) => r.metadata?.zoneId ? String(r.metadata.zoneId) : "").filter(Boolean)
    )];
    const [userDocs, zoneDocs] = await Promise.all([
      Promise.all(uniqueUserIds.map((id: any) => ctx.db.get(id).catch(() => null))),
      Promise.all(uniqueZoneIds.map((id: any) => ctx.db.get(id).catch(() => null))),
    ]);
    const userMap = new Map<string, any>();
    for (const u of userDocs) { if (u) userMap.set(String(u._id), u); }
    const zoneMap = new Map<string, any>();
    for (const z of zoneDocs) { if (z) zoneMap.set(String(z._id), z); }

    const page = pageRows.map((row: any) => serializeAdminZoneWithdrawalEnriched(row, userMap, zoneMap));
    const nextOffset = offset + page.length;
    const capped = rows.length >= scanLimit;
    const result = {
      page,
      isDone: nextOffset >= filtered.length && !capped,
      continueCursor: nextOffset >= filtered.length && !capped ? null : String(nextOffset),
      total: filtered.length,
      capped,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_withdrawals",
      module: "withdrawals",
      status: "success",
      metadataSafe: { status, paginated: true, count: page.length },
    });
    return result;
  },
});

export const getZoneWithdrawalPayoutDetails = query({
  args: {
    sessionToken: v.string(),
    withdrawalId: v.id("walletTransactions"),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const withdrawal = await ctx.db.get(args.withdrawalId);
    if (!withdrawal || !isZoneWithdrawalRequest(withdrawal)) {
      throw new Error("Withdrawal request not found.");
    }
    const metadata = withdrawal.metadata || {};
    return {
      withdrawalId: withdrawal._id,
      bankName: metadata.bankName || null,
      accountNumberFull: metadata.accountNumberFull || null,
      accountNumberMasked: metadata.accountNumberMasked || null,
    };
  },
})

export const getZoneWithdrawalPayoutDetailsAudited = mutation({
  args: {
    sessionToken: v.string(),
    withdrawalId: v.id("walletTransactions"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const withdrawal = await ctx.db.get(args.withdrawalId);
    if (!withdrawal || !isZoneWithdrawalRequest(withdrawal)) {
      throw new Error("Withdrawal request not found.");
    }
    const metadata = withdrawal.metadata || {};
    const details = {
      withdrawalId: withdrawal._id,
      bankName: metadata.bankName || null,
      accountNumberFull: metadata.accountNumberFull || null,
      accountNumberMasked: metadata.accountNumberMasked || null,
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_withdrawal_payout_details",
      module: "withdrawals",
      targetType: "walletTransaction",
      targetId: String(withdrawal._id),
      status: "success",
      metadataSafe: { found: true },
    });
    return details;
  },
});

export const listZoneFinanceSummaries = query({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
    search: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const scanLimit = 1000;
    const { startOfToday, startOfWeek, startOfMonth } = getKarachiPeriodStarts();

    const [payoutRows, completedWithdrawalRows, pendingWithdrawalRows] = await Promise.all([
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status_and_createdAt", (q: any) =>
          q.eq("type", "deposit").eq("status", "completed").gte("createdAt", startOfMonth)
        )
        .take(scanLimit),
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status_and_createdAt", (q: any) =>
          q.eq("type", "withdrawal").eq("status", "completed").gte("createdAt", startOfMonth)
        )
        .take(scanLimit),
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status", (q: any) => q.eq("type", "withdrawal").eq("status", "pending"))
        .take(scanLimit),
    ]);

    const buckets = new Map<string, any>();
    const userCache = new Map<string, any>();
    const zoneCache = new Map<string, any>();
    const getUser = async (userId: any) => {
      const key = String(userId || "");
      if (!key) return null;
      if (!userCache.has(key)) userCache.set(key, await ctx.db.get(userId));
      return userCache.get(key);
    };
    const getZone = async (zoneId: any) => {
      const key = String(zoneId || "");
      if (!key) return null;
      if (!zoneCache.has(key)) {
        try {
          zoneCache.set(key, await ctx.db.get(zoneId));
        } catch {
          zoneCache.set(key, null);
        }
      }
      return zoneCache.get(key);
    };

    for (const row of payoutRows) {
      const metadata = row.metadata || {};
      if (metadata.source !== "matchroom_completion_payout") continue;
      let zoneId = metadata.zoneId || null;
      let zone: any = null;
      if (!zoneId && metadata.matchroomId) {
        try {
          const matchroom = await ctx.db.get(metadata.matchroomId as Id<"matchrooms">);
          zoneId = matchroom?.zoneId || null;
        } catch {
          zoneId = null;
        }
      }
      if (zoneId) zone = await getZone(zoneId);
      const owner = zone?.ownerUid ? await getUser(zone.ownerUid) : await getUser(row.userId);
      const key = zoneId ? `zone:${String(zoneId)}` : `owner:${String(row.userId)}`;
      const bucket = addToZoneFinanceBucket(buckets, key, {
        zoneId: zoneId ? String(zoneId) : null,
        zoneName: zone?.venueBrandName || zone?.name || metadata.venueName || null,
        zoneAdminId: owner?._id ? String(owner._id) : String(row.userId),
        zoneAdminName: owner?.fullName || owner?.username || null,
        zoneAdminEmail: owner?.email || null,
        availableBalance: Number(owner?.walletBalance || 0),
      });
      const amount = Number(row.amount || 0);
      const createdAt = Number(row.createdAt || 0);
      if (createdAt >= startOfToday) bucket.earnedToday += amount;
      if (createdAt >= startOfWeek) bucket.earnedThisWeek += amount;
      if (createdAt >= startOfMonth) bucket.earnedThisMonth += amount;
    }

    for (const row of [...completedWithdrawalRows, ...pendingWithdrawalRows]) {
      if (!isZoneWithdrawalRequest(row)) continue;
      const metadata = row.metadata || {};
      const zoneId = metadata.zoneId || null;
      const zone = zoneId ? await getZone(zoneId) : null;
      const owner = await getUser(row.userId);
      const key = zoneId ? `zone:${String(zoneId)}` : `owner:${String(row.userId)}`;
      const bucket = addToZoneFinanceBucket(buckets, key, {
        zoneId: zoneId ? String(zoneId) : null,
        zoneName: zone?.venueBrandName || zone?.name || metadata.venueName || null,
        zoneAdminId: owner?._id ? String(owner._id) : String(row.userId),
        zoneAdminName: owner?.fullName || owner?.username || metadata.ownerName || null,
        zoneAdminEmail: owner?.email || metadata.ownerEmail || null,
        availableBalance: Number(owner?.walletBalance || 0),
      });
      const amount = Number(row.amount || 0);
      const createdAt = Number(row.createdAt || 0);
      if (row.status === "pending") {
        bucket.pendingWithdrawalAmount += amount;
      } else if (row.status === "completed") {
        if (createdAt >= startOfToday) bucket.withdrawnToday += amount;
        if (createdAt >= startOfWeek) bucket.withdrawnThisWeek += amount;
        if (createdAt >= startOfMonth) bucket.withdrawnThisMonth += amount;
        bucket.lastWithdrawalAt = Math.max(Number(bucket.lastWithdrawalAt || 0), createdAt) || null;
      }
    }

    const needle = String(args.search || "").trim().toLowerCase();
    const rows = Array.from(buckets.values())
      .filter((row) => {
        if (!needle) return true;
        return [
          row.zoneName,
          row.zoneAdminName,
          row.zoneAdminEmail,
          row.zoneId,
          row.zoneAdminId,
        ].filter(Boolean).join(" ").toLowerCase().includes(needle);
      })
      .sort((a, b) =>
        Number(b.pendingWithdrawalAmount || 0) - Number(a.pendingWithdrawalAmount || 0)
        || Number(b.earnedThisMonth || 0) - Number(a.earnedThisMonth || 0)
        || String(a.zoneName || "").localeCompare(String(b.zoneName || ""))
      );

    return {
      rows: rows.slice(0, limit),
      capped: payoutRows.length >= scanLimit || completedWithdrawalRows.length >= scanLimit || pendingWithdrawalRows.length >= scanLimit,
      periodStarts: { today: startOfToday, week: startOfWeek, month: startOfMonth, timezone: "Asia/Karachi", weekStartsOn: "Monday" },
    };
  },
})

export const listZoneFinanceSummariesAudited = mutation({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
    search: v.optional(v.string()),
  },
  returns: v.object({
    rows: v.array(v.object({
      id: v.string(),
      zoneId: v.union(v.string(), v.null()),
      zoneName: v.string(),
      zoneAdminId: v.union(v.string(), v.null()),
      zoneAdminName: v.string(),
      zoneAdminEmail: v.union(v.string(), v.null()),
      earnedToday: v.number(),
      earnedThisWeek: v.number(),
      earnedThisMonth: v.number(),
      withdrawnToday: v.number(),
      withdrawnThisWeek: v.number(),
      withdrawnThisMonth: v.number(),
      pendingWithdrawalAmount: v.number(),
      availableBalance: v.union(v.number(), v.null()),
      lastWithdrawalAt: v.union(v.number(), v.null()),
    })),
    capped: v.boolean(),
    periodStarts: v.object({
      today: v.number(),
      week: v.number(),
      month: v.number(),
      timezone: v.string(),
      weekStartsOn: v.string(),
    }),
  }),
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.max(1, Math.min(args.limit || 50, 100));
    const scanLimit = 1000;
    const { startOfToday, startOfWeek, startOfMonth } = getKarachiPeriodStarts();

    const [payoutRows, completedWithdrawalRows, pendingWithdrawalRows] = await Promise.all([
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status_and_createdAt", (q: any) =>
          q.eq("type", "deposit").eq("status", "completed").gte("createdAt", startOfMonth)
        )
        .take(scanLimit),
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status_and_createdAt", (q: any) =>
          q.eq("type", "withdrawal").eq("status", "completed").gte("createdAt", startOfMonth)
        )
        .take(scanLimit),
      ctx.db
        .query("walletTransactions")
        .withIndex("by_type_and_status", (q: any) => q.eq("type", "withdrawal").eq("status", "pending"))
        .take(scanLimit),
    ]);

    const buckets = new Map<string, any>();
    const userCache = new Map<string, any>();
    const zoneCache = new Map<string, any>();
    const getUser = async (userId: any) => {
      const key = String(userId || "");
      if (!key) return null;
      if (!userCache.has(key)) userCache.set(key, await ctx.db.get(userId));
      return userCache.get(key);
    };
    const getZone = async (zoneId: any) => {
      const key = String(zoneId || "");
      if (!key) return null;
      if (!zoneCache.has(key)) {
        try {
          zoneCache.set(key, await ctx.db.get(zoneId));
        } catch {
          zoneCache.set(key, null);
        }
      }
      return zoneCache.get(key);
    };

    for (const row of payoutRows) {
      const metadata = row.metadata || {};
      if (metadata.source !== "matchroom_completion_payout") continue;
      let zoneId = metadata.zoneId || null;
      let zone: any = null;
      if (!zoneId && metadata.matchroomId) {
        try {
          const matchroom = await ctx.db.get(metadata.matchroomId as Id<"matchrooms">);
          zoneId = matchroom?.zoneId || null;
        } catch {
          zoneId = null;
        }
      }
      if (zoneId) zone = await getZone(zoneId);
      const owner = zone?.ownerUid ? await getUser(zone.ownerUid) : await getUser(row.userId);
      const key = zoneId ? `zone:${String(zoneId)}` : `owner:${String(row.userId)}`;
      const bucket = addToZoneFinanceBucket(buckets, key, {
        zoneId: zoneId ? String(zoneId) : null,
        zoneName: zone?.venueBrandName || zone?.name || metadata.venueName || null,
        zoneAdminId: owner?._id ? String(owner._id) : String(row.userId),
        zoneAdminName: owner?.fullName || owner?.username || null,
        zoneAdminEmail: owner?.email || null,
        availableBalance: Number(owner?.walletBalance || 0),
      });
      const amount = Number(row.amount || 0);
      const createdAt = Number(row.createdAt || 0);
      if (createdAt >= startOfToday) bucket.earnedToday += amount;
      if (createdAt >= startOfWeek) bucket.earnedThisWeek += amount;
      if (createdAt >= startOfMonth) bucket.earnedThisMonth += amount;
    }

    for (const row of [...completedWithdrawalRows, ...pendingWithdrawalRows]) {
      if (!isZoneWithdrawalRequest(row)) continue;
      const metadata = row.metadata || {};
      const zoneId = metadata.zoneId || null;
      const zone = zoneId ? await getZone(zoneId) : null;
      const owner = await getUser(row.userId);
      const key = zoneId ? `zone:${String(zoneId)}` : `owner:${String(row.userId)}`;
      const bucket = addToZoneFinanceBucket(buckets, key, {
        zoneId: zoneId ? String(zoneId) : null,
        zoneName: zone?.venueBrandName || zone?.name || metadata.venueName || null,
        zoneAdminId: owner?._id ? String(owner._id) : String(row.userId),
        zoneAdminName: owner?.fullName || owner?.username || metadata.ownerName || null,
        zoneAdminEmail: owner?.email || metadata.ownerEmail || null,
        availableBalance: Number(owner?.walletBalance || 0),
      });
      const amount = Number(row.amount || 0);
      const createdAt = Number(row.createdAt || 0);
      if (row.status === "pending") {
        bucket.pendingWithdrawalAmount += amount;
      } else if (row.status === "completed") {
        if (createdAt >= startOfToday) bucket.withdrawnToday += amount;
        if (createdAt >= startOfWeek) bucket.withdrawnThisWeek += amount;
        if (createdAt >= startOfMonth) bucket.withdrawnThisMonth += amount;
        bucket.lastWithdrawalAt = Math.max(Number(bucket.lastWithdrawalAt || 0), createdAt) || null;
      }
    }

    const needle = String(args.search || "").trim().toLowerCase();
    const rows = Array.from(buckets.values())
      .filter((row) => {
        if (!needle) return true;
        return [
          row.zoneName,
          row.zoneAdminName,
          row.zoneAdminEmail,
          row.zoneId,
          row.zoneAdminId,
        ].filter(Boolean).join(" ").toLowerCase().includes(needle);
      })
      .sort((a, b) =>
        Number(b.pendingWithdrawalAmount || 0) - Number(a.pendingWithdrawalAmount || 0)
        || Number(b.earnedThisMonth || 0) - Number(a.earnedThisMonth || 0)
        || String(a.zoneName || "").localeCompare(String(b.zoneName || ""))
      );

    const result = {
      rows: rows.slice(0, limit),
      capped: payoutRows.length >= scanLimit || completedWithdrawalRows.length >= scanLimit || pendingWithdrawalRows.length >= scanLimit,
      periodStarts: { today: startOfToday, week: startOfWeek, month: startOfMonth, timezone: "Asia/Karachi", weekStartsOn: "Monday" },
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_zone_finance_summaries",
      module: "withdrawals",
      status: "success",
      metadataSafe: { filtered: Boolean(args.search), count: result.rows.length },
    });
    return result;
  },
});

export const listMyNotifications = query({
  args: {
    sessionToken: v.string(),
    tab: v.union(v.literal("unread"), v.literal("read")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const limit = Math.min(Math.max(args.limit || 50, 1), 100);
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_toUid", (q: any) => q.eq("toUid", admin.profile._id))
      .order("desc")
      .take(limit * 4);

    return notifications
      .filter((notification: any) => notification.isArchived !== true)
      .filter((notification: any) => !notification.recipientRole || notification.recipientRole === "super_admin")
      .filter((notification: any) => (args.tab === "read" ? notification.isRead === true : notification.isRead !== true))
      .slice(0, limit)
      .map(serializeAdminNotification);
  },
});

export const countMyUnreadNotifications = query({
  args: {
    sessionToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const result = await countUnreadSuperAdminNotifications(ctx, admin.profile._id, args.limit || 300);
    return result.count;
  },
});

export const markMyNotificationRead = mutation({
  args: {
    sessionToken: v.string(),
    notificationId: v.id("notifications"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const notification = await getOwnedAdminNotification(ctx, admin.profile._id, args.notificationId);
    if (notification.isRead === true) return { ok: true };
    const now = Date.now();
    await ctx.db.patch(args.notificationId, {
      isRead: true,
      readAt: now,
      updatedAt: now,
    });
    return { ok: true };
  },
});

export const archiveMyNotification = mutation({
  args: {
    sessionToken: v.string(),
    notificationId: v.id("notifications"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    await getOwnedAdminNotification(ctx, admin.profile._id, args.notificationId);
    const now = Date.now();
    await ctx.db.patch(args.notificationId, {
      isArchived: true,
      archivedAt: now,
      updatedAt: now,
    });
    return { ok: true };
  },
});

export const getSupportTicketById = query({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
  },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) return null;
    return await serializeSupportTicket(ctx, ticket, true);
  },
})

export const getSupportTicketByIdAudited = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const ticket = await ctx.db.get(args.ticketId);
    const result = ticket ? await serializeSupportTicket(ctx, ticket, true) : null;
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_support_ticket_detail",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { found: Boolean(ticket) },
    });
    return result;
  },
});

export const approveZoneWithdrawal = mutation({
  args: {
    sessionToken: v.string(),
    withdrawalId: v.id("walletTransactions"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const withdrawal = await ctx.db.get(args.withdrawalId);
    if (!withdrawal || !isZoneWithdrawalRequest(withdrawal)) {
      throw new Error("Withdrawal request not found.");
    }

    const previousStatus = withdrawal.status;
    if (previousStatus !== "pending") {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "approve_withdrawal_noop",
        module: "withdrawals",
        targetType: "walletTransaction",
        targetId: String(args.withdrawalId),
        status: "success",
        metadataSafe: {
          changed: false,
          previousStatus,
          newStatus: previousStatus,
          amountRounded: Math.round(Number(withdrawal.amount || 0)),
        },
      });
      return { ok: true, changed: false, status: previousStatus };
    }

    const user = await ctx.db.get(withdrawal.userId);
    if (!user) {
      throw new Error("Withdrawal owner not found.");
    }

    const { amount, currentBalance, fundsReserved } = withdrawalDecisionEvidence(withdrawal, user);
    if (!fundsReserved && currentBalance < amount) {
      throw new Error("Wallet balance is no longer sufficient for this withdrawal.");
    }

    const now = Date.now();
    if (!fundsReserved) {
      await ctx.db.patch(user._id, {
        walletBalance: walletSum(currentBalance, -amount),
        updatedAt: now,
      });
    }
    await ctx.db.patch(args.withdrawalId, {
      status: "completed",
      metadata: {
        ...buildWithdrawalDecisionMetadata(withdrawal, {
          adminUserId: admin.profile._id,
          decision: "approved",
          now,
        }),
        fundsReservationStatus: "captured",
      },
    });

    await notifyZoneAdminWithdrawalDecision(ctx, {
      withdrawalId: args.withdrawalId,
      zoneAdminUserId: withdrawal.userId,
      decision: "approved",
      amount,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "approve_withdrawal",
      module: "withdrawals",
      targetType: "walletTransaction",
      targetId: String(args.withdrawalId),
      status: "success",
      metadataSafe: {
        changed: true,
        previousStatus,
        newStatus: "completed",
        amountRounded: Math.round(amount),
      },
    });
    return { ok: true, changed: true, status: "completed" };
  },
});

export const rejectZoneWithdrawal = mutation({
  args: {
    sessionToken: v.string(),
    withdrawalId: v.id("walletTransactions"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const withdrawal = await ctx.db.get(args.withdrawalId);
    if (!withdrawal || !isZoneWithdrawalRequest(withdrawal)) {
      throw new Error("Withdrawal request not found.");
    }

    const reason = sanitizeWithdrawalDecisionReason(args.reason);
    if (!reason) {
      throw new Error("Rejection reason is required.");
    }

    const previousStatus = withdrawal.status;
    if (previousStatus !== "pending") {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "reject_withdrawal_noop",
        module: "withdrawals",
        targetType: "walletTransaction",
        targetId: String(args.withdrawalId),
        status: "success",
        metadataSafe: {
          changed: false,
          previousStatus,
          newStatus: previousStatus,
          amountRounded: Math.round(Number(withdrawal.amount || 0)),
          hasReason: true,
          reasonLength: reason.length,
        },
      });
      return { ok: true, changed: false, status: previousStatus };
    }

    const now = Date.now();
    const user = await ctx.db.get(withdrawal.userId);
    if (!user) throw new Error("Withdrawal owner not found.");
    const { amount, currentBalance, fundsReserved } = withdrawalDecisionEvidence(withdrawal, user);
    if (fundsReserved) {
      const newBalance = walletSum(currentBalance, amount);
      const deletionPatch = await interruptAccountDeletionForIncomingFunds(
        ctx,
        user,
        "a rejected withdrawal returned reserved funds",
      );
      await ctx.db.patch(user._id, {
        walletBalance: newBalance,
        ...deletionPatch,
        updatedAt: now,
      });
    }
    await ctx.db.patch(args.withdrawalId, {
      status: "failed",
      metadata: {
        ...buildWithdrawalDecisionMetadata(withdrawal, {
          adminUserId: admin.profile._id,
          decision: "rejected",
          now,
          rejectionReasonSafe: reason,
        }),
        fundsReservationStatus: fundsReserved ? "released" : "not_reserved",
      },
    });

    await notifyZoneAdminWithdrawalDecision(ctx, {
      withdrawalId: args.withdrawalId,
      zoneAdminUserId: withdrawal.userId,
      decision: "rejected",
      amount: Number(withdrawal.amount || 0),
      rejectionReason: reason,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "reject_withdrawal",
      module: "withdrawals",
      targetType: "walletTransaction",
      targetId: String(args.withdrawalId),
      status: "success",
      metadataSafe: {
        changed: true,
        previousStatus,
        newStatus: "failed",
        amountRounded: Math.round(Number(withdrawal.amount || 0)),
        hasReason: true,
        reasonLength: reason.length,
      },
    });
    return { ok: true, changed: true, status: "failed" };
  },
});

export const setZoneStatus = mutation({
  args: {
    sessionToken: v.string(),
    zoneId: v.id("zones"),
    status: v.union(
      v.literal("pending-review"),
      v.literal("approved_pending_migration"),
      v.literal("active"),
      v.literal("rejected"),
      v.literal("suspended")
    ),
    rejectionReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const zone = await ctx.db.get(args.zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }

    const now = Date.now();
    const patch: Record<string, unknown> = {
      updatedAt: now,
    };

    if (args.status === "active") {
      patch.approvedAt = now;
      patch.rejectedAt = undefined;
      patch.rejectionReason = undefined;

      const migrationReady = Boolean(zone.migration?.perBranchSeatModel);
      if (!migrationReady && Array.isArray(zone.branches) && zone.branches.length > 0) {
        await ctx.db.patch(args.zoneId, {
          status: "approved_pending_migration",
          approvedAt: patch.approvedAt as number,
          rejectedAt: undefined,
          rejectionReason: undefined,
          migration: {
            ...zone.migration,
            perBranchSeatModel: false,
            status: "pending",
            lastAttemptAt: now,
            lastError: undefined,
          },
          updatedAt: now,
        });

        try {
          const migrationResult = await migrateZoneBranchesInternal(ctx, args.zoneId);
          const migrationCompletedAt = Date.now();
          patch.status = "active";
          patch.migration = {
            ...zone.migration,
            perBranchSeatModel: true,
            status: "succeeded",
            migratedAt: migrationCompletedAt,
            lastAttemptAt: migrationCompletedAt,
            lastError: undefined,
            branchCount: migrationResult.branchCount,
            resourceCount: migrationResult.resourceCount,
            resourceModelVersion: 1,
          };
        } catch (error: any) {
          const migrationFailedAt = Date.now();
          patch.status = "approved_pending_migration";
          patch.migration = {
            ...zone.migration,
            perBranchSeatModel: false,
            status: "failed",
            lastAttemptAt: migrationFailedAt,
            lastError: error?.message || "Migration failed.",
          };
        }
      } else {
        patch.status = "active";
        patch.migration = migrationReady
          ? {
              ...zone.migration,
              perBranchSeatModel: true,
              status: "succeeded",
              lastError: undefined,
            }
          : zone.migration;
      }
    }

    if (args.status === "rejected") {
      patch.status = "rejected";
      patch.rejectedAt = now;
      patch.rejectionReason = args.rejectionReason || "Rejected by super admin";
    }

    if (args.status === "pending-review") {
      patch.status = "pending-review";
      patch.rejectedAt = undefined;
      patch.rejectionReason = undefined;
    }

    if (args.status === "suspended") {
      patch.status = "suspended";
    }

    const shouldStartPilot =
      args.status === "active"
      && zone.status === "pending-review"
      && !zone.pilotStartedAt
      && patch.status === "active";

    if (shouldStartPilot) {
      patch.pilotStatus = "active";
      patch.pilotStartedAt = now;
      patch.pilotEndsAt = addMonthsClamped(now, 1);
      patch.pilotEndedAt = undefined;
      patch.pilotPayoutRate = 1.0;
      patch.normalPayoutRate = 0.9;
    }

    await ctx.db.patch(args.zoneId, patch);
    if (shouldStartPilot && typeof patch.pilotEndsAt === "number") {
      const pilotExpiryScheduledFnId = await ctx.scheduler.runAt(
        getSafeScheduleAt(patch.pilotEndsAt)!,
        internal.zonePilot.processScheduledPilotExpiry,
        { zoneId: args.zoneId, expectedEndsAt: patch.pilotEndsAt },
      );
      await ctx.db.patch(args.zoneId, {
        pilotExpiryScheduledAt: patch.pilotEndsAt,
        pilotExpiryScheduledFnId: String(pilotExpiryScheduledFnId),
      });
    }
    const nextStatus = String((patch.status || zone.status) || "pending-review");
    if (nextStatus === "active" && Number(zone.scheduleIndexVersion || 0) < 1) {
      await ctx.scheduler.runAfter(0, (internal as any).scheduleIndexMigration.prepareZoneScheduleIndex, {
        zoneId: args.zoneId,
      });
    }
    const shouldNotifyPlayersZoneLive =
      nextStatus === "active" &&
      ["pending-review", "approved_pending_migration"].includes(String(zone.status || ""));

    if (zone.ownerUid) {
      const copy = zoneStatusNotificationCopy(nextStatus, String(patch.rejectionReason || ""));
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "zone.status_updated",
        toUid: zone.ownerUid,
        recipientRole: "zone_admin",
        status: nextStatus === "rejected" ? "rejected" : "accepted",
        dedupeKey: `zone.status_updated:${String(args.zoneId)}:${nextStatus}`,
        dedupePolicy: "replace_active",
        route: "/zone/(tabs)/profile",
        entity: { kind: "zone", id: String(args.zoneId) },
        entityId: String(args.zoneId),
        title: copy.title,
        body: copy.body,
        data: {
          zoneId: String(args.zoneId),
          status: nextStatus,
          rejectionReason: patch.rejectionReason || null,
          href: "/zone/(tabs)/profile",
        },
      });
    }
    if (zone.ownerUid && shouldStartPilot) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "zone.pilot_started",
        toUid: zone.ownerUid,
        recipientRole: "zone_admin",
        status: "pending",
        dedupeKey: `zone.pilot_started:${String(args.zoneId)}`,
        dedupePolicy: "replace_active",
        pushPolicy: "force",
        route: "/zone/(tabs)/profile",
        entity: { kind: "zone", id: String(args.zoneId) },
        entityId: String(args.zoneId),
        title: "Pilot period started",
        body: "Your zone has been approved. For the first month, you'll receive 100% of Matchhai booking payouts. After the pilot period ends, the standard 90% payout rate will apply.",
        data: {
          zoneId: String(args.zoneId),
          pilotStartedAt: patch.pilotStartedAt,
          pilotEndsAt: patch.pilotEndsAt,
          pilotPayoutRate: patch.pilotPayoutRate,
          normalPayoutRate: patch.normalPayoutRate,
          route: "/zone/(tabs)/profile",
          href: "/zone/(tabs)/profile",
        },
      });
    }
    if (shouldNotifyPlayersZoneLive) {
      await scheduleZoneLiveNearbyNotifications(ctx, args.zoneId);
    }
    await insertSuperAdminAuditLog(ctx, admin, {
      action: args.status === "active" ? "approve_zone" : args.status === "rejected" ? "reject_zone" : "update_zone_status",
      module: "zones",
      targetType: "zone",
      targetId: String(args.zoneId),
      status: "success",
      metadataSafe: { previousStatus: zone.status, status: args.status, pilotStarted: shouldStartPilot },
    });
    return true;
  },
});

export const retryZoneMigration = mutation({
  args: {
    sessionToken: v.string(),
    zoneId: v.id("zones"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const zone = await ctx.db.get(args.zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }

    if (zone.status !== "approved_pending_migration") {
      throw new Error("Retry is only available while a venue is waiting on migration.");
    }

    if (!Array.isArray(zone.branches) || zone.branches.length === 0) {
      throw new Error("No branches found to migrate.");
    }

    let result: Awaited<ReturnType<typeof migrateZoneBranchesInternal>>;
    try {
      result = await migrateZoneBranchesInternal(ctx, args.zoneId);
    } catch (error: any) {
      await ctx.db.patch(args.zoneId, {
        status: "approved_pending_migration",
        migration: {
          ...zone.migration,
          perBranchSeatModel: false,
          status: "failed",
          lastAttemptAt: Date.now(),
          lastError: error?.message || "Migration failed.",
        },
        updatedAt: Date.now(),
      });
      throw error;
    }

    const now = Date.now();
    const shouldStartPilot = !zone.pilotStartedAt;
    const pilotEndsAt = shouldStartPilot ? addMonthsClamped(now, 1) : zone.pilotEndsAt;
    await ctx.db.patch(args.zoneId, {
      status: "active",
      approvedAt: zone.approvedAt || now,
      ...(shouldStartPilot ? {
        pilotStatus: "active" as const,
        pilotStartedAt: now,
        pilotEndsAt,
        pilotEndedAt: undefined,
        pilotPayoutRate: 1.0,
        normalPayoutRate: 0.9,
      } : {}),
      migration: {
        ...zone.migration,
        perBranchSeatModel: true,
        status: "succeeded",
        migratedAt: now,
        lastAttemptAt: now,
        lastError: undefined,
        branchCount: result.branchCount,
        resourceCount: result.resourceCount,
        resourceModelVersion: 1,
      },
      updatedAt: now,
    });
    if (shouldStartPilot && typeof pilotEndsAt === "number") {
      const pilotExpiryScheduledFnId = await ctx.scheduler.runAt(
        getSafeScheduleAt(pilotEndsAt)!,
        internal.zonePilot.processScheduledPilotExpiry,
        { zoneId: args.zoneId, expectedEndsAt: pilotEndsAt },
      );
      await ctx.db.patch(args.zoneId, {
        pilotExpiryScheduledAt: pilotEndsAt,
        pilotExpiryScheduledFnId: String(pilotExpiryScheduledFnId),
      });
      if (zone.ownerUid) {
        await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
          type: "zone.pilot_started",
          toUid: zone.ownerUid,
          recipientRole: "zone_admin",
          status: "pending",
          dedupeKey: `zone.pilot_started:${String(args.zoneId)}`,
          dedupePolicy: "replace_active",
          pushPolicy: "force",
          route: "/zone/(tabs)/profile",
          entity: { kind: "zone", id: String(args.zoneId) },
          entityId: String(args.zoneId),
          title: "Pilot period started",
          body: "Your zone is now live. For the first month, you'll receive 100% of Matchhai booking payouts. After the pilot period ends, the standard 90% payout rate will apply.",
          data: {
            zoneId: String(args.zoneId),
            pilotStartedAt: now,
            pilotEndsAt,
            pilotPayoutRate: 1.0,
            normalPayoutRate: 0.9,
            route: "/zone/(tabs)/profile",
            href: "/zone/(tabs)/profile",
          },
        });
      }
    }
    if (Number(zone.scheduleIndexVersion || 0) < 1) {
      await ctx.scheduler.runAfter(0, (internal as any).scheduleIndexMigration.prepareZoneScheduleIndex, {
        zoneId: args.zoneId,
      });
    }
    await scheduleZoneLiveNearbyNotifications(ctx, args.zoneId);
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "retry_zone_migration",
      module: "zones",
      targetType: "zone",
      targetId: String(args.zoneId),
      status: "success",
      metadataSafe: { branchCount: result.branchCount, resourceCount: result.resourceCount, pilotStarted: shouldStartPilot },
    });
    return { ok: true };
  },
});

export const setReportStatus = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    status: v.union(v.literal("pending"), v.literal("reviewed"), v.literal("resolved")),
    reviewerNote: v.optional(v.string()),
    resolutionSummary: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const { profile } = admin;

    const report = await ctx.db.get(args.reportId);
    if (!report) {
      throw new Error("Report not found.");
    }

    const now = Date.now();
    const previousStatus = report.status;
    const newStatus = args.status;
    const hasReviewerNoteArg = Object.prototype.hasOwnProperty.call(args, "reviewerNote");
    const hasResolutionSummaryArg = Object.prototype.hasOwnProperty.call(args, "resolutionSummary");
    const reviewerNote = args.reviewerNote?.trim() || undefined;
    const resolutionSummary = args.resolutionSummary?.trim() || undefined;
    const reviewerNoteChanged = hasReviewerNoteArg
      && (reviewerNote || undefined) !== (report.reviewerNote || undefined);
    const resolutionSummaryChanged = hasResolutionSummaryArg
      && (resolutionSummary || undefined) !== (report.resolutionSummary || undefined);
    const statusChanged = previousStatus !== newStatus;
    const anyChange = statusChanged || reviewerNoteChanged || resolutionSummaryChanged;

    const patch: Record<string, unknown> = {
      status: newStatus,
      updatedAt: now,
    };

    if (newStatus === "reviewed") {
      patch.reviewedByUid = profile._id;
      patch.reviewedAt = now;
      patch.reviewerNote = reviewerNote;
      patch.resolvedByUid = undefined;
      patch.resolvedAt = undefined;
      patch.resolutionSummary = undefined;
    }

    if (newStatus === "resolved") {
      if (!report.reviewedAt || !report.reviewedByUid) {
        patch.reviewedByUid = profile._id;
        patch.reviewedAt = now;
      }
      patch.reviewerNote = reviewerNote ?? report.reviewerNote;
      patch.resolvedByUid = profile._id;
      patch.resolvedAt = now;
      patch.resolutionSummary = resolutionSummary;
    }

    if (newStatus === "pending") {
      patch.reviewedByUid = undefined;
      patch.reviewedAt = undefined;
      patch.reviewerNote = undefined;
      patch.resolvedByUid = undefined;
      patch.resolvedAt = undefined;
      patch.resolutionSummary = undefined;
    }

    await ctx.db.patch(args.reportId, patch);

    if (statusChanged) {
      if (!report.reporterUid) {
        console.warn("[admin] report status notification skipped", {
          reportId: String(args.reportId),
          newStatus,
          reason: "missing_reporter_user_id",
        });
      } else {
        const reportRoute = "/(player)/reports";
        const title = newStatus === "reviewed"
          ? "Report reviewed"
          : newStatus === "resolved"
            ? "Report resolved"
            : newStatus === "pending"
              ? "Report reopened"
              : "Report updated";
        const body = newStatus === "resolved"
          ? "Your report has been resolved."
          : newStatus === "reviewed"
            ? "Your report has been reviewed."
            : newStatus === "pending"
              ? "Your report has been reopened for review."
              : "Your report status was updated.";

        try {
          await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
            type: "moderation.report_updated",
            toUid: report.reporterUid,
            status: "pending",
            dedupeKey: `moderation.report_updated:${String(args.reportId)}:${newStatus}`,
            dedupePolicy: "replace_active",
            pushPolicy: "eligible",
            route: reportRoute,
            entity: { kind: "report", id: String(args.reportId) },
            entityId: String(args.reportId),
            title,
            body,
            data: {
              reportId: String(args.reportId),
              status: newStatus,
              route: reportRoute,
              href: reportRoute,
            },
          });
        } catch {
          console.warn("[admin] report status notification failed", {
            reportId: String(args.reportId),
            previousStatus,
            newStatus,
            statusChanged,
            notificationType: "moderation.report_updated",
          });
        }
      }
    }

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "update_report_status",
      module: "reports",
      targetType: "report",
      targetId: String(args.reportId),
      status: "success",
      metadataSafe: {
        previousStatus,
        status: newStatus,
        changed: statusChanged,
        updatedReviewerNote: reviewerNoteChanged,
        updatedResolutionSummary: resolutionSummaryChanged,
        anyChange,
      },
    });
    return true;
  },
});

// ============================================
// REPORT MODERATION ACTIONS (super-admin only)
// ============================================

const MODERATION_NOTE_MAX_LENGTH = 1000;

function makeModerationNote(
  admin: { authUser?: any; profile?: any },
  note: string,
  action: string,
) {
  const identity = resolveSuperAdminAuditIdentity(admin.authUser, admin.profile);
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    note: String(note || "").trim().slice(0, MODERATION_NOTE_MAX_LENGTH),
    action,
    authorUid: admin.profile?._id,
    authorName: identity.superAdminName,
    createdAt: Date.now(),
  };
}

function appendModerationNote(report: any, entry: ReturnType<typeof makeModerationNote>) {
  const existing = Array.isArray(report.moderationNotes) ? report.moderationNotes : [];
  return [...existing, entry];
}

// Promote a still-pending report to "reviewed" when a concrete moderation action is
// taken, so it leaves the triage queue and the timeline reflects the action.
function reportReviewedStamp(report: any, admin: { profile?: any }, now: number) {
  if (report.status !== "pending") return {};
  return {
    status: "reviewed" as const,
    reviewedByUid: report.reviewedByUid || admin.profile._id,
    reviewedAt: report.reviewedAt || now,
  };
}

async function requireReportForAdmin(ctx: any, reportId: Id<"reports">) {
  const report = await ctx.db.get(reportId);
  if (!report) {
    throw new Error("Report not found.");
  }
  return report;
}

export const addReportModerationNote = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const note = args.note.trim();
    if (!note) {
      throw new Error("A note is required.");
    }

    const entry = makeModerationNote(admin, note, "note");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      updatedAt: Date.now(),
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "add_report_moderation_note",
      module: "reports",
      targetType: report.type,
      targetId: String(args.reportId),
      status: "success",
      metadataSafe: { reportType: report.type },
    });

    return { ok: true };
  },
});

export const warnReportedUser = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const offenderId = report.reportedUserId as Id<"users"> | undefined;
    if (!offenderId) {
      throw new Error("This report has no reported user to warn.");
    }

    const now = Date.now();
    const noteText = args.note.trim();
    if (!noteText) {
      throw new Error("A warning message is required.");
    }

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "moderation.account_warning",
      toUid: offenderId,
      status: "pending",
      dedupeKey: `moderation.account_warning:${String(args.reportId)}:${String(offenderId)}`,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      route: "/profile",
      entity: { kind: "user", id: String(offenderId) },
      entityId: String(offenderId),
      title: "Account warning",
      body: "A report involving your account was reviewed. Please follow MatchHai community rules.",
      data: { userId: String(offenderId), reportId: String(args.reportId), href: "/profile" },
    });

    const entry = makeModerationNote(admin, noteText, "warn_user");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "warn_reported_user",
      module: "reports",
      targetType: "user",
      targetId: String(offenderId),
      status: "success",
      reason: noteText,
      metadataSafe: { reportId: String(args.reportId), reportType: report.type },
    });

    return { ok: true };
  },
});

export const warnReportedZoneAdmin = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const zoneId = report.zoneId as Id<"zones"> | undefined;
    if (!zoneId) {
      throw new Error("This report has no linked zone to warn.");
    }
    const zone = await ctx.db.get(zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }
    const noteText = args.note.trim();
    if (!noteText) {
      throw new Error("A warning message is required.");
    }

    const now = Date.now();
    if (!zone.ownerUid) {
      throw new Error("This zone has no owner account to warn.");
    }

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "moderation.account_warning",
      toUid: zone.ownerUid,
      recipientRole: "zone_admin",
      status: "pending",
      dedupeKey: `moderation.account_warning:${String(args.reportId)}:zone:${String(zoneId)}`,
      dedupePolicy: "upsert_active",
      pushPolicy: "eligible",
      route: "/zone/(tabs)/profile",
      entity: { kind: "zone", id: String(zoneId) },
      entityId: String(zoneId),
      title: "Zone warning",
      body: "A report involving your zone was reviewed. Please review MatchHai rules and improve your venue experience.",
      data: { zoneId: String(zoneId), reportId: String(args.reportId), href: "/zone/(tabs)/profile" },
    });

    const entry = makeModerationNote(admin, noteText, "warn_zone_admin");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "warn_reported_zone_admin",
      module: "reports",
      targetType: "zone",
      targetId: String(zoneId),
      status: "success",
      reason: noteText,
      metadataSafe: { reportId: String(args.reportId) },
    });

    return { ok: true };
  },
});

export const suspendReportedUser = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    mode: v.union(v.literal("temporary"), v.literal("permanent")),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const offenderId = report.reportedUserId as Id<"users"> | undefined;
    if (!offenderId) {
      throw new Error("This report has no reported user to suspend.");
    }
    const reason = args.reason.trim();
    if (!reason) {
      throw new Error("A reason is required to suspend a user.");
    }

    const now = Date.now();
    const suspendedUntil = args.mode === "temporary" ? now + 7 * 24 * 60 * 60 * 1000 : null;

    await applyUserSuspension(ctx, admin, {
      userId: offenderId,
      status: "suspended",
      reason,
      suspendedUntil,
      auditAction: "suspend_reported_user",
      auditMetadataExtra: {
        reportId: String(args.reportId),
        mode: args.mode,
        durationDays: args.mode === "temporary" ? 7 : null,
        reportType: report.type,
      },
    });

    const noteLabel = args.mode === "temporary" ? "7-day suspension" : "Permanent suspension";
    const entry = makeModerationNote(admin, `${noteLabel}: ${reason}`, "suspend_user");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    return { ok: true };
  },
});

export const reactivateReportedUser = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const offenderId = report.reportedUserId as Id<"users"> | undefined;
    if (!offenderId) {
      throw new Error("This report has no reported user to reactivate.");
    }

    const now = Date.now();
    await applyUserSuspension(ctx, admin, {
      userId: offenderId,
      status: "active",
      auditAction: "reactivate_reported_user",
      auditMetadataExtra: { reportId: String(args.reportId), reportType: report.type },
    });

    const entry = makeModerationNote(admin, "Account reactivated from report review.", "reactivate_user");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      updatedAt: now,
    });

    return { ok: true };
  },
});

export const flagReportedZone = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const zoneId = report.zoneId as Id<"zones"> | undefined;
    if (!zoneId) {
      throw new Error("This report has no linked zone to flag.");
    }
    const zone = await ctx.db.get(zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }

    const now = Date.now();
    const noteText = args.note?.trim() || "Zone flagged for review.";
    const entry = makeModerationNote(admin, noteText, "flag_zone");

    await ctx.db.patch(args.reportId, {
      flaggedForReview: true,
      flaggedAt: now,
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    if (zone.ownerUid) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "moderation.report_updated",
        toUid: zone.ownerUid,
        recipientRole: "zone_admin",
        status: "pending",
        dedupeKey: `moderation.report_updated:${String(args.reportId)}:zone_flagged`,
        dedupePolicy: "replace_active",
        pushPolicy: "eligible",
        route: `/zone/modules/support?reportId=${String(args.reportId)}`,
        entity: { kind: "report", id: String(args.reportId) },
        entityId: String(args.reportId),
        title: "Zone review update",
        body: "A report involving your zone has been reviewed. Please check your zone dashboard for updates.",
        data: { reportId: String(args.reportId), zoneId: String(zoneId), href: `/zone/modules/support?reportId=${String(args.reportId)}` },
      });
    }

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "flag_reported_zone",
      module: "reports",
      targetType: "zone",
      targetId: String(zoneId),
      status: "success",
      reason: noteText,
      metadataSafe: { reportId: String(args.reportId) },
    });

    return { ok: true };
  },
});

export const suspendReportedZone = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const zoneId = report.zoneId as Id<"zones"> | undefined;
    if (!zoneId) {
      throw new Error("This report has no linked zone to suspend.");
    }
    const reason = args.reason.trim();
    if (!reason) {
      throw new Error("A reason is required to suspend a zone.");
    }
    const zone = await ctx.db.get(zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }
    if (zone.status === "suspended") {
      throw new Error("This zone is already suspended.");
    }

    const now = Date.now();
    await ctx.db.patch(zoneId, { status: "suspended", updatedAt: now });

    if (zone.ownerUid) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "zone.status_updated",
        toUid: zone.ownerUid,
        recipientRole: "zone_admin",
        status: "rejected",
        dedupeKey: `zone.status_updated:${String(zoneId)}:suspended`,
        dedupePolicy: "replace_active",
        route: "/zone/(tabs)/profile",
        entity: { kind: "zone", id: String(zoneId) },
        entityId: String(zoneId),
        title: "Zone status updated",
        body: "Your zone status has been updated after report review.",
        data: { zoneId: String(zoneId), status: "suspended", href: "/zone/(tabs)/profile" },
      });
    }

    const entry = makeModerationNote(admin, `Zone suspended: ${reason}`, "suspend_zone");
    await ctx.db.patch(args.reportId, {
      flaggedForReview: true,
      flaggedAt: now,
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "suspend_reported_zone",
      module: "reports",
      targetType: "zone",
      targetId: String(zoneId),
      status: "success",
      reason,
      metadataSafe: { reportId: String(args.reportId), previousStatus: zone.status },
    });

    return { ok: true };
  },
});

export const reactivateReportedZone = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const zoneId = report.zoneId as Id<"zones"> | undefined;
    if (!zoneId) {
      throw new Error("This report has no linked zone to reactivate.");
    }
    const zone = await ctx.db.get(zoneId);
    if (!zone) {
      throw new Error("Zone not found.");
    }
    if (zone.status !== "suspended") {
      throw new Error("This zone is not suspended.");
    }

    const now = Date.now();
    // Minimal reactivation: a previously-suspended zone was already approved/migrated,
    // so we only restore the active status (no migration re-run).
    await ctx.db.patch(zoneId, { status: "active", updatedAt: now });

    if (zone.ownerUid) {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "zone.status_updated",
        toUid: zone.ownerUid,
        recipientRole: "zone_admin",
        status: "accepted",
        dedupeKey: `zone.status_updated:${String(zoneId)}:active`,
        dedupePolicy: "replace_active",
        route: "/zone/(tabs)/profile",
        entity: { kind: "zone", id: String(zoneId) },
        entityId: String(zoneId),
        title: "Zone status updated",
        body: "Your zone status has been updated after report review.",
        data: { zoneId: String(zoneId), status: "active", href: "/zone/(tabs)/profile" },
      });
    }

    const entry = makeModerationNote(admin, "Zone reactivated from report review.", "reactivate_zone");
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "reactivate_reported_zone",
      module: "reports",
      targetType: "zone",
      targetId: String(zoneId),
      status: "success",
      metadataSafe: { reportId: String(args.reportId) },
    });

    return { ok: true };
  },
});

export const markReportedMatchroomForReview = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const matchroomId = report.matchroomId as Id<"matchrooms"> | undefined;
    if (!matchroomId) {
      throw new Error("This report has no linked matchroom.");
    }

    const now = Date.now();
    const noteText = args.note?.trim() || "Matchroom flagged for admin review.";
    const entry = makeModerationNote(admin, noteText, "flag_matchroom");

    await ctx.db.patch(args.reportId, {
      flaggedForReview: true,
      flaggedAt: now,
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "flag_reported_matchroom",
      module: "reports",
      targetType: "matchroom",
      targetId: String(matchroomId),
      status: "success",
      reason: noteText,
      metadataSafe: { reportId: String(args.reportId) },
    });

    return { ok: true };
  },
});

export const cancelReportedMatchroom = mutation({
  args: {
    sessionToken: v.string(),
    reportId: v.id("reports"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const report = await requireReportForAdmin(ctx, args.reportId);
    const matchroomId = report.matchroomId as Id<"matchrooms"> | undefined;
    if (!matchroomId) {
      throw new Error("This report has no linked matchroom to cancel.");
    }
    const reason = args.reason.trim();
    if (!reason) {
      throw new Error("A reason is required to cancel a matchroom.");
    }

    const now = Date.now();
    const adminUid = String(admin.profile?.authId || admin.profile._id);
    const roomBefore: any = await ctx.db.get(matchroomId);
    const payoutReference = roomBefore?.venuePayoutReference || `venue_payout:${String(matchroomId)}`;
    const payoutEvidence = roomBefore?.venuePayoutStatus === "paid"
      ? await ctx.db.query("walletTransactions")
          .withIndex("by_reference", (q: any) => q.eq("reference", payoutReference)).take(2)
      : [];
    const payoutMetadata: any = payoutEvidence[0]?.metadata || {};
    let result: any;
    try {
      result = await performAdminCancel(ctx, {
        matchroomId,
        adminUid,
        reason,
        note: `Cancelled from report ${String(args.reportId)} review.`,
      });
    } catch (error: any) {
      const message = String(error?.message || error || "Cancellation failed.");
      if (roomBefore?.venuePayoutStatus === "paid" && /payout recovery requires financial review|insufficient wallet balance/i.test(message)) {
        await insertSuperAdminAuditLog(ctx, admin, {
          action: "venue_payout_recovery_cancel",
          module: "matchrooms",
          targetType: "matchroom",
          targetId: String(matchroomId),
          status: "failed",
          reason: message,
          metadataSafe: {
            reportId: String(args.reportId),
            payoutReference,
            payoutAmount: Number(roomBefore.venuePayoutAmount || 0),
            grossAmount: Number.isFinite(Number(payoutMetadata.grossAmount)) ? Number(payoutMetadata.grossAmount) : null,
            platformShareAmount: Number.isFinite(Number(payoutMetadata.platformShareAmount)) ? Number(payoutMetadata.platformShareAmount) : null,
            recoveryReference: `venue_payout_recovery:${String(matchroomId)}`,
            cancellationApplied: false,
            playerRefundApplied: false,
            venuePayoutChanged: false,
            commissionChanged: false,
            reviewRequired: true,
          },
        });
        return {
          ok: false,
          reviewRequired: true,
          message: "Cancellation was not completed. The room and player funds remain unchanged; financial review is required.",
        };
      }
      throw error;
    }

    const entry = makeModerationNote(
      admin,
      result.alreadyCancelled ? `Matchroom already cancelled. ${reason}` : `Matchroom cancelled: ${reason}`,
      "cancel_matchroom",
    );
    await ctx.db.patch(args.reportId, {
      moderationNotes: appendModerationNote(report, entry),
      ...reportReviewedStamp(report, admin, now),
      updatedAt: now,
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "cancel_reported_matchroom",
      module: "reports",
      targetType: "matchroom",
      targetId: String(matchroomId),
      status: "success",
      reason,
      metadataSafe: {
        reportId: String(args.reportId),
        alreadyCancelled: result.alreadyCancelled,
        ...(roomBefore?.venuePayoutStatus === "paid" ? {
          payoutReference,
          payoutAmount: Number(roomBefore.venuePayoutAmount || 0),
          grossAmount: Number(payoutMetadata.grossAmount),
          platformShareAmount: Number(payoutMetadata.platformShareAmount),
          platformShareRecoveryAmount: Number(payoutMetadata.platformShareAmount),
          recoveryReference: `venue_payout_recovery:${String(matchroomId)}`,
          financialTreatment: "venue_payout_recovered_and_platform_share_allocated_to_player_refund",
        } : {}),
      },
    });

    return { ok: true, alreadyCancelled: result.alreadyCancelled };
  },
});

export const updateSupportTicketStatus = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    status: v.union(v.literal("open"), v.literal("in_review"), v.literal("resolved")),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) {
      throw new Error("Support ticket not found.");
    }
    if (ticket.caseType === "booking_support") throw new Error("Use the Booking Support investigation actions for booking cases.");

    await ctx.db.patch(args.ticketId, {
      status: args.status,
      updatedAt: Date.now(),
    });

    if (ticket.status !== args.status) {
      await notifySupportTicketStatusChanged(ctx, ticket, args.status);
    }

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "update_support_ticket_status",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { previousStatus: ticket.status, status: args.status, reference: ticket.reference },
    });
    return { ok: true };
  },
});

export const addSupportTicketInternalNote = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");
    const text = String(args.note || "").trim();
    if (!text) throw new Error("Internal note is required.");

    await ctx.db.insert("supportTicketNotes", {
      ticketId: args.ticketId,
      adminId: admin.profile._id,
      author: "admin",
      textRedacted: redactSupportText(text).slice(0, 1200),
      createdAt: Date.now(),
    });
    await ctx.db.patch(args.ticketId, { updatedAt: Date.now() });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "add_support_ticket_internal_note",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { reference: ticket.reference },
    });
    return { ok: true };
  },
});

export const replyToSupportTicketUser = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");
    if (ticket.caseType === "booking_support") throw new Error("Use the Booking Support investigation actions for booking cases.");
    if (!ticket.conversationId) throw new Error("This ticket is not linked to a support conversation.");

    const conversation = await ctx.db.get(ticket.conversationId);
    if (!conversation || String(conversation.userId) !== String(ticket.userId)) {
      throw new Error("Support conversation not found.");
    }

    const text = String(args.message || "").trim();
    if (!text) throw new Error("Reply message is required.");

    const now = Date.now();
    const safeText = redactSupportText(text).slice(0, 2000);
    const messageId = await ctx.db.insert("supportMessages", {
      conversationId: ticket.conversationId,
      role: "admin",
      textRedacted: safeText,
      metadata: {
        source: "super_admin_reply",
        ticketId: String(args.ticketId),
        ticketReference: ticket.reference,
      },
      createdAt: now,
    });

    await ctx.db.patch(ticket.conversationId, {
      activeTicketId: args.ticketId,
      lastMessageAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(args.ticketId, {
      status: ticket.status === "open" ? "in_review" : ticket.status,
      assignedAdminId: ticket.assignedAdminId || admin.profile._id,
      lastAdminResponseAt: now,
      updatedAt: now,
    });

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "support.admin_reply",
      toUid: ticket.userId,
      fromUid: admin.profile._id,
      fromUsername: admin.profile.fullName || admin.profile.username || "MatchHai Support",
      status: "pending",
      dedupeKey: `support.admin_reply:${String(args.ticketId)}:${String(messageId)}`,
      dedupePolicy: "replace_active",
      route: ticket.userRole === "zone_admin" ? "/zone/modules/ai-support" : "/(player)/support",
      title: "Support replied",
      body: `MatchHai Support replied to ${ticket.reference}.`,
      data: {
        ticketId: String(args.ticketId),
        ticketReference: ticket.reference,
        conversationId: String(ticket.conversationId),
        href: ticket.userRole === "zone_admin" ? "/zone/modules/ai-support" : "/(player)/support",
      },
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "reply_to_support_ticket_user",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { reference: ticket.reference },
    });
    return { ok: true, messageId };
  },
});

export const assignSupportTicket = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    assignedAdminId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");

    await ctx.db.patch(args.ticketId, {
      assignedAdminId: args.assignedAdminId || admin.profile._id,
      status: ticket.status === "open" ? "in_review" : ticket.status,
      updatedAt: Date.now(),
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "assign_support_ticket",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { reference: ticket.reference },
    });
    return { ok: true };
  },
});

export const linkSupportTicketEntities = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    relatedMatchroomId: v.optional(v.id("matchrooms")),
    relatedBookingId: v.optional(v.id("bookingIntents")),
    relatedPaymentId: v.optional(v.id("paymentTransactions")),
    relatedTeamId: v.optional(v.id("teams")),
    relatedZoneId: v.optional(v.id("zones")),
    internalTags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");

    await ctx.db.patch(args.ticketId, {
      relatedMatchroomId: args.relatedMatchroomId || ticket.relatedMatchroomId,
      relatedBookingId: args.relatedBookingId || ticket.relatedBookingId,
      relatedPaymentId: args.relatedPaymentId || ticket.relatedPaymentId,
      relatedTeamId: args.relatedTeamId || ticket.relatedTeamId,
      relatedZoneId: args.relatedZoneId || ticket.relatedZoneId,
      internalTags: args.internalTags?.map((tag) => String(tag).trim().slice(0, 40)).filter(Boolean).slice(0, 10) || ticket.internalTags,
      updatedAt: Date.now(),
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "link_support_ticket_entities",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { reference: ticket.reference },
    });
    return { ok: true };
  },
});

export const resolveSupportTicket = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    resolutionSummary: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");
    if (ticket.caseType === "booking_support") throw new Error("Use the Booking Support investigation actions for booking cases.");

    const summary = String(args.resolutionSummary || "").trim();
    if (!summary) throw new Error("Resolution summary is required.");

    await ctx.db.patch(args.ticketId, {
      status: "resolved",
      assignedAdminId: ticket.assignedAdminId || admin.profile._id,
      resolutionSummary: redactSupportText(summary).slice(0, 1000),
      updatedAt: Date.now(),
    });

    if (ticket.status !== "resolved") {
      await notifySupportTicketStatusChanged(ctx, ticket, "resolved");
    }

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "resolve_support_ticket",
      module: "support",
      targetType: "supportTicket",
      targetId: String(args.ticketId),
      status: "success",
      metadataSafe: { reference: ticket.reference },
    });
    return { ok: true };
  },
});

export const updateBookingSupportCase = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
    action: v.union(v.literal("begin_investigation"), v.literal("request_information"), v.literal("record_venue_response"), v.literal("resolve_no_refund"), v.literal("reject"), v.literal("financial_review"), v.literal("approve_refund"), v.literal("execute_refund"), v.literal("preservation_hold"), v.literal("preservation_release")),
    reason: v.string(),
    refundAmount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket || ticket.caseType !== "booking_support") throw new Error("Booking Support case not found.");
    const reason = redactSupportText(String(args.reason || "")).trim().slice(0, 1200);
    if (!reason) throw new Error("A reason or case update is required.");
    const now = Date.now();
    let caseStatus = ticket.bookingCaseStatus || "submitted";
    if (args.action === "preservation_hold" || args.action === "preservation_release") {
      const priorHold = ticket.bookingCasePreservationHold;
      if (args.action === "preservation_hold") {
        if (priorHold?.active) throw new Error("This case already has an active preservation hold.");
        await ctx.db.patch(args.ticketId, { bookingCasePreservationHold: { active: true, placedBy: admin.profile._id, placedAt: now, reason } });
        const evidence = await ctx.db.query("bookingSupportEvidence").withIndex("by_ticketId_createdAt", (q) => q.eq("ticketId", args.ticketId)).take(3);
        for (const file of evidence) if (!file.deletedAt) await ctx.db.patch(file._id, { retainUntil: undefined });
      } else {
        if (!priorHold?.active) throw new Error("This case has no active preservation hold.");
        await ctx.db.patch(args.ticketId, { bookingCasePreservationHold: { ...priorHold, active: false, releasedBy: admin.profile._id, releasedAt: now, releaseReason: reason } });
        if (ticket.bookingCaseResolvedAt) {
          const retainUntil = ticket.bookingCaseResolvedAt + 90 * 24 * 60 * 60 * 1000;
          const evidence = await ctx.db.query("bookingSupportEvidence").withIndex("by_ticketId_createdAt", (q) => q.eq("ticketId", args.ticketId)).take(3);
          for (const file of evidence) if (!file.deletedAt && file.storageId) await ctx.db.patch(file._id, { retainUntil });
        }
      }
      await ctx.db.insert("bookingSupportEvents", { ticketId: args.ticketId, actorId: admin.profile._id, visibility: "internal", eventType: args.action, message: reason, createdAt: now });
      await insertSuperAdminAuditLog(ctx, admin, { action: `booking_support_${args.action}`, module: "support", targetType: "supportTicket", targetId: String(args.ticketId), status: "success", reason, metadataSafe: { reference: ticket.reference, holdActive: args.action === "preservation_hold" } });
      return { ok: true, caseStatus };
    }
    let visibility: "public" | "internal" = "public";
    let eventType = args.action;
    if (args.action === "approve_refund") {
      if (!["submitted", "under_review", "awaiting_info", "financial_review"].includes(String(ticket.bookingCaseStatus || "submitted"))) throw new Error("This case is no longer eligible for a new refund decision.");
      if (["refund_approved", "refund_pending", "refund_complete"].includes(String(ticket.bookingCaseStatus || ""))) throw new Error("A refund decision already exists for this case.");
      const contribution = ticket.bookingCaseContribution;
      const amount = Number(args.refundAmount || 0);
      let approvedAmountMinor = 0;
      try { approvedAmountMinor = checkedMinorUnits(amount); } catch { /* rejected below */ }
      if (!contribution?.intentId || approvedAmountMinor <= 0 || amount > contribution.amount || contribution.currency !== "PKR") throw new Error("Refund must be a positive PKR amount with at most two decimal places within the complainant’s attributed booking contribution.");
      caseStatus = "refund_approved";
      await ctx.db.patch(args.ticketId, { bookingCaseStatus: caseStatus, bookingCaseRefundStatus: "pending", bookingCaseRefundAmount: amount, bookingCaseDecisionBy: admin.profile._id, bookingCaseDecisionAt: now, bookingCaseDecisionReason: reason, assignedAdminId: ticket.assignedAdminId || admin.profile._id, status: "in_review", updatedAt: now });
      await ctx.db.insert("bookingSupportEvents", { ticketId: args.ticketId, actorId: admin.profile._id, visibility: "public", eventType, message: `${reason} Approved refund: ${amount} ${contribution.currency}. The refund is not complete until it appears in your MatchHai wallet.`, createdAt: now });
      await insertSuperAdminAuditLog(ctx, admin, { action: "booking_support_approve_refund", module: "support", targetType: "supportTicket", targetId: String(args.ticketId), status: "success", reason, metadataSafe: { reference: ticket.reference, refundAmount: amount, currency: contribution.currency } });
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, { type: "support.booking_case_update", toUid: ticket.userId, fromUid: admin.profile._id, fromUsername: admin.profile.fullName || admin.profile.username || "MatchHai Support", status: "pending", dedupeKey: `support.booking_case_update:${String(args.ticketId)}:${now}`, dedupePolicy: "replace_active", route: `/support-cases/${String(args.ticketId)}`, title: "Booking Support updated", body: `There is an update to case ${ticket.reference}.`, data: { ticketId: String(args.ticketId), ticketReference: ticket.reference } });
      return { ok: true, caseStatus };
    }
    if (args.action === "execute_refund") {
      if (ticket.bookingCaseStatus !== "refund_approved" || ticket.bookingCaseRefundStatus !== "pending") throw new Error("This case has no pending approved refund.");
      const contribution = ticket.bookingCaseContribution;
      const intent = contribution?.intentId ? await ctx.db.get(contribution.intentId) : null;
      const room = ticket.relatedMatchroomId ? await ctx.db.get(ticket.relatedMatchroomId) : null;
      const amount = Number(ticket.bookingCaseRefundAmount || 0);
      if (!intent || !room || String(intent.createdByUid) !== String(ticket.userId) || String(intent.matchroomId) !== String(room._id) || intent.status !== "confirmed" || intent.heldStatus !== "captured") throw new Error("Individual captured payment evidence is unavailable; send this case to financial review.");
      const payoutEvidence = await ctx.db.query("walletTransactions").withIndex("by_reference", (q: any) => q.eq("reference", `venue_payout:${String(room._id)}`)).take(2);
      const maxAmount = Number(intent.heldAmount || intent.pricing?.totalCost || 0) - Number(intent.bookingSupportRefundedAmount || 0);
      let amountMinor: number;
      try { amountMinor = checkedMinorUnits(amount); } catch { throw new Error("Refund must be a positive PKR amount with at most two decimal places."); }
      if (amount > maxAmount) throw new Error("Refund exceeds the remaining amount attributed to this booking.");
      const recordRecoveryReview = async (reviewReason: string, publicUpdate: string, safeCode: string) => {
        await ctx.db.patch(args.ticketId, { bookingCaseStatus: "financial_review", bookingCaseRefundStatus: "financial_review", bookingCaseDecisionBy: admin.profile._id, bookingCaseDecisionAt: now, bookingCaseDecisionReason: reviewReason, updatedAt: now });
        await ctx.db.insert("bookingSupportEvents", { ticketId: args.ticketId, actorId: admin.profile._id, visibility: "public", eventType: "financial_review", message: publicUpdate, createdAt: now });
        await insertSuperAdminAuditLog(ctx, admin, { action: "booking_support_refund_financial_review", module: "support", targetType: "supportTicket", targetId: String(args.ticketId), status: "failed", reason: reviewReason, metadataSafe: { reference: ticket.reference, reason: safeCode, refundAmount: amount, currency: "PKR" } });
        await ctx.runMutation(internal.notifications.createCanonicalFromServer, { type: "support.booking_case_update", toUid: ticket.userId, fromUid: admin.profile._id, fromUsername: admin.profile.fullName || admin.profile.username || "MatchHai Support", status: "pending", dedupeKey: `support.booking_case_update:${String(args.ticketId)}:${now}`, dedupePolicy: "replace_active", route: `/support-cases/${String(args.ticketId)}`, title: "Booking Support needs financial review", body: `Case ${ticket.reference} requires additional financial review.`, data: { ticketId: String(args.ticketId), ticketReference: ticket.reference } });
        return { ok: true, caseStatus: "financial_review" as const };
      };

      const payoutWasApplied = room.venuePayoutStatus === "paid" || payoutEvidence.length > 0;
      let venueRecovery: { ownerId: Id<"users">; amount: number; payoutReference: string; payoutRate: number; grossAmount: number; platformShareAmount: number; commissionReversalMinor: number; payoutWalletTransactionId: Id<"walletTransactions"> } | null = null;
      if (payoutWasApplied) {
        const payoutReference = String(room.venuePayoutReference || `venue_payout:${String(room._id)}`);
        const payoutRows = await ctx.db.query("walletTransactions").withIndex("by_reference", (q: any) => q.eq("reference", payoutReference)).take(2);
        const owner = room.zoneOwnerUid ? await resolveUserByAnyId(ctx, String(room.zoneOwnerUid)) : null;
        const payout = payoutRows[0];
        const grossAmount = Number(payout?.metadata?.grossAmount);
        const platformShareAmount = Number(payout?.metadata?.platformShareAmount);
        const payoutAmount = Number(payout?.amount);
        const payoutRate = Number(payout?.metadata?.payoutRate);
        let grossMinor = 0;
        let commissionMinor = 0;
        let payoutMinor = 0;
        try {
          grossMinor = checkedMinorUnits(grossAmount);
          commissionMinor = checkedMinorUnits(platformShareAmount, true);
          payoutMinor = checkedMinorUnits(payoutAmount);
        } catch {
          return await recordRecoveryReview("Original payout contains invalid PKR precision.", "The approved refund needs financial review because the original payout could not be reconciled.", "payout_precision_invalid");
        }
        const validPayout = payoutRows.length === 1 && !!payout && !!owner && payout.userId === owner._id && payout.type === "deposit"
          && Number.isFinite(grossAmount) && grossAmount > 0
          && Number.isFinite(platformShareAmount) && platformShareAmount >= 0
          && Number.isFinite(payoutAmount) && payoutAmount > 0
          && payoutAmount === Number(room.venuePayoutAmount)
          && Number.isFinite(payoutRate) && payoutRate > 0 && payoutRate <= 1
          && payoutMinor + commissionMinor === grossMinor;
        if (!validPayout || !owner || !payout) {
          return await recordRecoveryReview("Original venue payout or commission evidence is missing or inconsistent.", "The approved refund needs financial review because the original venue payout could not be verified.", "payout_evidence_invalid");
        }
        const commissionKey = `commission_recognized:${payoutReference}`;
        const priorCommission = await ctx.db.query("matchhaiRevenueEvents").withIndex("by_idempotencyKey", (q: any) => q.eq("idempotencyKey", commissionKey)).take(2);
        if (priorCommission.length > 1 || (priorCommission.length === 1 && priorCommission[0].amountMinor !== commissionMinor)) {
          return await recordRecoveryReview("Recognized platform commission does not match the original payout.", "The approved refund needs financial review because the original commission record could not be reconciled.", "commission_recognition_mismatch");
        }
        if (!priorCommission.length) {
          await recordMatchhaiRevenueEvent(ctx, {
            idempotencyKey: commissionKey, eventType: "commission_recognized", amountMinor: commissionMinor,
            matchroomId: room._id, sourceReference: payoutReference,
            walletTransactionId: payout._id, originalPayoutReference: payoutReference, createdAt: Number(payout.createdAt || now),
          });
        }
        const roomRefundRows = await ctx.db.query("walletTransactions").withIndex("by_metadata_matchroomId", (q: any) => q.eq("metadata.matchroomId", String(room._id))).take(513);
        if (roomRefundRows.length > 512) return await recordRecoveryReview("Room refund history exceeds the bounded reconciliation limit.", "The approved refund needs financial review because the original refund history is too large to reconcile safely.", "refund_history_limit");
        const priorManualRefunds = roomRefundRows.filter((row: any) => row.type === "refund" && row.status === "completed" && row.metadata?.source === "booking_support_manual_refund");
        const ambiguousPaidRefund = priorManualRefunds.some((row: any) => Number(row.createdAt) > Number(payout?.createdAt || 0) && row.metadata?.financialTreatment !== "post_payout_revenue_reversal");
        if (ambiguousPaidRefund) return await recordRecoveryReview("A historical post-payout refund is missing its commission allocation record.", "The approved refund needs financial review because an earlier payout refund cannot be reconciled to platform revenue.", "legacy_refund_allocation_missing");
        const priorRefundMinor = priorManualRefunds.filter((row: any) => row.metadata?.financialTreatment === "post_payout_revenue_reversal")
          .reduce((sum: number, row: any) => sum + checkedMinorUnits(Number(row.amount)), 0);
        const revenueEvents = await ctx.db.query("matchhaiRevenueEvents").withIndex("by_matchroomId_and_eventType", (q: any) => q.eq("matchroomId", room._id).eq("eventType", "commission_reversed")).take(513);
        if (revenueEvents.length > 512) return await recordRecoveryReview("Room commission reversal history exceeds the bounded reconciliation limit.", "The approved refund needs financial review because commission reversals could not be reconciled safely.", "commission_history_limit");
        const priorReversedMinor = revenueEvents.reduce((sum: number, event: any) => sum + Math.abs(Number(event.amountMinor)), 0);
        const allocation = cumulativeCommissionReversal({ grossAmount, commissionAmount: platformShareAmount, refundedBefore: priorRefundMinor / 100, refundNow: amount });
        const expectedPriorReversal = allocation.priorCommissionReversedMinor;
        if (priorReversedMinor !== 0 && priorReversedMinor !== expectedPriorReversal) return await recordRecoveryReview("Existing commission reversals do not reconcile to cumulative refunds.", "The approved refund needs financial review because earlier platform commission adjustments could not be verified.", "commission_reversal_mismatch");
        if (priorRefundMinor > 0 && priorReversedMinor === 0 && expectedPriorReversal > 0) {
          await recordMatchhaiRevenueEvent(ctx, {
            idempotencyKey: `commission_reversed:legacy:${String(room._id)}`, eventType: "commission_reversed",
            amountMinor: -expectedPriorReversal, matchroomId: room._id,
            sourceReference: `legacy_booking_support_refunds:${String(room._id)}`, originalPayoutReference: payoutReference,
            createdAt: now,
          });
        }
        const cumulativeRefundMinor = priorRefundMinor + amountMinor;
        if (cumulativeRefundMinor > grossMinor) return await recordRecoveryReview("Cumulative booking refunds exceed the original room gross.", "The approved refund needs financial review because cumulative refunds exceed the verified booking amount.", "refund_exceeds_room_gross");
        const commissionReversalMinor = allocation.commissionReversalMinor;
        const venueRecoveryMinor = allocation.venueRecoveryMinor;
        const venueRecoveryAmount = venueRecoveryMinor / 100;
        if (venueRecoveryMinor < 0 || checkedMinorUnits(Number(owner.walletBalance || 0), true) < venueRecoveryMinor) {
          return await recordRecoveryReview("Venue funds are insufficient or payout allocation is invalid.", "The approved refund needs financial review because the venue share cannot be safely recovered.", "venue_balance_insufficient_or_allocation_invalid");
        }
        venueRecovery = { ownerId: owner._id, amount: venueRecoveryAmount, payoutReference, payoutRate, grossAmount, platformShareAmount, commissionReversalMinor, payoutWalletTransactionId: payout._id };
      }

      if (venueRecovery && venueRecovery.amount > 0) {
        try {
          await deductWalletFunds(ctx, {
            userId: venueRecovery.ownerId,
            amount: venueRecovery.amount,
            reference: `venue_payout_recovery:${String(room._id)}:booking_support:${String(ticket._id)}`,
            metadata: {
              source: "booking_support_individual_payout_recovery",
              matchroomId: String(room._id), intentId: String(intent._id), caseId: String(ticket._id), caseReference: ticket.reference,
              originalPayoutReference: venueRecovery.payoutReference, originalGrossAmount: venueRecovery.grossAmount,
              originalPlatformShareAmount: venueRecovery.platformShareAmount, exactPayoutRate: venueRecovery.payoutRate,
              playerRefundAmount: amount, venueRecoveryAmount: venueRecovery.amount,
              platformShareAllocatedToRefund: Math.round((amount - venueRecovery.amount) * 100) / 100,
              adminUid: String(admin.profile._id), reason, financialTreatment: "venue_share_recovered_from_original_payout_rate_and_platform_share_allocated_to_player_refund",
            },
          }, { allowInternalUserId: true });
        } catch (error: any) {
          if (/insufficient wallet balance/i.test(String(error?.message || error))) {
            return await recordRecoveryReview("Venue funds became insufficient before recovery could execute.", "The approved refund needs financial review because the venue share could not be recovered.", "venue_balance_insufficient");
          }
          throw error;
        }
      }
      const result = await refundFundsInTransaction(ctx, {
        userId: ticket.userId, amount, reference: `booking_support_refund:${String(ticket._id)}`,
        metadata: { source: "booking_support_manual_refund", caseId: String(ticket._id), caseReference: ticket.reference, intentId: String(intent._id), matchroomId: String(room._id), originalHoldReference: intent.heldReference || null, originalCaptureReference: `capture:booking_intent:${String(intent._id)}`, currency: "PKR", ...(venueRecovery ? { financialTreatment: "post_payout_revenue_reversal", commissionReversalAmount: venueRecovery.commissionReversalMinor / 100, venueRecoveryAmount: venueRecovery.amount, originalPayoutReference: venueRecovery.payoutReference } : {}) },
      });
      if (result.alreadyApplied) throw new Error("This case refund was already applied; refresh the case history.");
      if (venueRecovery && venueRecovery.commissionReversalMinor > 0) {
        await recordMatchhaiRevenueEvent(ctx, {
          idempotencyKey: `commission_reversed:${String(args.ticketId)}`, eventType: "commission_reversed",
          amountMinor: -venueRecovery.commissionReversalMinor, matchroomId: room._id,
          sourceReference: `booking_support_refund:${String(args.ticketId)}`, supportTicketId: args.ticketId,
          originalPayoutReference: venueRecovery.payoutReference, createdAt: now,
        });
      }
      await ctx.db.patch(intent._id, { bookingSupportRefundedAmount: Number(intent.bookingSupportRefundedAmount || 0) + amount, updatedAt: now });
      if (!venueRecovery && typeof room.merchantSettlementAmount === "number") await ctx.db.patch(room._id, { merchantSettlementAmount: Math.max(0, room.merchantSettlementAmount - amount), updatedAt: now });
      caseStatus = "refund_complete";
      const evidence = await ctx.db.query("bookingSupportEvidence").withIndex("by_ticketId_createdAt", (q: any) => q.eq("ticketId", args.ticketId)).take(3);
      await ctx.db.patch(args.ticketId, { bookingCaseStatus: caseStatus, bookingCaseRefundStatus: "complete", bookingCaseDecisionBy: admin.profile._id, bookingCaseDecisionAt: now, bookingCaseResolvedAt: now, bookingCaseDecisionReason: reason, status: "resolved", updatedAt: now });
      if (!ticket.bookingCasePreservationHold?.active) {
        for (const file of evidence) await ctx.db.patch(file._id, { retainUntil: now + 90 * 24 * 60 * 60 * 1000 });
      }
      await ctx.db.insert("bookingSupportEvents", { ticketId: args.ticketId, actorId: admin.profile._id, visibility: "public", eventType, message: `Refund completed: ${amount} ${contribution?.currency || "PKR"}. It has been credited to your MatchHai wallet.`, createdAt: now });
      await insertSuperAdminAuditLog(ctx, admin, { action: "booking_support_execute_refund", module: "support", targetType: "supportTicket", targetId: String(args.ticketId), status: "success", reason, metadataSafe: { reference: ticket.reference, refundAmount: amount, currency: "PKR", walletBalanceAfter: result.newBalance, venueRecoveryAmount: venueRecovery?.amount || 0, originalPayoutReference: venueRecovery?.payoutReference || null, platformShareAllocatedToRefund: venueRecovery ? Math.round((amount - venueRecovery.amount) * 100) / 100 : 0 } });
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, { type: "support.booking_case_update", toUid: ticket.userId, fromUid: admin.profile._id, fromUsername: admin.profile.fullName || admin.profile.username || "MatchHai Support", status: "pending", dedupeKey: `support.booking_case_update:${String(args.ticketId)}:${now}`, dedupePolicy: "replace_active", route: `/support-cases/${String(args.ticketId)}`, title: "Refund sent to your MatchHai wallet", body: `A refund for case ${ticket.reference} has been credited to your MatchHai wallet.`, data: { ticketId: String(args.ticketId), ticketReference: ticket.reference } });
      return { ok: true, caseStatus };
    }
    if (args.action === "begin_investigation") caseStatus = "under_review";
    else if (args.action === "request_information") caseStatus = "awaiting_info";
    else if (args.action === "record_venue_response") visibility = "internal";
    else if (args.action === "resolve_no_refund") caseStatus = "resolved_no_refund";
    else if (args.action === "reject") caseStatus = "rejected";
    else caseStatus = "financial_review";

    const isFinalCaseStatus = ["resolved_no_refund", "rejected"].includes(caseStatus);
    const evidence = isFinalCaseStatus
      ? await ctx.db.query("bookingSupportEvidence").withIndex("by_ticketId_createdAt", (q: any) => q.eq("ticketId", args.ticketId)).take(3)
      : [];
    await ctx.db.patch(args.ticketId, {
      bookingCaseStatus: caseStatus,
      ...(isFinalCaseStatus ? { bookingCaseResolvedAt: now } : {}),
      status: ["resolved_no_refund", "rejected"].includes(caseStatus) ? "resolved" : "in_review",
      bookingCaseDecisionBy: ["resolve_no_refund", "reject", "financial_review"].includes(args.action) ? admin.profile._id : ticket.bookingCaseDecisionBy,
      bookingCaseDecisionAt: ["resolve_no_refund", "reject", "financial_review"].includes(args.action) ? now : ticket.bookingCaseDecisionAt,
      bookingCaseDecisionReason: ["resolve_no_refund", "reject", "financial_review"].includes(args.action) ? reason : ticket.bookingCaseDecisionReason,
      assignedAdminId: ticket.assignedAdminId || admin.profile._id,
      updatedAt: now,
    });
    if (!ticket.bookingCasePreservationHold?.active) {
      for (const file of evidence) await ctx.db.patch(file._id, { retainUntil: now + 90 * 24 * 60 * 60 * 1000 });
    }
    await ctx.db.insert("bookingSupportEvents", { ticketId: args.ticketId, actorId: admin.profile._id, visibility, eventType, message: reason, createdAt: now });
    await insertSuperAdminAuditLog(ctx, admin, {
      action: `booking_support_${args.action}`, module: "support", targetType: "supportTicket",
      targetId: String(args.ticketId), status: "success", reason,
      metadataSafe: { reference: ticket.reference, priorCaseStatus: ticket.bookingCaseStatus || "submitted", caseStatus },
    });
    if (visibility === "public") {
      await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
        type: "support.booking_case_update", toUid: ticket.userId, fromUid: admin.profile._id,
        fromUsername: admin.profile.fullName || admin.profile.username || "MatchHai Support",
        status: "pending", dedupeKey: `support.booking_case_update:${String(args.ticketId)}:${now}`,
        dedupePolicy: "replace_active", route: `/support-cases/${String(args.ticketId)}`,
        title: "Booking Support updated", body: `There is an update to case ${ticket.reference}.`,
        data: { ticketId: String(args.ticketId), ticketReference: ticket.reference },
      });
    }
    return { ok: true, caseStatus, eventId: true };
  },
});


async function enqueueAccountDeletion(ctx: any, input: {
  admin: any;
  user: any;
  ticketId?: Id<"supportTickets">;
}) {
  const mergeTicketIds = (job: any) => {
    const ticketIds = Array.from(new Set([
      ...(Array.isArray(job?.ticketIds) ? job.ticketIds : []),
      job?.ticketId,
      input.ticketId,
    ].filter(Boolean).map(String)));
    if (ticketIds.length > 25) {
      throw new Error("Too many account deletion tickets are linked to this cleanup job.");
    }
    return ticketIds as Id<"supportTickets">[];
  };
  const lockUser = async (jobId: Id<"accountDeletionJobs">) => {
    const now = Date.now();
    await ctx.db.patch(input.user._id, {
      accountStatus: "suspended",
      suspendedAt: now,
      suspendedUntil: null,
      suspensionReason: "account_deletion_pending",
      suspendedByAdminUserId: input.admin.profile._id,
      accountDeletionJobId: jobId,
      accountDeletionStatus: "queued",
      accountDeletionError: undefined,
      accountDeletionUpdatedAt: now,
      updatedAt: now,
    });
  };

  for (const status of ["queued", "running"] as const) {
    const existing = await ctx.db
      .query("accountDeletionJobs")
      .withIndex("by_userId_and_status", (q: any) =>
        q.eq("userId", input.user._id).eq("status", status),
      )
      .first();
    if (existing) {
      const ticketIds = mergeTicketIds(existing);
      await ctx.db.patch(existing._id, {
        ticketId: existing.ticketId || input.ticketId,
        ticketIds,
        updatedAt: Date.now(),
      });
      await lockUser(existing._id);
      await ctx.scheduler.runAfter(0, (internal as any).accountDeletion.processAccountDeletionJob, {
        jobId: existing._id,
      });
      return existing;
    }
  }

  const verificationIdentifiers = Array.from(new Set([
    input.user.email,
    input.user.phone,
    input.user.pendingEmail,
    input.user.pendingPhone,
  ].map((value) => String(value || "").trim()).filter(Boolean)));
  const displayNames = Array.from(new Set([
    input.user.fullName,
    input.user.username,
  ].map((value) => String(value || "").trim()).filter((value) => value && value !== "Deleted User")));
  let resolvedAuthId = String(input.user.authId || "").trim() || undefined;
  if (!resolvedAuthId) {
    const linkedAuthUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "userId", operator: "eq", value: String(input.user._id) }],
    });
    resolvedAuthId = String(linkedAuthUser?._id || linkedAuthUser?.id || "").trim() || undefined;
  }
  if (!resolvedAuthId && input.user.email) {
    const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user",
      where: [{ field: "email", operator: "eq", value: String(input.user.email).trim().toLowerCase() }],
    });
    resolvedAuthId = String(authUser?._id || authUser?.id || "").trim() || undefined;
  }

  const latestStopped = await ctx.db.query("accountDeletionJobs")
    .withIndex("by_userId_and_createdAt", (q: any) => q.eq("userId", input.user._id))
    .order("desc")
    .first();
  if (latestStopped && (latestStopped.status === "blocked" || latestStopped.status === "failed")) {
    const retryIdentity = resolveSuperAdminAuditIdentity(input.admin.authUser, input.admin.profile);
    await ctx.db.patch(latestStopped._id, {
      requestedByAdminId: retryIdentity.superAdminUserId,
      requestedByAdminName: retryIdentity.superAdminName,
      requestedByAdminEmail: retryIdentity.superAdminEmail,
      ticketId: input.ticketId || latestStopped.ticketId,
      ticketIds: mergeTicketIds(latestStopped),
      status: "queued",
      // Every retry re-runs the full safety preflight. A failed destructive
      // stage may have been interrupted by a late refund or other new work;
      // resuming that stage directly could delete an account holding funds.
      stage: "preflight_basics",
      cursor: undefined,
      authId: resolvedAuthId || latestStopped.authId,
      verificationIdentifiers,
      displayNames: displayNames.length ? displayNames : latestStopped.displayNames,
      priorAccountStatus: input.user.accountStatus,
      priorSuspendedAt: input.user.suspendedAt,
      priorSuspendedUntil: input.user.suspendedUntil,
      priorSuspensionReason: input.user.suspensionReason,
      priorSuspendedByAdminUserId: input.user.suspendedByAdminUserId,
      error: undefined,
      updatedAt: Date.now(),
    });
    await lockUser(latestStopped._id);
    await ctx.scheduler.runAfter(0, (internal as any).accountDeletion.processAccountDeletionJob, {
      jobId: latestStopped._id,
    });
    return await ctx.db.get(latestStopped._id);
  }

  const now = Date.now();
  const shortId = String(input.user._id).slice(-8);
  const identity = resolveSuperAdminAuditIdentity(input.admin.authUser, input.admin.profile);
  const jobId = await ctx.db.insert("accountDeletionJobs", {
    userId: input.user._id,
    ticketId: input.ticketId,
    ticketIds: input.ticketId ? [input.ticketId] : [],
    requestedByAdminId: identity.superAdminUserId,
    requestedByAdminName: identity.superAdminName,
    requestedByAdminEmail: identity.superAdminEmail,
    status: "queued",
    stage: "preflight_basics",
    authId: resolvedAuthId,
    verificationIdentifiers,
    displayNames,
    shortId,
    anonEmail: `deleted_${shortId}@deleted.matchhai.internal`,
    processedRows: 0,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    priorAccountStatus: input.user.accountStatus,
    priorSuspendedAt: input.user.suspendedAt,
    priorSuspendedUntil: input.user.suspendedUntil,
    priorSuspensionReason: input.user.suspensionReason,
    priorSuspendedByAdminUserId: input.user.suspendedByAdminUserId,
  });
  await lockUser(jobId);
  await ctx.scheduler.runAfter(0, (internal as any).accountDeletion.processAccountDeletionJob, { jobId });
  return await ctx.db.get(jobId);
}

// Processes an account deletion ticket submitted via the in-app deletion flow.
// The endpoint preserves its public contract but now schedules bounded work;
// the worker resolves the ticket only after every stage completes.
export const processAccountDeletion = mutation({
  args: {
    sessionToken: v.string(),
    ticketId: v.id("supportTickets"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const ticket = await ctx.db.get(args.ticketId);
    if (!ticket) throw new Error("Support ticket not found.");
    if (ticket.category !== "account_deletion") {
      throw new Error("This is not an account deletion ticket.");
    }
    if (ticket.status === "resolved") {
      throw new Error("This deletion request has already been processed.");
    }

    const user = await ctx.db.get(ticket.userId);
    if (!user) throw new Error("User not found — account may already be deleted.");
    assertCanActOnSuperAdminTarget(admin, user);

    const job = await enqueueAccountDeletion(ctx, { admin, user, ticketId: args.ticketId });
    return { ok: true, status: "scheduled", jobId: String(job?._id || "") };
  },
});

// Only the primary Super Admin (ovais@matchhai.com) may suspend, reactivate, or
// delete another Super Admin account. Any other Super Admin acting on a
// Super-Admin target is rejected. Acting on a non-super-admin target — or the
// primary acting on any account — is unaffected. Identity is server-derived.
function assertCanActOnSuperAdminTarget(admin: any, target: any) {
  const targetIsSuperAdmin = isAuthorizedSuperAdmin(target, target?.email);
  if (!targetIsSuperAdmin) return;
  const actorEmail = normalizeEmail(admin?.authUser?.email || admin?.profile?.email || "");
  if (actorEmail !== normalizeEmail(PRIMARY_SUPER_ADMIN_PROTECTED_EMAIL)) {
    throw new Error("Only the primary Super Admin can suspend or delete a Super Admin account.");
  }
}

// Directly deletes a user account from the Users admin screen (no ticket required).
// Use this when the ticket is already resolved or no ticket exists.
export const deleteUserAccount = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("User not found.");
    assertCanActOnSuperAdminTarget(admin, user);
    // Allow re-running on already-deleted accounts so stale deletions (run before
    // auth-email anonymization was added) can have their Better Auth record cleaned up.

    const job = await enqueueAccountDeletion(ctx, { admin, user });
    return { ok: true, status: "scheduled", jobId: String(job?._id || "") };
  },
});

export const setUserRole = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
    role: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const { profile } = admin;

    if (profile._id === args.userId && !args.role) {
      throw new Error("You cannot remove your own super admin access.");
    }

    // Canonicalize any admin role to the single source-of-truth value (CR-05).
    // Empty/undefined removes the elevated role; non-admin roles pass through.
    const normalizedRole = (() => {
      const raw = String(args.role || "").trim().toLowerCase();
      if (!raw) return undefined;
      if (raw === SUPER_ADMIN_ROLE || raw === LEGACY_SUPER_ADMIN_ROLE || raw === "superadmin") {
        return SUPER_ADMIN_ROLE;
      }
      return args.role;
    })();

    await ctx.db.patch(args.userId, {
      role: normalizedRole,
      updatedAt: Date.now(),
    });

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "account.role_changed",
      toUid: args.userId,
      status: "pending",
      dedupeKey: `account.role_changed:${String(args.userId)}:${String(args.role || "player")}`,
      dedupePolicy: "replace_active",
      route: "/profile",
      entity: { kind: "user", id: String(args.userId) },
      entityId: String(args.userId),
      title: "Account access updated",
      body: args.role
        ? `Your account role was updated to ${args.role}.`
        : "Your elevated account role was removed.",
      data: {
        userId: String(args.userId),
        role: args.role || null,
        href: "/profile",
      },
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "update_user_status",
      module: "users",
      targetType: "user",
      targetId: String(args.userId),
      status: "success",
      metadataSafe: { role: args.role || null },
    });
    return true;
  },
});

// Shared user suspend/reactivate logic. Caller MUST have already authenticated the
// super admin via getAuthenticatedAdmin. Patches the user, fires the account-status
// notification, and writes the audit log. Returns the prior status so callers can
// record richer context (e.g. a report moderation trail).
async function applyUserSuspension(
  ctx: any,
  admin: { authUser?: any; profile?: any },
  args: {
    userId: Id<"users">;
    status: "active" | "suspended";
    reason?: string | null;
    suspendedUntil?: number | null;
    auditAction?: string;
    auditMetadataExtra?: Record<string, unknown>;
  },
) {
  const target = await ctx.db.get(args.userId);
  if (!target) {
    throw new Error("User not found.");
  }
  if (args.status === "active" && accountDeletionLocksReactivation(target.accountDeletionStatus)) {
    throw new Error("Account access cannot be restored until account deletion cleanup succeeds.");
  }
  if (args.status === "suspended"
    && (target.accountDeletionStatus === "queued" || target.accountDeletionStatus === "running")) {
    throw new Error("Account access cannot be changed while deletion is in progress.");
  }

  if (String(admin.profile._id) === String(args.userId) && args.status === "suspended") {
    throw new Error("You cannot suspend your own Super Admin account.");
  }

  const now = Date.now();
  const reason = args.reason?.trim();
  const patch: Record<string, unknown> = {
    accountStatus: args.status,
    updatedAt: now,
  };

  if (args.status === "suspended") {
    patch.suspendedAt = now;
    patch.suspendedUntil = args.suspendedUntil ?? null;
    patch.suspensionReason = reason || "Suspended by Super Admin";
    patch.suspendedByAdminUserId = admin.profile._id;
  } else {
    patch.suspendedAt = undefined;
    patch.suspendedUntil = null;
    patch.suspensionReason = null;
    patch.suspendedByAdminUserId = undefined;
  }

  await ctx.db.patch(args.userId, patch);

  const isTemporarySuspension = args.status === "suspended" && (args.suspendedUntil ?? null) !== null;
  const suspensionBody = isTemporarySuspension
    ? "Your MatchHai account has been suspended for 7 days. Please review community rules."
    : "Your MatchHai account has been suspended. Contact support if you believe this was a mistake.";

  await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
    type: "account.status_updated",
    toUid: args.userId,
    status: args.status === "suspended" ? "rejected" : "accepted",
    dedupeKey: `account.status_updated:${String(args.userId)}:${args.status}`,
    dedupePolicy: "replace_active",
    route: "/profile",
    entity: { kind: "user", id: String(args.userId) },
    entityId: String(args.userId),
    title: args.status === "suspended" ? "Account suspended" : "Account reactivated",
    body: args.status === "suspended"
      ? suspensionBody
      : "Your MatchHai account has been reactivated.",
    data: {
      userId: String(args.userId),
      status: args.status,
      href: "/profile",
    },
  });

  await insertSuperAdminAuditLog(ctx, admin, {
    action: args.auditAction || (args.status === "suspended" ? "suspend_user" : "reactivate_user"),
    module: "users",
    targetType: "user",
    targetId: String(args.userId),
    status: "success",
    reason: reason || undefined,
    metadataSafe: {
      previousStatus: target.accountStatus || "active",
      status: args.status,
      hasReason: Boolean(reason),
      suspendedUntil: args.suspendedUntil ?? null,
      ...(args.auditMetadataExtra || {}),
    },
  });

  return { target, previousStatus: target.accountStatus || "active" };
}

export const setUserSuspension = mutation({
  args: {
    sessionToken: v.string(),
    userId: v.id("users"),
    status: v.union(v.literal("active"), v.literal("suspended")),
    reason: v.optional(v.string()),
    suspendedUntil: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("User not found.");
    assertCanActOnSuperAdminTarget(admin, target);
    await applyUserSuspension(ctx, admin, {
      userId: args.userId,
      status: args.status,
      reason: args.reason,
      suspendedUntil: args.suspendedUntil ?? null,
    });
    return { ok: true };
  },
});

export const bootstrapInitialSuperAdmin = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), created: v.boolean(), mustChangePassword: v.boolean() }),
  handler: async (ctx, args) => {
    const env = process.env;
    const cloudUrl = String(env.CONVEX_CLOUD_URL || "").trim();
    const siteUrl = String(env.CONVEX_SITE_URL || "").trim();
    const email = normalizeEmail(env.SUPER_ADMIN_EMAIL || "");
    const tempPassword = String(env.SUPER_ADMIN_BOOTSTRAP_TEMP_PASSWORD || "");
    const authorization = String(env.MATCHHAI_INITIAL_SUPER_ADMIN_BOOTSTRAP_AUTHORIZATION || "");
    if (
      env.MATCHHAI_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED !== "1"
      || env.MATCHHAI_INITIAL_SUPER_ADMIN_BOOTSTRAP_DEPLOYMENT !== "dev:ardent-lynx-28"
      || String(env.MATCHHAI_ENV || "").trim().toLowerCase() !== "development"
      || cloudUrl !== "https://ardent-lynx-28.convex.cloud"
      || siteUrl !== "https://ardent-lynx-28.convex.site"
      || !email.endsWith("@matchhai.com")
      || tempPassword.length < 16
      || authorization.length < 32
    ) {
      throw new Error("One-time Super Admin provisioning is not authorized for this deployment.");
    }

    // The exact target is server-configured. A successful claim is committed
    // with account creation, so retries cannot provision a second account.
    const priorClaim = await ctx.db.query("superAdminBootstrapClaims")
      .withIndex("by_bootstrapId", (q) => q.eq("bootstrapId", "primary_staging_super_admin"))
      .unique();
    if (priorClaim) throw new Error("The one-time Super Admin provisioning authorization has already been consumed.");

    const [profile, authUser] = await Promise.all([
      ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).unique(),
      ctx.runQuery(components.betterAuth.adapter.findOne, {
        model: "user",
        where: [{ field: "email", operator: "eq", value: email }],
      }),
    ]);
    if (profile || authUser) {
      throw new Error("The configured Super Admin account already exists; no account was changed.");
    }

    await ctx.db.insert("superAdminBootstrapClaims", {
      bootstrapId: "primary_staging_super_admin",
      deploymentId: "dev:ardent-lynx-28",
      claimedAt: Date.now(),
    });
    const userId = await createSeparateSuperAdminAccount(ctx, {
      email,
      tempPassword,
      actorEmail: "one_time_staging_bootstrap",
    });
    await ctx.db.insert("superAdminAuditLogs", {
      superAdminName: "Authorized staging deployment bootstrap",
      superAdminEmail: "system:staging-bootstrap",
      action: "bootstrap_initial_super_admin",
      module: "access",
      targetType: "user",
      targetId: String(userId),
      status: "success",
      reason: "Founder-authorized one-time staging provisioning",
      metadataSafe: { outcome: "created", accountType: "super_admin", mustChangePassword: true },
      createdAt: Date.now(),
    });
    return { ok: true, created: true, mustChangePassword: true };
  },
});

const TASK09_QA_SUPER_ADMIN_EMAIL = "qa.superadmin01@matchhai.demo";
const TASK09_QA_SUPER_ADMIN_02_EMAIL = "qa.superadmin02@matchhai.demo";

function assertTask09QaSuperAdminStagingEnvironment() {
  const env = process.env;
  if (
    env.MATCHHAI_TASK09_QA_SUPER_ADMIN_DEPLOYMENT !== "dev:ardent-lynx-28"
    || String(env.MATCHHAI_ENV || "").trim().toLowerCase() !== "development"
    || String(env.CONVEX_CLOUD_URL || "").trim() !== "https://ardent-lynx-28.convex.cloud"
    || String(env.CONVEX_SITE_URL || "").trim() !== "https://ardent-lynx-28.convex.site"
  ) {
    throw new Error("TASK-09 Super Admin QA provisioning is restricted to ardent-lynx-28 development.");
  }
}

/**
 * One-time internal provisioning for the dedicated TASK-09 synthetic admin.
 * The identity and deployment are fixed in code; no client can choose an email,
 * role, or password. Temporary authorization and password are server env only.
 */
export const provisionTask09QaSuperAdmin = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), created: v.boolean() }),
  handler: async (ctx) => {
    assertTask09QaSuperAdminStagingEnvironment();
    const env = process.env;
    const password = String(env.MATCHHAI_TASK09_QA_SUPER_ADMIN_PASSWORD || "");
    const authorization = String(env.MATCHHAI_TASK09_QA_SUPER_ADMIN_AUTHORIZATION || "");
    if (env.MATCHHAI_TASK09_QA_SUPER_ADMIN_ENABLED !== "1" || password.length < 24 || authorization.length < 32) {
      throw new Error("TASK-09 Super Admin QA provisioning is not currently authorized.");
    }
    if (normalizeEmail(env.SUPER_ADMIN_EMAIL || "") === TASK09_QA_SUPER_ADMIN_EMAIL) {
      throw new Error("The synthetic QA identity cannot replace the configured primary Super Admin.");
    }

    const priorClaim = await ctx.db.query("superAdminBootstrapClaims")
      .withIndex("by_bootstrapId", (q) => q.eq("bootstrapId", "task09_qa_super_admin"))
      .unique();
    if (priorClaim) throw new Error("TASK-09 Super Admin QA provisioning has already been consumed.");

    const [profile, authUser] = await Promise.all([
      ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_EMAIL)).unique(),
      ctx.runQuery(components.betterAuth.adapter.findOne, {
        model: "user",
        where: [{ field: "email", operator: "eq", value: TASK09_QA_SUPER_ADMIN_EMAIL }],
      }),
    ]);
    if (profile || authUser) throw new Error("The fixed TASK-09 QA identity already exists; no account was changed.");

    await ctx.db.insert("superAdminBootstrapClaims", {
      bootstrapId: "task09_qa_super_admin",
      deploymentId: "dev:ardent-lynx-28",
      claimedAt: Date.now(),
    });
    const userId = await createSeparateSuperAdminAccount(ctx, {
      email: TASK09_QA_SUPER_ADMIN_EMAIL,
      tempPassword: password,
      actorEmail: "system:task09-qa-super-admin",
      mustChangePassword: false,
    });
    await ctx.db.insert("superAdminAuditLogs", {
      superAdminName: "Authorized TASK-09 staging QA provisioning",
      superAdminEmail: "system:task09-qa-super-admin",
      action: "provision_task09_qa_super_admin",
      module: "access",
      targetType: "user",
      targetId: String(userId),
      status: "success",
      reason: "One-time Founder-authorized synthetic QA account provisioning",
      metadataSafe: { outcome: "created", accountType: "super_admin", identity: "task09_qa_super_admin_01" },
      createdAt: Date.now(),
    });
    return { ok: true, created: true };
  },
});

/** Revoke all sessions and suspend only the fixed TASK-09 QA admin account. */
export const disableTask09QaSuperAdmin = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), disabled: v.boolean(), revokedSessions: v.number() }),
  handler: async (ctx) => {
    assertTask09QaSuperAdminStagingEnvironment();
    const profile = await ctx.db.query("users")
      .withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_EMAIL))
      .unique();
    if (!profile) return { ok: true, disabled: false, revokedSessions: 0 };
    if (profile.accountType !== "super_admin" || profile.role !== SUPER_ADMIN_ROLE || profile.isSystemAdminAccount !== true) {
      throw new Error("The fixed TASK-09 identity is not the expected synthetic Super Admin; no account was changed.");
    }
    if (!profile.authId) throw new Error("The fixed TASK-09 Super Admin has no linked authentication identity.");

    const sessions = await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: { model: "session", where: [{ field: "userId", operator: "eq", value: profile.authId }] },
      paginationOpts: { cursor: null, numItems: 100 },
    });
    const now = Date.now();
    const changed = profile.accountStatus !== "suspended";
    if (changed) {
      await ctx.db.patch(profile._id, {
        accountStatus: "suspended",
        suspendedAt: now,
        suspendedUntil: null,
        updatedAt: now,
      });
      await ctx.db.insert("superAdminAuditLogs", {
        superAdminName: "TASK-09 QA session cleanup",
        superAdminEmail: "system:task09-qa-super-admin",
        action: "disable_task09_qa_super_admin",
        module: "access",
        targetType: "user",
        targetId: String(profile._id),
        status: "success",
        reason: "TASK-09 read-only QA completed; synthetic QA account suspended and sessions revoked",
        metadataSafe: { outcome: "suspended", sessionRevocationRequested: true },
        createdAt: now,
      });
    }
    const revokedSessions = Number((sessions as { count?: number } | null)?.count || 0);
    return { ok: true, disabled: true, revokedSessions };
  },
});

/** Reactivate only the existing synthetic TASK-09 QA admin on staging. */
export const enableTask09QaSuperAdmin = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), enabled: v.boolean() }),
  handler: async (ctx) => {
    assertTask09QaSuperAdminStagingEnvironment();
    const profile = await ctx.db.query("users")
      .withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_EMAIL))
      .unique();
    if (!profile) throw new Error("The fixed TASK-09 QA Super Admin profile does not exist.");
    if (
      profile.accountType !== "super_admin"
      || profile.role !== SUPER_ADMIN_ROLE
      || profile.isSystemAdminAccount !== true
      || profile.hiddenFromPublic !== true
    ) {
      throw new Error("The fixed TASK-09 identity is not the expected synthetic Super Admin; no account was changed.");
    }
    if (profile.accountStatus === "active") return { ok: true, enabled: false };

    const now = Date.now();
    await ctx.db.patch(profile._id, {
      accountStatus: "active",
      suspendedAt: undefined,
      suspendedUntil: undefined,
      updatedAt: now,
    });
    await ctx.db.insert("superAdminAuditLogs", {
      superAdminName: "TASK-09 QA session setup",
      superAdminEmail: "system:task09-qa-super-admin",
      action: "enable_task09_qa_super_admin",
      module: "access",
      targetType: "user",
      targetId: String(profile._id),
      status: "success",
      reason: "Founder-authorized temporary read-only TASK-09 staging QA",
      metadataSafe: { outcome: "reactivated", identity: "task09_qa_super_admin_01" },
      createdAt: now,
    });
    return { ok: true, enabled: true };
  },
});

/** Replace credentials only for the fixed, synthetic TASK-09 QA Super Admin. */
export const recoverTask09QaSuperAdminCredential = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), credentialUpdated: v.boolean() }),
  handler: async (ctx) => {
    assertTask09QaSuperAdminStagingEnvironment();
    const env = process.env;
    const password = String(env.MATCHHAI_TASK09_QA_SUPER_ADMIN_RECOVERY_PASSWORD || "");
    if (env.MATCHHAI_TASK09_QA_SUPER_ADMIN_RECOVERY_ENABLED !== "1" || password.length < 24) {
      throw new Error("TASK-09 QA Super Admin credential recovery is not authorized.");
    }
    if (normalizeEmail(env.SUPER_ADMIN_EMAIL || "") === TASK09_QA_SUPER_ADMIN_EMAIL) {
      throw new Error("The TASK-09 QA identity cannot replace the configured primary Super Admin.");
    }
    const profile = await ctx.db.query("users")
      .withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_EMAIL)).unique();
    if (!profile || profile.accountType !== "super_admin" || profile.role !== SUPER_ADMIN_ROLE
      || profile.isSystemAdminAccount !== true || profile.hiddenFromPublic !== true || !profile.authId) {
      throw new Error("The fixed TASK-09 QA identity is not the expected synthetic Super Admin; no credential was changed.");
    }
    const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user", where: [{ field: "_id", operator: "eq", value: profile.authId }],
    }) as Record<string, unknown> | null;
    if (!authUser || String(authUser.email || "").toLowerCase() !== TASK09_QA_SUPER_ADMIN_EMAIL) {
      throw new Error("The TASK-09 QA authentication identity does not match its fixed profile.");
    }
    const account = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "account", where: [
        { field: "userId", operator: "eq", value: profile.authId },
        { field: "providerId", operator: "eq", value: "credential" },
      ],
    }) as Record<string, unknown> | null;
    const accountId = String(account?._id || "");
    if (!accountId || account?.providerId !== "credential" || String(account.userId || "") !== profile.authId) {
      throw new Error("A matching credential account was not found; no credential was changed.");
    }
    const now = Date.now();
    const passwordHash = await hashPassword(password);
    const updatedAccount = await ctx.runMutation(components.betterAuth.adapter.updateOne, {
      input: { model: "account", where: [{ field: "_id", operator: "eq", value: accountId }],
        update: { password: passwordHash, updatedAt: now } },
    }) as Record<string, unknown> | null;
    if (!updatedAccount || String(updatedAccount._id || "") !== accountId
      || String(updatedAccount.userId || "") !== profile.authId || updatedAccount.providerId !== "credential"
      || typeof updatedAccount.password !== "string"
      || !(await verifyPassword({ hash: updatedAccount.password, password }))) {
      throw new Error("The fixed TASK-09 Better Auth credential did not verify after recovery.");
    }
    await ctx.db.insert("superAdminAuditLogs", {
      superAdminName: "TASK-09 QA credential recovery",
      superAdminEmail: "system:task09-qa-super-admin",
      action: "recover_task09_qa_super_admin_credential",
      module: "access", targetType: "user", targetId: String(profile._id), status: "success",
      reason: "Founder-authorized recovery of the fixed synthetic staging QA account",
      metadataSafe: { outcome: "credential_replaced", identity: "task09_qa_super_admin_01", accountStatus: profile.accountStatus || "active" },
      createdAt: now,
    });
    return { ok: true, credentialUpdated: true };
  },
});

/** Safe internal status projection for before/after staging QA comparisons. */
export const task09QaSuperAdminStatus = internalQuery({
  args: {},
  returns: v.object({
    profile: v.union(v.null(), v.object({
      role: v.union(v.string(), v.null()),
      accountType: v.string(),
      accountStatus: v.string(),
      isSystemAdminAccount: v.boolean(),
      hiddenFromPublic: v.boolean(),
      mustChangePassword: v.boolean(),
      hasWalletFields: v.boolean(),
    })),
    hasAuthUser: v.boolean(),
    authIdentityMatchesProfile: v.boolean(),
    hasCredentialAccount: v.boolean(),
    credentialLinkedToProfile: v.boolean(),
    credentialHashConfigured: v.boolean(),
    claimConsumed: v.boolean(),
    provisioningAuditCount: v.number(),
    disableAuditCount: v.number(),
    existingAdminProfileCount: v.number(),
    existingAdminFingerprint: v.string(),
  }),
  handler: async (ctx) => {
    assertTask09QaSuperAdminStagingEnvironment();
    const [profile, authUser, claim, admins, provisioningAudits, disableAudits] = await Promise.all([
      ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_EMAIL)).unique(),
      ctx.runQuery(components.betterAuth.adapter.findOne, {
        model: "user",
        where: [{ field: "email", operator: "eq", value: TASK09_QA_SUPER_ADMIN_EMAIL }],
      }),
      ctx.db.query("superAdminBootstrapClaims")
        .withIndex("by_bootstrapId", (q) => q.eq("bootstrapId", "task09_qa_super_admin"))
        .unique(),
      Promise.all([
        ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", SUPER_ADMIN_ROLE)).collect(),
        ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", LEGACY_SUPER_ADMIN_ROLE)).collect(),
      ]),
      ctx.db.query("superAdminAuditLogs").withIndex("by_action_createdAt", (q) => q.eq("action", "provision_task09_qa_super_admin")).collect(),
      ctx.db.query("superAdminAuditLogs").withIndex("by_action_createdAt", (q) => q.eq("action", "disable_task09_qa_super_admin")).collect(),
    ]);
    const credentialAccount = profile?.authId ? await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "account", where: [
        { field: "userId", operator: "eq", value: profile.authId },
        { field: "providerId", operator: "eq", value: "credential" },
      ],
    }) as Record<string, unknown> | null : null;
    const authUserId = String((authUser as Record<string, unknown> | null)?._id || "");
    const existingAdmins = admins.flat().filter((row) => row.email !== TASK09_QA_SUPER_ADMIN_EMAIL);
    const fingerprint = existingAdmins.map((row) => [
      String(row._id),
      String(row.authId || ""),
      String(row.role || ""),
      row.accountType,
      row.accountStatus || "active",
      row.isSystemAdminAccount === true ? "1" : "0",
      row.hiddenFromPublic === true ? "1" : "0",
      String(row.updatedAt || row.createdAt || 0),
    ].join(":")).sort().join("|");
    return {
      profile: profile ? {
        role: profile.role || null,
        accountType: profile.accountType,
        accountStatus: profile.accountStatus || "active",
        isSystemAdminAccount: profile.isSystemAdminAccount === true,
        hiddenFromPublic: profile.hiddenFromPublic === true,
        mustChangePassword: profile.mustChangePassword === true,
        hasWalletFields: profile.walletBalance !== undefined || profile.walletHeldBalance !== undefined,
      } : null,
      hasAuthUser: Boolean(authUser),
      authIdentityMatchesProfile: Boolean(authUser && profile?.authId && authUserId === profile.authId
        && String((authUser as Record<string, unknown>).email || "").toLowerCase() === TASK09_QA_SUPER_ADMIN_EMAIL),
      hasCredentialAccount: Boolean(credentialAccount && credentialAccount.providerId === "credential"),
      credentialLinkedToProfile: Boolean(credentialAccount && profile?.authId
        && String(credentialAccount.userId || "") === profile.authId),
      credentialHashConfigured: typeof credentialAccount?.password === "string" && credentialAccount.password.length > 20,
      claimConsumed: Boolean(claim),
      provisioningAuditCount: provisioningAudits.length,
      disableAuditCount: disableAudits.length,
      existingAdminProfileCount: existingAdmins.length,
      existingAdminFingerprint: fingerprint,
    };
  },
});

/**
 * One-time, staging-only role/profile finalization for QA02. The auth identity
 * and credential must already have been created through Better Auth's normal
 * sign-up endpoint; this function never creates or hashes credentials.
 */
export const promoteTask09QaSuperAdmin02 = internalMutation({
  args: {},
  returns: v.object({ ok: v.boolean(), promoted: v.boolean() }),
  handler: async (ctx) => {
    const env = process.env;
    if (
      env.MATCHHAI_TASK09_QA02_DEPLOYMENT !== "dev:ardent-lynx-28"
      || String(env.MATCHHAI_ENV || "").trim().toLowerCase() !== "development"
      || String(env.CONVEX_CLOUD_URL || "").trim() !== "https://ardent-lynx-28.convex.cloud"
      || String(env.CONVEX_SITE_URL || "").trim() !== "https://ardent-lynx-28.convex.site"
    ) throw new Error("TASK-09 QA02 promotion is restricted to ardent-lynx-28 development.");
    if (env.MATCHHAI_TASK09_QA02_PROMOTION_ENABLED !== "1") {
      throw new Error("TASK-09 QA02 promotion is not currently authorized.");
    }
    if (normalizeEmail(env.SUPER_ADMIN_EMAIL || "") === TASK09_QA_SUPER_ADMIN_02_EMAIL) {
      throw new Error("The synthetic QA identity cannot replace the configured primary Super Admin.");
    }
    const claimId = "task09_qa_super_admin_02";
    const priorClaim = await ctx.db.query("superAdminBootstrapClaims")
      .withIndex("by_bootstrapId", (q) => q.eq("bootstrapId", claimId)).unique();
    if (priorClaim) throw new Error("TASK-09 QA02 promotion has already been consumed.");

    const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "user", where: [{ field: "email", operator: "eq", value: TASK09_QA_SUPER_ADMIN_02_EMAIL }],
    }) as Record<string, unknown> | null;
    const authId = String(authUser?._id || "");
    if (!authId || String(authUser?.email || "").toLowerCase() !== TASK09_QA_SUPER_ADMIN_02_EMAIL) {
      throw new Error("The QA02 Better Auth identity is missing or mismatched; no profile was changed.");
    }
    const credential = await ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: "account", where: [
        { field: "userId", operator: "eq", value: authId },
        { field: "providerId", operator: "eq", value: "credential" },
      ],
    }) as Record<string, unknown> | null;
    if (!credential || String(credential.userId || "") !== authId
      || credential.providerId !== "credential" || typeof credential.password !== "string"
      || credential.password.length < 20) {
      throw new Error("A normal Better Auth credential account is required before QA02 promotion.");
    }

    let profile = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", TASK09_QA_SUPER_ADMIN_02_EMAIL)).unique();
    if (profile && String(profile.authId || "") !== authId) {
      throw new Error("The existing QA02 profile is linked to a different authentication identity.");
    }
    const now = Date.now();
    if (!profile) {
      const username = await allocateSuperAdminUsername(ctx, TASK09_QA_SUPER_ADMIN_02_EMAIL);
      const profileId = await ctx.db.insert("users", {
        authId,
        email: TASK09_QA_SUPER_ADMIN_02_EMAIL,
        fullName: String(authUser?.name || "TASK-09 Super Admin QA02"),
        username,
        usernameLower: username.toLowerCase(),
        accountType: "super_admin",
        role: SUPER_ADMIN_ROLE,
        isSystemAdminAccount: true,
        hiddenFromPublic: true,
        accountStatus: "active",
        isOnline: false,
        onboardingCompleted: true,
        onboardingStep: 4,
        mustChangePassword: false,
        passwordChangedAt: now,
        createdBySuperAdmin: "system:task09-qa-super-admin-02",
        phoneValidated: false,
        createdAt: now,
        updatedAt: now,
      });
      profile = await ctx.db.get(profileId);
    } else {
      if (profile.accountStatus === "suspended") throw new Error("QA02 must be active before promotion.");
      if (profile.walletBalance !== undefined || profile.walletHeldBalance !== undefined) {
        throw new Error("QA02 profile has financial fields; no profile was changed.");
      }
      await ctx.db.patch(profile._id, {
        accountType: "super_admin", role: SUPER_ADMIN_ROLE, isSystemAdminAccount: true,
        hiddenFromPublic: true, accountStatus: "active", isOnline: false,
        onboardingCompleted: true, onboardingStep: 4, updatedAt: now,
      });
    }
    if (!profile) throw new Error("Failed to establish the linked QA02 profile.");
    await ctx.db.insert("superAdminBootstrapClaims", {
      bootstrapId: claimId, deploymentId: "dev:ardent-lynx-28", claimedAt: now,
    });
    await ctx.db.insert("superAdminAuditLogs", {
      superAdminName: "Authorized TASK-09 staging QA promotion",
      superAdminEmail: "system:task09-qa-super-admin-02",
      action: "promote_task09_qa_super_admin_02", module: "access", targetType: "user",
      targetId: String(profile._id), status: "success",
      reason: "Founder-authorized creation of the dedicated synthetic QA02 Super Admin",
      metadataSafe: { outcome: "promoted", identity: "task09_qa_super_admin_02", authIdLinked: true, credentialProvider: "credential" },
      createdAt: now,
    });
    return { ok: true, promoted: true };
  },
});

// ============================================
// SUPER ADMIN ACCESS MANAGEMENT
// ============================================
// Secure grant/revoke of the canonical "super_admin" DB role. The authenticated
// caller MUST already be a Super Admin (getAuthenticatedAdmin); the actor is
// never taken from client input. Partners register normally first, then an
// existing Super Admin grants the role here — we never create accounts or
// passwords on this path.

async function resolveSuperAdminTarget(
  ctx: any,
  args: { targetUserId?: Id<"users">; targetEmail?: string },
) {
  if (args.targetUserId) {
    return await ctx.db.get(args.targetUserId);
  }
  const email = normalizeEmail(args.targetEmail || "");
  if (!email) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_email", (q: any) => q.eq("email", email))
    .unique();
}

export const grantSuperAdmin = mutation({
  args: {
    sessionToken: v.string(),
    targetUserId: v.optional(v.id("users")),
    targetEmail: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    if (!args.targetUserId && !args.targetEmail) {
      throw new Error("Provide a target userId or email.");
    }

    const target = await resolveSuperAdminTarget(ctx, args);
    if (!target) throw new Error("Target user not found.");

    const previousRole = target.role ?? null;
    const alreadyCanonical = previousRole === SUPER_ADMIN_ROLE;
    const wasSuperAdmin = isSuperAdminRole(previousRole);
    const now = Date.now();

    if (alreadyCanonical) {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "grant_super_admin",
        module: "access",
        targetType: "user",
        targetId: String(target._id),
        status: "success",
        reason: args.reason,
        metadataSafe: { targetEmail: target.email || null, previousRole, newRole: SUPER_ADMIN_ROLE, noop: true },
      });
      return { ok: true, alreadySuperAdmin: true, normalizedLegacyRole: false };
    }

    // Promotes a normal user OR normalizes a legacy "super-admin" to canonical.
    await ctx.db.patch(target._id, { role: SUPER_ADMIN_ROLE, updatedAt: now });

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "account.role_changed",
      toUid: target._id,
      status: "pending",
      dedupeKey: `account.role_changed:${String(target._id)}:super_admin`,
      dedupePolicy: "replace_active",
      route: "/profile",
      entity: { kind: "user", id: String(target._id) },
      entityId: String(target._id),
      title: "Super Admin access granted",
      body: "Your account has been granted Super Admin access.",
      data: { userId: String(target._id), role: SUPER_ADMIN_ROLE, href: "/profile" },
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: wasSuperAdmin ? "normalize_super_admin_role" : "grant_super_admin",
      module: "access",
      targetType: "user",
      targetId: String(target._id),
      status: "success",
      reason: args.reason,
      metadataSafe: { targetEmail: target.email || null, previousRole, newRole: SUPER_ADMIN_ROLE },
    });

    return { ok: true, alreadySuperAdmin: false, normalizedLegacyRole: wasSuperAdmin };
  },
});

export const revokeSuperAdmin = mutation({
  args: {
    sessionToken: v.string(),
    targetUserId: v.optional(v.id("users")),
    targetEmail: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    if (!args.targetUserId && !args.targetEmail) {
      throw new Error("Provide a target userId or email.");
    }

    const target = await resolveSuperAdminTarget(ctx, args);
    if (!target) throw new Error("Target user not found.");

    // Self-revoke is blocked: another Super Admin must do it. Prevents accidental
    // self-lockout and guarantees a deliberate second actor for de-escalation.
    if (String(admin.profile._id) === String(target._id)) {
      throw new Error("You cannot revoke your own Super Admin access. Ask another Super Admin to do it.");
    }

    if (!isSuperAdminRole(target.role)) {
      const stillEnvAuthorized = isAuthorizedSuperAdmin({ role: undefined }, target.email);
      throw new Error(
        stillEnvAuthorized
          ? "This user has no DB Super Admin role to revoke; their access comes from the env allowlist. Remove their email from the Convex deployment env to revoke it."
          : "This user is not a Super Admin.",
      );
    }

    // Last-admin lockout protection. After this revoke there must remain at least
    // one access path (another DB-role admin, or any active env-allowlist entry).
    const [canonicalAdmins, legacyAdmins] = await Promise.all([
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", SUPER_ADMIN_ROLE)).collect(),
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", LEGACY_SUPER_ADMIN_ROLE)).collect(),
    ]);
    const remainingDbAdmins = [...canonicalAdmins, ...legacyAdmins].filter(
      (user) => String(user._id) !== String(target._id),
    ).length;
    const envAllowlistCount = getSuperAdminAllowlist().filter((entry) => entry.isActive).length;
    if (remainingDbAdmins === 0 && envAllowlistCount === 0) {
      throw new Error(
        "Cannot revoke the last Super Admin. Grant another user or configure an env-allowlist admin first.",
      );
    }

    const previousRole = target.role ?? null;
    const now = Date.now();
    await ctx.db.patch(target._id, { role: undefined, updatedAt: now });

    await ctx.runMutation(internal.notifications.createCanonicalFromServer, {
      type: "account.role_changed",
      toUid: target._id,
      status: "pending",
      dedupeKey: `account.role_changed:${String(target._id)}:revoked`,
      dedupePolicy: "replace_active",
      route: "/profile",
      entity: { kind: "user", id: String(target._id) },
      entityId: String(target._id),
      title: "Super Admin access removed",
      body: "Your Super Admin access has been removed.",
      data: { userId: String(target._id), role: null, href: "/profile" },
    });

    await insertSuperAdminAuditLog(ctx, admin, {
      action: "revoke_super_admin",
      module: "access",
      targetType: "user",
      targetId: String(target._id),
      status: "success",
      reason: args.reason,
      metadataSafe: { targetEmail: target.email || null, previousRole, remainingDbAdmins, envAllowlistCount },
    });

    return { ok: true, remainingDbAdmins, envAllowlistCount };
  },
});

// Read-only overview of who currently has Super Admin access and via which
// mechanism. Returns safe fields only — never password hashes, tokens or
// secrets. Use it to confirm whether Ovais/partners hold a DB role.
export const listSuperAdminAccess = query({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    await getAuthenticatedAdmin(ctx, args.sessionToken);

    const [canonicalAdmins, legacyAdmins] = await Promise.all([
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", SUPER_ADMIN_ROLE)).collect(),
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", LEGACY_SUPER_ADMIN_ROLE)).collect(),
    ]);
    const dbAdmins = [...canonicalAdmins, ...legacyAdmins];
    const dbEmails = new Set(dbAdmins.map((user) => normalizeEmail(user.email || "")));

    const dbRoleAdmins = dbAdmins.map((user) => ({
      userId: String(user._id),
      fullName: user.fullName || user.username || "Unknown user",
      email: user.email || null,
      role: user.role || null,
      isCanonicalRole: user.role === SUPER_ADMIN_ROLE,
      isLegacyRole: user.role === LEGACY_SUPER_ADMIN_ROLE,
      accountType: user.accountType || null,
      accountStatus: user.accountStatus || "active",
      createdAt: user.createdAt ?? null,
      lastActiveAt: user.lastActiveAt ?? null,
      source: resolveSuperAdminAccessSource(user, user.email) || "db_role",
      mustChangePassword: user.mustChangePassword === true,
      passwordChangedAt: user.passwordChangedAt ?? null,
      // Separate-account markers so the access overview can distinguish a
      // provisioned admin account from an upgraded/legacy one.
      isSystemAdminAccount: user.isSystemAdminAccount === true,
      hiddenFromPublic: user.hiddenFromPublic === true,
      isSeparateAccount: user.accountType === "super_admin",
    }));

    const allowlist = getSuperAdminAllowlist();
    const envAllowlistAdmins = await Promise.all(
      allowlist
        .filter((entry) => entry.isActive && !dbEmails.has(entry.email))
        .map(async (entry) => {
          const user = await ctx.db
            .query("users")
            .withIndex("by_email", (q) => q.eq("email", entry.email))
            .unique();
          return {
            displayName: entry.displayName,
            email: entry.email,
            role: SUPER_ADMIN_ROLE,
            source: "env_allowlist" as const,
            // Whether a normal account already exists for this allowlisted email,
            // so an admin can decide to migrate it to a DB role. No PII beyond
            // email (already an access identifier) is returned.
            hasMatchingAccount: Boolean(user),
            userId: user ? String(user._id) : null,
            accountStatus: user?.accountStatus || null,
            lastActiveAt: user?.lastActiveAt ?? null,
          };
        }),
    );

    return {
      dbRoleAdmins,
      envAllowlistAdmins,
      summary: {
        dbRoleCount: dbRoleAdmins.length,
        canonicalRoleCount: dbRoleAdmins.filter((entry) => entry.isCanonicalRole).length,
        legacyRoleCount: dbRoleAdmins.filter((entry) => entry.isLegacyRole).length,
        envAllowlistCount: allowlist.filter((entry) => entry.isActive).length,
        envAllowlistOnlyCount: envAllowlistAdmins.length,
      },
    };
  },
})

export const listSuperAdminAccessAudited = mutation({
  args: { sessionToken: v.string() },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);

    const [canonicalAdmins, legacyAdmins] = await Promise.all([
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", SUPER_ADMIN_ROLE)).collect(),
      ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", LEGACY_SUPER_ADMIN_ROLE)).collect(),
    ]);
    const dbAdmins = [...canonicalAdmins, ...legacyAdmins];
    const dbEmails = new Set(dbAdmins.map((user) => normalizeEmail(user.email || "")));

    const dbRoleAdmins = dbAdmins.map((user) => ({
      userId: String(user._id),
      fullName: user.fullName || user.username || "Unknown user",
      email: user.email || null,
      role: user.role || null,
      isCanonicalRole: user.role === SUPER_ADMIN_ROLE,
      isLegacyRole: user.role === LEGACY_SUPER_ADMIN_ROLE,
      accountType: user.accountType || null,
      accountStatus: user.accountStatus || "active",
      createdAt: user.createdAt ?? null,
      lastActiveAt: user.lastActiveAt ?? null,
      source: resolveSuperAdminAccessSource(user, user.email) || "db_role",
      mustChangePassword: user.mustChangePassword === true,
      passwordChangedAt: user.passwordChangedAt ?? null,
      // Separate-account markers so the access overview can distinguish a
      // provisioned admin account from an upgraded/legacy one.
      isSystemAdminAccount: user.isSystemAdminAccount === true,
      hiddenFromPublic: user.hiddenFromPublic === true,
      isSeparateAccount: user.accountType === "super_admin",
    }));

    const allowlist = getSuperAdminAllowlist();
    const envAllowlistAdmins = await Promise.all(
      allowlist
        .filter((entry) => entry.isActive && !dbEmails.has(entry.email))
        .map(async (entry) => {
          const user = await ctx.db
            .query("users")
            .withIndex("by_email", (q) => q.eq("email", entry.email))
            .unique();
          return {
            displayName: entry.displayName,
            email: entry.email,
            role: SUPER_ADMIN_ROLE,
            source: "env_allowlist" as const,
            // Whether a normal account already exists for this allowlisted email,
            // so an admin can decide to migrate it to a DB role. No PII beyond
            // email (already an access identifier) is returned.
            hasMatchingAccount: Boolean(user),
            userId: user ? String(user._id) : null,
            accountStatus: user?.accountStatus || null,
            lastActiveAt: user?.lastActiveAt ?? null,
          };
        }),
    );

    const result = {
      dbRoleAdmins,
      envAllowlistAdmins,
      summary: {
        dbRoleCount: dbRoleAdmins.length,
        canonicalRoleCount: dbRoleAdmins.filter((entry) => entry.isCanonicalRole).length,
        legacyRoleCount: dbRoleAdmins.filter((entry) => entry.isLegacyRole).length,
        envAllowlistCount: allowlist.filter((entry) => entry.isActive).length,
        envAllowlistOnlyCount: envAllowlistAdmins.length,
      },
    };
    await insertSuperAdminAuditLog(ctx, admin, {
      action: "view_super_admin_access_configuration",
      module: "super_admin",
      status: "success",
      metadataSafe: {
        scope: "access_overview",
        dbRoleCount: result.summary.dbRoleCount,
        envAllowlistCount: result.summary.envAllowlistCount,
        envAllowlistOnlyCount: result.summary.envAllowlistOnlyCount,
      },
    });
    return result;
  },
});

// Partner Super Admin onboarding — SEPARATE operational accounts model.
//
// Super Admin accounts are a distinct account type (accountType "super_admin"),
// NOT upgraded player accounts. This flow creates missing partner admin accounts
// and verifies existing ones. It NEVER upgrades or modifies an existing player
// account that happens to share an email — that case is reported as a conflict.
//
// Password safety (never hardcoded, returned, logged or stored in plaintext):
//   - the temporary first-login password is read ONLY from the server-side env
//     var SUPER_ADMIN_BOOTSTRAP_TEMP_PASSWORD (dev/staging convenience);
//   - if it is not configured, NO accounts are created;
//   - created accounts are flagged mustChangePassword so the existing forced
//     password-change gate forces a change before the Super Admin panel opens.
// Emails are NOT secret (already named in the allowlist config).
const PARTNER_SUPER_ADMIN_EMAILS = [
  "zeerak@matchhai.com",
  "junaid@matchhai.com",
  "saad@matchhai.com",
  "ehteshan@matchhai.com",
  "mubeen@matchhai.com",
] as const;

// Email that must never be touched by the bootstrap flow (already provisioned
// and working). Kept here as a hard guard even if passed in the emails arg.
const PRIMARY_SUPER_ADMIN_PROTECTED_EMAIL = "ovais@matchhai.com";

type PartnerBootstrapStatus =
  | "created"
  | "already_exists"
  | "conflict_existing_player_account"
  | "missing_temp_password_env"
  | "failed"
  | "skipped_protected";

const PARTNER_BOOTSTRAP_MESSAGES: Record<PartnerBootstrapStatus, string> = {
  created: "Super Admin account created. The partner must change the temporary password on first login.",
  already_exists: "Super Admin account already exists.",
  conflict_existing_player_account: "Player account exists with this email. Admin account not created.",
  missing_temp_password_env: "Temporary bootstrap password is not configured.",
  failed: "Could not create this Super Admin account.",
  skipped_protected: "Primary Super Admin account is managed separately and was left untouched.",
};

function readBootstrapTempPassword() {
  return String(process.env.SUPER_ADMIN_BOOTSTRAP_TEMP_PASSWORD || "");
}

// Pick a username that does not collide with any existing account (super admins
// are hidden from username lookup, but `by_usernameLower` is read with .unique()
// elsewhere, so duplicates would break those reads).
async function allocateSuperAdminUsername(ctx: any, email: string) {
  const base = normalizeUsername(email.split("@")[0] || "admin").replace(/[^a-z0-9_]/g, "") || "admin";
  let candidate = base;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_usernameLower", (q: any) => q.eq("usernameLower", candidate))
      .unique();
    if (!existing) return candidate;
    const suffix = Math.floor(Math.random() * 1e6).toString(36);
    candidate = `${base}_${suffix}`;
  }
  return `${base}_${Date.now().toString(36)}`;
}

// Creates a brand-new SEPARATE Super Admin account (Better Auth user + credential
// + hidden users profile). The temp password is supplied by the caller from env
// and is never returned or logged.
async function createSeparateSuperAdminAccount(
  ctx: any,
  args: { email: string; tempPassword: string; actorEmail: string; mustChangePassword?: boolean },
) {
  const now = Date.now();
  const authPassword = await hashPassword(args.tempPassword);
  const displayName = args.email.split("@")[0] || "Partner Super Admin";
  const username = await allocateSuperAdminUsername(ctx, args.email);

  const authUser = await ctx.runMutation(components.betterAuth.adapter.create, {
    input: {
      model: "user",
      data: {
        email: args.email,
        name: displayName,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
  });
  const authUserId = String((authUser as any).id || (authUser as any)?._id || "");
  if (!authUserId) throw new Error("Failed to create Better Auth user.");

  await ctx.runMutation(components.betterAuth.adapter.create, {
    input: {
      model: "account",
      data: {
        accountId: authUserId,
        providerId: "credential",
        password: authPassword,
        userId: authUserId,
        createdAt: now,
        updatedAt: now,
      },
    },
  });

  const userId = await ctx.db.insert("users", {
    authId: authUserId,
    email: args.email,
    fullName: displayName,
    username,
    usernameLower: username,
    // Separate admin account type — excluded from every player/zone surface.
    accountType: "super_admin",
    isOnline: false,
    // No player onboarding / games / KYC / wallet / phone for admin accounts.
    onboardingCompleted: true,
    onboardingStep: 4,
    role: SUPER_ADMIN_ROLE,
    isSystemAdminAccount: true,
    hiddenFromPublic: true,
    accountStatus: "active",
    mustChangePassword: args.mustChangePassword ?? true,
    passwordChangedAt: (args.mustChangePassword ?? true) ? null : now,
    createdBySuperAdmin: args.actorEmail,
    phoneValidated: false,
    createdAt: now,
    updatedAt: now,
  });

  return userId;
}

export const bootstrapPartnerSuperAdmins = mutation({
  args: {
    sessionToken: v.string(),
    // Defaults to the known partner list; callers may pass a custom set.
    emails: v.optional(v.array(v.string())),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await getAuthenticatedAdmin(ctx, args.sessionToken);
    const actorEmail = normalizeEmail(admin.authUser?.email || admin.profile?.email || "");

    const inputEmails = (args.emails && args.emails.length > 0
      ? args.emails
      : [...PARTNER_SUPER_ADMIN_EMAILS]
    ).map(normalizeEmail).filter(Boolean);
    const emails = Array.from(new Set(inputEmails));

    const makeResult = (email: string, status: PartnerBootstrapStatus) => ({
      email,
      status,
      message: PARTNER_BOOTSTRAP_MESSAGES[status],
    });

    // No temp password configured → create nothing, report a safe config error
    // for every requested email. Never reveal whether the value exists elsewhere.
    const tempPassword = readBootstrapTempPassword();
    if (!tempPassword) {
      await insertSuperAdminAuditLog(ctx, admin, {
        action: "bootstrap_partner_super_admin",
        module: "access",
        status: "failed",
        reason: args.reason,
        metadataSafe: { outcome: "missing_temp_password_env", requested: emails.length },
      });
      return {
        ok: false,
        configured: false,
        message: PARTNER_BOOTSTRAP_MESSAGES.missing_temp_password_env,
        results: emails.map((email) => makeResult(email, "missing_temp_password_env")),
      };
    }

    const results: Array<{ email: string; status: PartnerBootstrapStatus; message: string }> = [];

    for (const email of emails) {
      // Never touch the primary super admin via this flow.
      if (email === PRIMARY_SUPER_ADMIN_PROTECTED_EMAIL) {
        results.push(makeResult(email, "skipped_protected"));
        continue;
      }

      try {
        const profile = await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", email))
          .unique();

        if (profile) {
          // An existing SEPARATE super admin account (by role or admin markers)
          // is left as-is. We never re-create or duplicate.
          const isAdminAccount =
            isSuperAdminRole(profile.role) ||
            profile.accountType === "super_admin" ||
            profile.isSystemAdminAccount === true;
          if (isAdminAccount) {
            results.push(makeResult(email, "already_exists"));
            await insertSuperAdminAuditLog(ctx, admin, {
              action: "bootstrap_partner_super_admin",
              module: "access",
              targetType: "user",
              targetId: String(profile._id),
              status: "success",
              reason: args.reason,
              metadataSafe: { targetEmail: email, outcome: "already_exists" },
            });
            continue;
          }

          // A normal player/zone account exists with this email. Do NOT upgrade
          // or merge — report a conflict and leave it untouched.
          results.push(makeResult(email, "conflict_existing_player_account"));
          await insertSuperAdminAuditLog(ctx, admin, {
            action: "bootstrap_partner_super_admin",
            module: "access",
            targetType: "user",
            targetId: String(profile._id),
            status: "denied",
            reason: args.reason,
            metadataSafe: {
              targetEmail: email,
              outcome: "conflict_existing_player_account",
              existingAccountType: profile.accountType ?? null,
            },
          });
          continue;
        }

        // No profile row. If a Better Auth user already owns this email we cannot
        // safely create a fresh credential account — treat as a conflict rather
        // than silently linking/merging.
        const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
          model: "user",
          where: [{ field: "email", operator: "eq", value: email }],
        });
        if (authUser) {
          results.push(makeResult(email, "conflict_existing_player_account"));
          await insertSuperAdminAuditLog(ctx, admin, {
            action: "bootstrap_partner_super_admin",
            module: "access",
            status: "denied",
            reason: args.reason,
            metadataSafe: { targetEmail: email, outcome: "conflict_existing_auth_account" },
          });
          continue;
        }

        const userId = await createSeparateSuperAdminAccount(ctx, { email, tempPassword, actorEmail });
        results.push(makeResult(email, "created"));
        await insertSuperAdminAuditLog(ctx, admin, {
          action: "bootstrap_partner_super_admin",
          module: "access",
          targetType: "user",
          targetId: String(userId),
          status: "success",
          reason: args.reason,
          metadataSafe: { targetEmail: email, outcome: "created", mustChangePassword: true, accountType: "super_admin" },
        });
      } catch (error: any) {
        results.push(makeResult(email, "failed"));
        await insertSuperAdminAuditLog(ctx, admin, {
          action: "bootstrap_partner_super_admin",
          module: "access",
          status: "failed",
          reason: args.reason,
          // Only a coarse error class is logged — never the password or stack.
          metadataSafe: { targetEmail: email, outcome: "failed" },
        });
      }
    }

    return {
      ok: true,
      configured: true,
      // No temporary password is ever returned to the caller.
      passwordSetupMethod: "env_temp_password_forced_change" as const,
      results,
    };
  },
});
