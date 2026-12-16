import { convex } from "../../lib/convex";
import { api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";
import { authClient } from "../../lib/auth-client";
import { Zone } from "./zoneService";
import { getUserFacingErrorMessage } from "../../utils/userFacingErrors";
import { setLocalBadgeCount } from "../localNotifications";

export type SuperAdminSummary = {
  counts: {
    users: number;
    zones: number;
    reports: number;
    matchrooms: number;
    teams: number;
  };
  users: {
    active30d: number;
    activeSource?: string;
    players: number;
    zoneAdmins: number;
    superAdmins: number;
  };
  zones: {
    pending: number;
    pendingMigration: number;
    active: number;
    rejected: number;
    suspended: number;
  };
  reports: {
    pending: number;
    reviewed: number;
    resolved: number;
  };
  matchrooms: {
    open: number;
    inProgress: number;
    completed: number;
  };
  revenue?: {
    total: number;
    currency: string;
  };
  platformRevenue?: {
    last30Days: number;
    commissionRecognized: number;
    commissionReversed: number;
    cancellationFees: number;
    currency: string;
    windowStartAt: number;
    recordedEventCount: number;
  };
  badges?: {
    pendingZones?: number;
    pendingZonesCapped?: boolean;
    pendingKyc?: number;
    pendingKycCapped?: boolean;
    supportNeedsAttention?: number;
    supportNeedsAttentionCapped?: boolean;
    pendingReports?: number;
    pendingWithdrawals?: number;
    pendingWithdrawalsCapped?: boolean;
    unreadNotifications?: number;
    unreadNotificationsCapped?: boolean;
  };
};

export type SuperAdminUser = {
  id: string;
  _id: string;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  accountType: "player" | "zone" | "super_admin";
  role?: string;
  accountStatus?: "active" | "suspended";
  kycVerificationStatus?:
    | "not_started"
    | "pending"
    | "in_progress"
    | "in_review"
    | "verified"
    | "rejected"
    | "expired";
  kycVerifiedAt?: number | null;
  suspendedAt?: number | null;
  suspendedUntil?: number | null;
  suspensionReason?: string | null;
  accountDeletionJobId?: string;
  accountDeletionStatus?: "queued" | "running" | "blocked" | "failed" | "completed";
  accountDeletionStage?: string;
  accountDeletionError?: string;
  accountDeletionUpdatedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export type SuperAdminReportModerationNote = {
  id: string;
  note: string;
  action?: string;
  authorUid?: string | null;
  authorName?: string | null;
  createdAt: number;
};

export type SuperAdminReport = {
  id: string;
  _id: string;
  type:
    | "matchroom_complaint"
    | "user_report"
    | "zone_complaint"
    | "friend_chat_message_report"
    | "matchroom_chat_message_report"
    | "team_challenge_chat_message_report"
    | "team_report";
  status: "pending" | "reviewed" | "resolved";
  reason: string;
  description?: string;
  game?: string;
  createdAt: number;
  updatedAt: number;
  reporterName: string;
  reportedUserName?: string | null;
  reportedUserId?: string | null;
  reportedUserStatus?: "active" | "suspended" | null;
  zoneId?: string | null;
  zoneName?: string | null;
  zoneStatus?: string | null;
  branchId?: string | null;
  branchLabel?: string | null;
  matchroomId?: string | null;
  matchroomTitle?: string | null;
  matchroomStatus?: string | null;
  source?: string | null;
  targetType?: string | null;
  targetReference?: string | null;
  chatContextLabel?: string | null;
  chatroomId?: string | null;
  chatMessageId?: string | null;
  teamChallengeChatId?: string | null;
  teamChallengeChatMessageId?: string | null;
  supportConversationId?: string | null;
  supportTicketId?: string | null;
  messagePreview?: string | null;
  targetMissing?: boolean | null;
  reviewedByUid?: string | null;
  reviewedAt?: number | null;
  reviewedByName?: string | null;
  reviewerNote?: string | null;
  resolvedByUid?: string | null;
  resolvedAt?: number | null;
  resolvedByName?: string | null;
  resolutionSummary?: string | null;
  moderationNotes?: SuperAdminReportModerationNote[] | null;
  flaggedForReview?: boolean | null;
  flaggedAt?: number | null;
};

export type SuperAdminSupportTicketStatus = "open" | "in_review" | "resolved";

export type SuperAdminSupportTicket = {
  id: string;
  _id: string;
  reference: string;
  caseType?: "booking_support";
  bookingCaseStatus?: string;
  bookingCasePreservationHold?: { active: boolean; placedAt: number; reason: string; releasedAt?: number; releaseReason?: string } | null;
  bookingCaseCategory?: string;
  bookingCaseWindowEndsAt?: number;
  bookingCaseDecisionReason?: string;
  bookingCaseRefundStatus?: string;
  bookingCaseRefundAmount?: number;
  bookingCaseContribution?: { intentId?: string; amount: number; currency: string; heldStatus: string; heldReference?: string };
  bookingEvents?: Array<{ id: string; actorId?: string; visibility: "public" | "internal"; eventType: string; message: string; createdAt: number }>;
  bookingEvidence?: Array<{ url: string | null; deletedAt?: number | null; mimeType: string; size: number; width: number; height: number; createdAt: number }>;
  userRole?: string;
  category?: string;
  subcategory?: string;
  intent?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  issueSummary: string;
  suggestedAdminAction?: string;
  relatedMatchroomId?: string;
  relatedPaymentId?: string;
  relatedBookingId?: string;
  relatedTeamId?: string;
  relatedZoneId?: string;
  conversationId?: string;
  assignedAdminId?: string;
  assignedAdminName?: string;
  lastAdminResponseAt?: number;
  lastUserResponseAt?: number;
  resolutionSummary?: string;
  internalTags?: string[];
  status: SuperAdminSupportTicketStatus;
  source: "help_support_chat" | "help_support_ai_agent";
  createdAt: number;
  updatedAt: number;
  userDisplayName?: string;
  userEmail?: string;
  excerptPreview?: string;
  accountDeletionJob?: {
    id: string;
    status: "queued" | "running" | "blocked" | "failed" | "completed";
    stage: string;
    error?: string | null;
    attempts: number;
    updatedAt: number;
    completedAt?: number | null;
  } | null;
  conversationExcerpt?: Array<{
    role: "user" | "assistant";
    text: string;
  }>;
  metadataSummary?: {
    knownNonSensitiveDetails?: Record<string, unknown>;
    emailStatus?: string;
    aiSummary?: string;
    user?: Record<string, unknown>;
    zones?: Array<Record<string, unknown>>;
    recentPayments?: Array<Record<string, unknown>>;
    recentMatchrooms?: Array<Record<string, unknown>>;
    recentReports?: Array<Record<string, unknown>>;
  };
  internalNotes?: Array<{
    id: string;
    author: "agent" | "admin" | "system";
    adminId?: string;
    text: string;
    createdAt: number;
  }>;
  conversationMessages?: Array<{
    id: string;
    role: "user" | "assistant" | "system" | "admin";
    text: string;
    createdAt: number;
    metadata?: Record<string, unknown>;
  }>;
};

export type SuperAdminNotificationTab = "unread" | "read";

export type SuperAdminNotification = {
  id: string;
  _id: string;
  type: string;
  status: string;
  title: string;
  body: string;
  route?: string | null;
  data?: Record<string, unknown> | null;
  isRead: boolean;
  isArchived: boolean;
  createdAt: number;
  updatedAt: number;
};

export type EasypaisaAdminTransaction = {
  id: string;
  _id: string;
  kind: "booking_intent" | "wallet_topup";
  amount: number;
  currency: string;
  orderRefNum: string;
  status: string;
  accountOwnerName?: string;
  providerStatus?: string | null;
  providerDescription?: string | null;
  providerReference?: string | null;
  processedAt?: number | null;
  lastError?: string | null;
  callbackCount: number;
  createdAt: number;
  updatedAt: number;
  providerPayload: {
    rest?: any;
    ipn?: any;
    hosted?: any;
    lastProviderStatus?: string | null;
    lastSyncAt?: number | null;
    flow?: string | null;
  };
};

export type AdminPaymentReconciliation = {
  paidNoWalletTx: boolean;
  walletTxWithoutPaid: boolean;
  bookingIntentUnpaidButPaymentPaid: boolean;
  pendingPastExpiry: boolean;
  failedButWalletTxExists: boolean;
};

export type AdminPaymentStatus =
  | "created"
  | "redirected"
  | "token_received"
  | "pending"
  | "paid"
  | "failed"
  | "expired"
  | "cancelled";

export type AdminPaymentListItem = {
  id: string;
  _id: string;
  paymentTransactionId: string;
  orderRefNum: string;
  kind: "booking_intent" | "wallet_topup";
  status: AdminPaymentStatus | string;
  amount: number;
  currency: string;
  createdAt: number;
  updatedAt: number;
  processedAt?: number | null;
  expiresAt?: number | null;
  providerStatus?: string | null;
  providerReference?: string | null;
  providerDescription?: string | null;
  accountOwnerName?: string;
  bookingIntentId?: string | null;
  lastError?: string | null;
  callbackCount: number;
  providerPayload: {
    lastProviderStatus?: string | null;
    lastSyncAt?: number | null;
    flow?: string | null;
  };
  reconciliation?: AdminPaymentReconciliation | null;
};

export type AdminPaymentsQueryInput = {
  status?: AdminPaymentStatus;
  kind?: "booking_intent" | "wallet_topup";
  dateFrom?: number;
  dateTo?: number;
  amountMin?: number;
  amountMax?: number;
  search?: string;
  includeReconciliation?: boolean;
  limit?: number;
};

export type AdminPayFastIpnReviewRow = {
  id: string;
  attemptId: string | null;
  attemptStatus: "created" | "redirected" | "token_received" | "pending" | "paid" | "failed" | "expired" | "cancelled" | null;
  attemptAmountMinor: number | null;
  attemptCurrency: string | null;
  basketId: string | null;
  transactionId: string;
  state: "needs_review" | "conflict";
  currency: string;
  reportedAmount: string;
  transactionAmount: string | null;
  errorCode: string;
  qrType: string | null;
  amountBinding: "common_hash_only" | "static_qr";
  amountMatchesQuote: boolean | null;
  issueCodes: string[];
  hasValidationData: boolean;
  deliveryCount: number;
  conflictCount: number;
  firstReceivedAt: number;
  lastReceivedAt: number;
  ownerDisplayName: string;
};

export type SuperAdminPaymentDetail = {
  paymentTransaction: {
    _id: string;
    orderRefNum: string;
    kind: "booking_intent" | "wallet_topup";
    status: string;
    amount: number;
    currency: string;
    provider: string;
    paymentMethod?: string | null;
    providerReference?: string | null;
    providerStatus?: string | null;
    providerDescription?: string | null;
    providerDescriptionTruncated?: boolean;
    createdAt: number;
    expiresAt?: number | null;
    processedAt?: number | null;
    updatedAt: number;
    callbackCount: number;
    lastCallbackAt?: number | null;
    lastError?: string | null;
  };
  providerContext: {
    flow?: string | null;
    lastSyncAt?: number | null;
    lastProviderStatus?: string | null;
    anomaly?: {
      reason?: string | null;
      source?: string | null;
      expectedOrderRefNum?: string | null;
      providerOrderRef?: string | null;
      expectedAmount?: number | null;
      providerAmount?: number | null;
      detectedAt?: number | null;
    } | null;
  };
  linkedWalletTransaction?: {
    _id: string;
    type: string;
    status: string;
    amount: number;
    createdAt: number;
    reference?: string | null;
    metadataSource?: string | null;
  } | null;
  linkedBookingIntent?: {
    _id: string;
    matchroomId: string;
    paymentStatus: string;
    pricingTotalCost?: number | null;
    createdAt: number;
  } | null;
  linkedMatchroom?: {
    _id: string;
    title: string;
    status: string;
    scheduledDate?: string | null;
    scheduledTime?: string | null;
    scheduledStartAt?: number | null;
    createdAt: number;
  } | null;
  linkedUser?: {
    _id: string;
    displayName: string;
    username?: string | null;
    emailMasked?: string | null;
  } | null;
  support: {
    orderRefNum: string;
    paymentTransactionId: string;
    walletTransactionId?: string | null;
    bookingIntentId?: string | null;
    matchroomId?: string | null;
    userId: string;
  };
  reconciliation: {
    paymentPaidNoWalletTx: boolean;
    walletTxWithoutPaid: boolean;
    bookingIntentUnpaidButPaymentPaid: boolean;
    paymentFailedButWalletTxExists: boolean;
    paymentPendingPastExpiry: boolean;
    bookingIntentMissing: boolean;
    matchroomMissing: boolean;
    messages: string[];
  };
};

export type SuperAdminWithdrawalStatus = "pending" | "completed" | "failed";

export type SuperAdminWithdrawalRequest = {
  id: string;
  _id: string;
  userId: string;
  amount: number;
  status: SuperAdminWithdrawalStatus;
  reference?: string | null;
  createdAt: number;
  branchId?: string | null;
  branchName?: string | null;
  venueName?: string | null;
  bankName?: string | null;
  accountNumberMasked?: string | null;
  accountNumberLast4?: string | null;
  accountNumberFull?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  ownerPhone?: string | null;
  ownerCity?: string | null;
  ownerKycStatus?: string | null;
  ownerAccountStatus?: string | null;
  availableBalance?: number | null;
  zoneName?: string | null;
  zoneStatus?: string | null;
  zoneCity?: string | null;
  adminDecision?: "approved" | "rejected" | null;
  decidedAt?: number | null;
  rejectionReason?: string | null;
};

export type SuperAdminZoneFinanceSummary = {
  id: string;
  zoneId?: string | null;
  zoneName: string;
  zoneAdminId?: string | null;
  zoneAdminName?: string | null;
  zoneAdminEmail?: string | null;
  earnedToday: number;
  earnedThisWeek: number;
  earnedThisMonth: number;
  withdrawnToday: number;
  withdrawnThisWeek: number;
  withdrawnThisMonth: number;
  pendingWithdrawalAmount: number;
  availableBalance?: number | null;
  lastWithdrawalAt?: number | null;
};

export type SuperAdminZoneFinanceResult = {
  rows: SuperAdminZoneFinanceSummary[];
  capped?: boolean;
  periodStarts?: {
    today: number;
    week: number;
    month: number;
    timezone: string;
    weekStartsOn: string;
  };
};

export type SuperAdminWithdrawalDecisionResult = {
  ok: true;
  changed: boolean;
  status?: SuperAdminWithdrawalStatus;
} | {
  ok: false;
  message: string;
};

export type SuperAdminMatchroomLifecycle =
  | "created_open"
  | "waiting_lobby_fill"
  | "waiting_zone_approval"
  | "confirmed"
  | "in-progress"
  | "completed"
  | "cancelled_expired";

export type SuperAdminMatchroom = {
  id: string;
  _id: string;
  title: string;
  game: string;
  location: string;
  status: string;
  lifecycleStatus: SuperAdminMatchroomLifecycle;
  paymentStatus?: string | null;
  zoneAdminApproved?: boolean | null;
  broadcastRequestStatus?: string | null;
  resultVerificationStatus?: string | null;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  scheduledStartAt?: number | null;
  currentPlayers?: number;
  maxPlayers?: number;
  hostName?: string;
  hostUserName?: string | null;
  matchCode?: string | null;
  description?: string | null;
  zoneName?: string | null;
  players?: any[];
  slotsA?: any[];
  slotsB?: any[];
  pricing?: any;
  createdAt: number;
  updatedAt: number;
};

export type SuperAdminIdentityVerification = {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string | null;
  role: string;
  provider: "didit";
  workflowId: string;
  status: string;
  submittedAt: number;
  verifiedAt?: number | null;
  rejectedAt?: number | null;
  rejectionReason?: string | null;
  emailVerificationStatus?: string | null;
  idVerificationStatus?: string | null;
  livenessStatus?: string | null;
  faceMatchStatus?: string | null;
  amlStatus?: string | null;
  ipAnalysisStatus?: string | null;
};

export type SuperAdminAuditLog = {
  id: string;
  superAdminUserId?: string | null;
  superAdminAuthId?: string | null;
  superAdminName: string;
  superAdminEmail: string;
  action: string;
  module: string;
  targetType?: string | null;
  targetId?: string | null;
  status: "success" | "failed" | "denied";
  reason?: string | null;
  metadataSafe?: Record<string, unknown> | null;
  createdAt: number;
};

export type SuperAdminAllowlistEntry = {
  displayName: string;
  email: string;
  role: "super_admin";
  permissions: string[];
  isActive: boolean;
};

type Result<T> = { ok: true; data: T } | { ok: false; message: string };
type BasicResult = { ok: true; message?: string } | { ok: false; message: string };
export type SuperAdminPageResult<T> = {
  page: T[];
  isDone: boolean;
  continueCursor: string | null;
  total?: number;
  capped?: boolean;
};

type CacheEntry<T> = {
  expiresAt: number;
  data: T;
};

const SUPER_ADMIN_CACHE_TTL_MS = 20 * 1000;
const superAdminCache = new Map<string, CacheEntry<unknown>>();

async function getRequiredSessionToken() {
  const { data } = await authClient.getSession();
  const token = data?.session?.token;
  if (!token) {
    throw new Error("Not signed in");
  }
  return token;
}
function readCache<T>(key: string): T | null {
  const entry = superAdminCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    superAdminCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function writeCache<T>(key: string, data: T) {
  superAdminCache.set(key, {
    expiresAt: Date.now() + SUPER_ADMIN_CACHE_TTL_MS,
    data,
  });
}

function clearSuperAdminCache() {
  superAdminCache.clear();
}

async function recordSuperAdminAuditSafe(input: {
  action: string;
  module: string;
  targetType?: string;
  targetId?: string;
  status?: "success" | "failed" | "denied";
  reason?: string;
  metadataSafe?: Record<string, unknown>;
}) {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.recordSuperAdminAudit, {
      sessionToken,
      action: input.action,
      module: input.module,
      targetType: input.targetType,
      targetId: input.targetId,
      status: input.status || "success",
      reason: input.reason,
      metadataSafe: input.metadataSafe,
    });
  } catch {
    // Audit failures must not break admin read flows.
  }
}

export async function recordSuperAdminRouteAccess(route = "/super-admin"): Promise<void> {
  await recordSuperAdminAuditSafe({
    action: "super_admin_route_access",
    module: "super_admin",
    status: "success",
    metadataSafe: { route },
  });
}

export async function recordSuperAdminAccessDenied(route = "/super-admin", reason = "not_authorized"): Promise<void> {
  await recordSuperAdminAuditSafe({
    action: "super_admin_access_denied",
    module: "super_admin",
    status: "denied",
    reason,
    metadataSafe: { route },
  });
}

async function getCachedOrLoad<T>(
  key: string,
  loader: () => Promise<T>,
  options?: { forceRefresh?: boolean },
) {
  if (options?.forceRefresh) {
    const data = await loader();
    writeCache(key, data);
    return data;
  }
  const cached = readCache<T>(key);
  if (cached) {
    return cached;
  }
  const data = await loader();
  writeCache(key, data);
  return data;
}

function mapZone(doc: any): Zone {
  return {
    id: doc.id || doc._id,
    ...doc,
    ownerFullName: doc.ownerFullName || doc.ownerUsername,
    venueBrandName: doc.venueBrandName || doc.name,
    contactPhone: doc.contactPhone || doc.phone,
  } as Zone;
}

export async function getDashboardSummary(): Promise<Result<SuperAdminSummary>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const summary = await convex.mutation(api.admin.getDashboardSummaryAudited, { sessionToken });
    return { ok: true, data: summary };
  } catch (error: any) {
    console.error("[superAdminService] getDashboardSummary failed");
    return { ok: false, message: "Failed to load dashboard summary." };
  }
}

export async function getZones(
  status?: "pending-review" | "approved_pending_migration" | "active" | "rejected" | "suspended"
): Promise<Result<Zone[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const zones = await convex.mutation(api.admin.listZonesAudited, {
      sessionToken,
      status,
      limit: 100,
    });
    return { ok: true, data: zones.map(mapZone) };
  } catch (error: any) {
    console.error("[superAdminService] getZones failed");
    return { ok: false, message: "Failed to load zones." };
  }
}

export async function getZonesPage(input?: {
  status?: "pending-review" | "approved_pending_migration" | "active" | "rejected" | "suspended";
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<Zone>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listZonesPageAudited, {
      sessionToken,
      status: input?.status,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: ((result?.page || []) as any[]).map(mapZone),
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getZonesPage failed");
    return { ok: false, message: "Failed to load zones." };
  }
}

export async function getPendingZones(): Promise<Result<Zone[]>> {
  return getZones("pending-review");
}

export async function getAdminZoneById(
  zoneId: string
): Promise<Result<Zone | null>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const zone = await convex.mutation(api.admin.getZoneByIdAudited, {
      sessionToken,
      zoneId: zoneId as Id<"zones">,
    });
    return { ok: true, data: zone ? mapZone(zone) : null };
  } catch (error: any) {
    console.error("[superAdminService] getAdminZoneById failed");
    return { ok: false, message: "Failed to load zone." };
  }
}

export async function getUsers(
  accountType?: "player" | "zone"
): Promise<Result<SuperAdminUser[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const users = await convex.mutation(api.admin.listUsersAudited, {
      sessionToken,
      accountType,
      limit: 150,
    });
    return { ok: true, data: users as SuperAdminUser[] };
  } catch (error: any) {
    console.error("[superAdminService] getUsers failed");
    return { ok: false, message: "Failed to load users." };
  }
}

export async function getUsersPage(input?: {
  accountType?: "player" | "zone";
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminUser>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listUsersPageAudited, {
      sessionToken,
      accountType: input?.accountType,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminUser[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getUsersPage failed");
    return { ok: false, message: "Failed to load users." };
  }
}

export async function getIdentityVerifications(input?: {
  status?: string;
  role?: string;
}): Promise<Result<SuperAdminIdentityVerification[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const rows = await convex.mutation(api.admin.listIdentityVerificationsAudited, {
      sessionToken,
      status: input?.status,
      role: input?.role,
      limit: 150,
    });
    return { ok: true, data: rows as SuperAdminIdentityVerification[] };
  } catch (error: any) {
    console.error("[superAdminService] getIdentityVerifications failed");
    return { ok: false, message: "Failed to load identity verifications." };
  }
}

export async function manuallyVerifyIdentityVerification(
  verificationId: string,
  reason: string
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.manuallyVerifyIdentityVerification, {
      sessionToken,
      verificationId: verificationId as Id<"identityVerifications">,
      reason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] manuallyVerifyIdentityVerification failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to manually verify identity.") };
  }
}

export async function getSuperAdminAllowlistConfig(): Promise<Result<SuperAdminAllowlistEntry[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const rows = await convex.mutation(api.admin.getSuperAdminAllowlistConfigAudited, { sessionToken });
    return { ok: true, data: rows as SuperAdminAllowlistEntry[] };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminAllowlistConfig failed");
    return { ok: false, message: "Failed to load Super Admin allowlist." };
  }
}

export type SuperAdminDbRoleAccount = {
  userId: string;
  fullName: string;
  email: string | null;
  role: string | null;
  isCanonicalRole: boolean;
  isLegacyRole: boolean;
  accountType: string | null;
  accountStatus: string;
  createdAt: number | null;
  lastActiveAt: number | null;
  source: "db_role" | "env_allowlist" | "both";
  mustChangePassword: boolean;
  passwordChangedAt: number | null;
  isSystemAdminAccount: boolean;
  hiddenFromPublic: boolean;
  isSeparateAccount: boolean;
};

export type PartnerSuperAdminBootstrapStatus =
  | "created"
  | "already_exists"
  | "conflict_existing_player_account"
  | "missing_temp_password_env"
  | "failed"
  | "skipped_protected";

export type PartnerSuperAdminBootstrapResult = {
  ok: boolean;
  configured: boolean;
  // Present only when nothing could be created (e.g. missing env password).
  message?: string;
  // No password is ever returned to the client.
  passwordSetupMethod?: "env_temp_password_forced_change";
  results: Array<{
    email: string;
    status: PartnerSuperAdminBootstrapStatus;
    message: string;
  }>;
};

export type SuperAdminEnvAllowlistAccount = {
  displayName: string;
  email: string;
  role: "super_admin";
  source: "env_allowlist";
  hasMatchingAccount: boolean;
  userId: string | null;
  accountStatus: string | null;
  lastActiveAt: number | null;
};

export type SuperAdminAccessOverview = {
  dbRoleAdmins: SuperAdminDbRoleAccount[];
  envAllowlistAdmins: SuperAdminEnvAllowlistAccount[];
  summary: {
    dbRoleCount: number;
    canonicalRoleCount: number;
    legacyRoleCount: number;
    envAllowlistCount: number;
    envAllowlistOnlyCount: number;
  };
};

// Read-only overview of who currently has Super Admin access (DB role + env
// allowlist) and via which source. Use to confirm Ovais/partner access.
export async function getSuperAdminAccessOverview(): Promise<Result<SuperAdminAccessOverview>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const data = await convex.mutation(api.admin.listSuperAdminAccessAudited, { sessionToken });
    return { ok: true, data: data as SuperAdminAccessOverview };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminAccessOverview failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to load Super Admin access overview.") };
  }
}

// Grant the canonical "super_admin" DB role to an EXISTING user (by id or email).
// Caller must already be an authenticated Super Admin; the backend enforces this.
export async function grantSuperAdmin(input: {
  targetUserId?: string;
  targetEmail?: string;
  reason?: string;
}): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.grantSuperAdmin, {
      sessionToken,
      targetUserId: input.targetUserId ? (input.targetUserId as Id<"users">) : undefined,
      targetEmail: input.targetEmail,
      reason: input.reason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] grantSuperAdmin failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to grant Super Admin access.") };
  }
}

// Revoke the DB Super Admin role. Self-revoke and last-admin removal are blocked
// server-side.
export async function revokeSuperAdmin(input: {
  targetUserId?: string;
  targetEmail?: string;
  reason?: string;
}): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.revokeSuperAdmin, {
      sessionToken,
      targetUserId: input.targetUserId ? (input.targetUserId as Id<"users">) : undefined,
      targetEmail: input.targetEmail,
      reason: input.reason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] revokeSuperAdmin failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to revoke Super Admin access.") };
  }
}

// Creates the SEPARATE partner Super Admin accounts (default: the known partner
// list). Existing accounts are verified/skipped; existing player accounts are
// reported as conflicts and never upgraded. Requires the server-side temp
// password env var. Never returns or stores any password.
export async function bootstrapPartnerSuperAdmins(input?: {
  emails?: string[];
  reason?: string;
}): Promise<Result<PartnerSuperAdminBootstrapResult>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const data = await convex.mutation(api.admin.bootstrapPartnerSuperAdmins, {
      sessionToken,
      emails: input?.emails,
      reason: input?.reason,
    });
    clearSuperAdminCache();
    return { ok: true, data: data as PartnerSuperAdminBootstrapResult };
  } catch (error: any) {
    console.error("[superAdminService] bootstrapPartnerSuperAdmins failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to onboard partner Super Admins.") };
  }
}

export async function getSuperAdminAuditLogs(input?: {
  superAdminEmail?: string;
  action?: string;
  module?: string;
  status?: "success" | "failed" | "denied";
  targetId?: string;
  from?: number;
  to?: number;
}): Promise<Result<SuperAdminAuditLog[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const rows = await convex.mutation(api.admin.listSuperAdminAuditLogsAudited, {
      sessionToken,
      superAdminEmail: input?.superAdminEmail || undefined,
      action: input?.action || undefined,
      module: input?.module || undefined,
      status: input?.status,
      targetId: input?.targetId || undefined,
      from: input?.from,
      to: input?.to,
      limit: 150,
    });
    return { ok: true, data: rows as SuperAdminAuditLog[] };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminAuditLogs failed");
    return { ok: false, message: "Failed to load audit logs." };
  }
}

export async function getReports(
  status?: "pending" | "reviewed" | "resolved"
): Promise<Result<SuperAdminReport[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const reports = await convex.mutation(api.admin.listReportsAudited, {
      sessionToken,
      status,
      limit: 100,
    });
    return { ok: true, data: reports as SuperAdminReport[] };
  } catch (error: any) {
    console.error("[superAdminService] getReports failed");
    return { ok: false, message: "Failed to load reports." };
  }
}

export async function getSupportTickets(
  status?: SuperAdminSupportTicketStatus,
  options?: { forceRefresh?: boolean }
): Promise<Result<SuperAdminSupportTicket[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const tickets = await convex.mutation(api.admin.listSupportTicketsAudited, {
      sessionToken,
      status,
      limit: 100,
    });
    return { ok: true, data: tickets as SuperAdminSupportTicket[] };
  } catch (error: any) {
    console.error("[superAdminService] getSupportTickets failed");
    return { ok: false, message: "Failed to load support tickets." };
  }
}

export async function getSupportTicketsPage(input?: {
  status?: SuperAdminSupportTicketStatus;
  caseType?: "all" | "ordinary" | "booking_support";
  bookingCaseStatus?: "all" | "submitted" | "under_review" | "awaiting_info" | "resolved_no_refund" | "refund_approved" | "refund_pending" | "refund_complete" | "rejected" | "financial_review";
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminSupportTicket>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listSupportTicketsPageAudited, {
      sessionToken,
      status: input?.status,
      caseType: input?.caseType || "all",
      bookingCaseStatus: input?.bookingCaseStatus || "all",
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminSupportTicket[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getSupportTicketsPage failed");
    return { ok: false, message: "Failed to load support tickets." };
  }
}

export async function getSuperAdminNotifications(
  tab: SuperAdminNotificationTab = "unread",
  options?: { forceRefresh?: boolean }
): Promise<Result<SuperAdminNotification[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const notifications = await getCachedOrLoad(
      `notifications:${sessionToken}:${tab}`,
      () =>
        convex.query(api.admin.listMyNotifications, {
          sessionToken,
          tab,
          limit: 80,
        }),
      options
    );
    return { ok: true, data: notifications as SuperAdminNotification[] };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminNotifications failed");
    return { ok: false, message: "Failed to load notifications." };
  }
}

export async function getSuperAdminAuditLogsPage(input?: {
  superAdminEmail?: string;
  action?: string;
  module?: string;
  status?: "success" | "failed" | "denied";
  targetId?: string;
  from?: number;
  to?: number;
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminAuditLog>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listSuperAdminAuditLogsPageAudited, {
      sessionToken,
      superAdminEmail: input?.superAdminEmail || undefined,
      action: input?.action || undefined,
      module: input?.module || undefined,
      status: input?.status,
      targetId: input?.targetId || undefined,
      from: input?.from,
      to: input?.to,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminAuditLog[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminAuditLogsPage failed");
    return { ok: false, message: "Failed to load audit logs." };
  }
}

export async function getIdentityVerificationsPage(input?: {
  status?: string;
  role?: string;
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminIdentityVerification>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listIdentityVerificationsPageAudited, {
      sessionToken,
      status: input?.status,
      role: input?.role,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminIdentityVerification[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getIdentityVerificationsPage failed");
    return { ok: false, message: "Failed to load identity verifications." };
  }
}

export async function getSuperAdminNotificationsPage(input: {
  tab: SuperAdminNotificationTab;
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminNotification>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.query((api as any).admin.listMyNotificationsPage, {
      sessionToken,
      tab: input.tab,
      limit: input.limit || 50,
      cursor: input.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminNotification[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminNotificationsPage failed");
    return { ok: false, message: "Failed to load notifications." };
  }
}

export async function getSuperAdminUnreadNotificationCount(): Promise<Result<number>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const count = await convex.query(api.admin.countMyUnreadNotifications, {
      sessionToken,
      limit: 300,
    });
    return { ok: true, data: Number(count || 0) };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminUnreadNotificationCount failed");
    return { ok: false, message: "Failed to load notification count." };
  }
}

async function refreshSuperAdminLocalBadge() {
  const result = await getSuperAdminUnreadNotificationCount();
  if (result.ok) {
    await setLocalBadgeCount(result.data);
  }
}

export async function markSuperAdminNotificationRead(notificationId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.markMyNotificationRead, {
      sessionToken,
      notificationId: notificationId as Id<"notifications">,
    });
    clearSuperAdminCache();
    void refreshSuperAdminLocalBadge();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] markSuperAdminNotificationRead failed");
    return { ok: false, message: "Failed to mark notification as read." };
  }
}

export async function archiveSuperAdminNotification(notificationId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.archiveMyNotification, {
      sessionToken,
      notificationId: notificationId as Id<"notifications">,
    });
    clearSuperAdminCache();
    void refreshSuperAdminLocalBadge();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] archiveSuperAdminNotification failed");
    return { ok: false, message: "Failed to archive notification." };
  }
}

export async function getSupportTicketById(ticketId: string): Promise<Result<SuperAdminSupportTicket | null>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const ticket = await convex.mutation(api.admin.getSupportTicketByIdAudited, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
    });
    return { ok: true, data: ticket as SuperAdminSupportTicket | null };
  } catch (error: any) {
    console.error("[superAdminService] getSupportTicketById failed");
    return { ok: false, message: "Failed to load support ticket." };
  }
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SuperAdminSupportTicketStatus
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.updateSupportTicketStatus, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
      status,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] updateSupportTicketStatus failed");
    return { ok: false, message: "Failed to update support ticket status." };
  }
}

export async function addSupportTicketInternalNote(ticketId: string, note: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.addSupportTicketInternalNote, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] addSupportTicketInternalNote failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to add internal note.") };
  }
}

export async function replyToSupportTicketUser(ticketId: string, message: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.replyToSupportTicketUser, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
      message,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] replyToSupportTicketUser failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to send support reply.") };
  }
}

export async function assignSupportTicket(ticketId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.assignSupportTicket, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] assignSupportTicket failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to assign support ticket.") };
  }
}

export async function resolveSupportTicket(ticketId: string, resolutionSummary: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.resolveSupportTicket, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
      resolutionSummary,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] resolveSupportTicket failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to resolve support ticket.") };
  }
}

export async function updateBookingSupportCase(
  ticketId: string,
  action: "begin_investigation" | "request_information" | "record_venue_response" | "resolve_no_refund" | "reject" | "financial_review" | "approve_refund" | "execute_refund" | "preservation_hold" | "preservation_release",
  reason: string,
  refundAmount?: number,
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.updateBookingSupportCase, {
      sessionToken, ticketId: ticketId as Id<"supportTickets">, action, reason, refundAmount,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] updateBookingSupportCase failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to update Booking Support case.") };
  }
}

export async function processAccountDeletion(ticketId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.processAccountDeletion, {
      sessionToken,
      ticketId: ticketId as Id<"supportTickets">,
    });
    clearSuperAdminCache();
    return { ok: true, message: result.status === "scheduled" ? "Account deletion was scheduled." : undefined };
  } catch (error: any) {
    console.error("[superAdminService] processAccountDeletion failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to process account deletion.") };
  }
}

export async function deleteUserAccount(userId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.deleteUserAccount, {
      sessionToken,
      userId: userId as Id<"users">,
    });
    clearSuperAdminCache();
    return { ok: true, message: result.status === "scheduled" ? "Account deletion was scheduled." : undefined };
  } catch (error: any) {
    console.error("[superAdminService] deleteUserAccount failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to delete user account.") };
  }
}

export async function getEasypaisaTransactions(
  orderRefNum?: string
): Promise<Result<EasypaisaAdminTransaction[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const transactions = await convex.mutation(api.admin.listEasypaisaTransactionsAudited, {
      sessionToken,
      orderRefNum,
      limit: 20,
    });
    return { ok: true, data: transactions as EasypaisaAdminTransaction[] };
  } catch (error: any) {
    console.error("[superAdminService] getEasypaisaTransactions failed");
    return { ok: false, message: "Failed to load Easypaisa transactions." };
  }
}

// Backend-supported payments listing (Phase 5E). Read-only. Server applies status/kind/date/
// amount; reconciliation flags are page-scoped and opt-in. The older getEasypaisaTransactions
// is kept intact for compatibility.
export async function getAdminPayments(
  input?: AdminPaymentsQueryInput,
): Promise<Result<AdminPaymentListItem[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const transactions = await convex.mutation(api.admin.listPaymentsV2Audited, {
      sessionToken,
      status: input?.status,
      kind: input?.kind,
      dateFrom: input?.dateFrom,
      dateTo: input?.dateTo,
      amountMin: input?.amountMin,
      amountMax: input?.amountMax,
      search: input?.search,
      includeReconciliation: input?.includeReconciliation,
      limit: input?.limit ?? 50,
    });
    return { ok: true, data: transactions as AdminPaymentListItem[] };
  } catch (error: any) {
    console.error("[superAdminService] getAdminPayments failed");
    return { ok: false, message: "Failed to load payments." };
  }
}

export async function getPaymentDetailByOrderRefNum(
  orderRefNum: string
): Promise<Result<SuperAdminPaymentDetail | null>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const detail = await convex.mutation(api.admin.getPaymentDetailByOrderRefNumAudited, {
      sessionToken,
      orderRefNum,
    });
    return { ok: true, data: detail as SuperAdminPaymentDetail | null };
  } catch (error: any) {
    console.error("[superAdminService] getPaymentDetailByOrderRefNum failed");
    return { ok: false, message: "Failed to load payment detail." };
  }
}

export type SuperAdminPaymentRefund = {
  id: string;
  userId: string;
  ownerDisplayName: string;
  kind: "internal_wallet" | "provider_original_instrument";
  status: "requested" | "approved" | "submitted" | "pending_confirmation" | "completed" | "failed" | "unknown" | "needs_review" | "disputed" | "unresolved";
  currency: "PKR";
  amountMinor: number;
  refundKey: string;
  originalWalletTransactionId: string;
  originalPaymentReceiptId: string | null;
  refundWalletTransactionId: string | null;
  originalType: string | null;
  originalReference: string | null;
  provider: string | null;
  environment: string | null;
  providerReference: string | null;
  evidenceSource: string | null;
  evidenceReference: string | null;
  reason: string | null;
  requestedBy: string | null;
  reviewedBy: string | null;
  requestedAt: number | null;
  reviewedAt: number | null;
  completedAt: number | null;
  createdAt: number;
};

export async function getAdminPaymentRefundsPage(input?: {
  status?: SuperAdminPaymentRefund["status"];
  limit?: number;
  cursor?: string | null;
}): Promise<Result<{ page: SuperAdminPaymentRefund[]; isDone: boolean; continueCursor: string | null }>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listPaymentRefundsPage, {
      sessionToken,
      status: input?.status,
      paginationOpts: { numItems: input?.limit ?? 50, cursor: input?.cursor ?? null },
    });
    return { ok: true, data: { page: result.page as SuperAdminPaymentRefund[], isDone: result.isDone, continueCursor: result.continueCursor } };
  } catch (error: any) {
    console.error("[superAdminService] getAdminPaymentRefundsPage failed");
    return { ok: false, message: "Failed to load payment refund history." };
  }
}

export type PayFastRefundEvidenceStatus = "pending_confirmation" | "completed" | "failed" | "unknown" | "needs_review" | "disputed" | "unresolved";
export type PayFastSettlementEvidenceStatus = "pending" | "reconciled" | "disputed" | "unresolved";

export async function recordPayFastProductionRefundEvidence(input: {
  receiptId: string; providerRefundReference: string; amountMinor: number; status: PayFastRefundEvidenceStatus;
  evidenceReference: string; evidenceCheckedAt: number;
}): Promise<Result<{ refundId: string; status: PayFastRefundEvidenceStatus; alreadyRecorded: boolean }>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.recordPayFastProductionRefundEvidence, {
      sessionToken, receiptId: input.receiptId as any, providerRefundReference: input.providerRefundReference,
      amountMinor: input.amountMinor, status: input.status, evidenceReference: input.evidenceReference,
      evidenceCheckedAt: input.evidenceCheckedAt,
    });
    return { ok: true, data: result as { refundId: string; status: PayFastRefundEvidenceStatus; alreadyRecorded: boolean } };
  } catch (error: any) {
    console.error("[superAdminService] recordPayFastProductionRefundEvidence failed");
    return { ok: false, message: "PayFast Merchant Portal refund evidence could not be reconciled." };
  }
}

export type PayFastSettlementEvidenceRow = {
  id: string; settlementReference: string; settlementDate: number; paymentReceiptIds: string[]; paymentRefundIds: string[];
  grossMinor: number; refundedMinor: number; feeMinor: number; taxMinor: number; adjustmentMinor: number; netMinor: number;
  bankReference: string | null; status: PayFastSettlementEvidenceStatus; evidenceReference: string; evidenceCheckedAt: number;
  discrepancyCodes: string[]; createdAt: number;
};

export async function recordPayFastSettlementEvidence(input: Omit<PayFastSettlementEvidenceRow, "id" | "createdAt" | "discrepancyCodes">
  & { discrepancyCodes?: string[] }): Promise<Result<{ settlementId: string; status: PayFastSettlementEvidenceStatus; discrepancyCodes: string[]; alreadyRecorded: boolean }>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.recordPayFastSettlementEvidence, { ...input, sessionToken,
      bankReference: input.bankReference ?? undefined,
      paymentReceiptIds: input.paymentReceiptIds as any, paymentRefundIds: input.paymentRefundIds as any });
    return { ok: true, data: result as { settlementId: string; status: PayFastSettlementEvidenceStatus; discrepancyCodes: string[]; alreadyRecorded: boolean } };
  } catch (error: any) {
    console.error("[superAdminService] recordPayFastSettlementEvidence failed");
    return { ok: false, message: "PayFast Merchant Portal settlement evidence could not be reconciled." };
  }
}

export async function getPayFastSettlementEvidencePage(input?: { limit?: number; cursor?: string | null; status?: PayFastSettlementEvidenceStatus }): Promise<Result<{
  page: PayFastSettlementEvidenceRow[]; isDone: boolean; continueCursor: string | null;
}>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listPayFastSettlementEvidencePage, { sessionToken, status: input?.status,
      paginationOpts: { numItems: input?.limit ?? 50, cursor: input?.cursor ?? null } });
    return { ok: true, data: { page: result.page as PayFastSettlementEvidenceRow[], isDone: result.isDone, continueCursor: result.continueCursor } };
  } catch (error: any) {
    console.error("[superAdminService] getPayFastSettlementEvidencePage failed");
    return { ok: false, message: "PayFast settlement evidence could not be loaded." };
  }
}

export type AdminPayFastReconciliationRow = {
  id: string; userId: string; ownerDisplayName: string; provider: "payfast"; environment: "sandbox" | "production" | null;
  merchantId: "102" | "14833" | "795495" | null; basketId: string;
  purpose: "wallet_topup" | "booking_intent" | "team_challenge_hold" | "legacy_unlinked";
  amountMinor: number | null; currency: string; attemptStatus: string;
  tokenRequestState: "requesting" | "issued" | "unknown" | null; receiptId: string | null; receiptOutcome: "paid" | null;
  verification: "synthetic" | "payfast_ipn" | null; applicationState: "pending" | "review" | "applied" | null;
  fulfillmentState: "pending" | "fulfilled" | "wallet_credit_only" | "review" | null; providerReference: string | null;
  walletTransactionId: string | null; walletLedgerRecords: Array<{ id: string; type: string; amountMinor: number | null; status: string; reference: string | null }>;
  callbackEvidence: Array<{ id: string; state: string; transactionId: string; issueCodes: string[]; receivedAt: number }>;
  createdAt: number; updatedAt: number;
};

export async function getPayFastReconciliationPage(input?: { limit?: number; cursor?: string | null }): Promise<Result<{
  page: AdminPayFastReconciliationRow[]; isDone: boolean; continueCursor: string | null;
}>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listPayFastPaymentsPage, {
      sessionToken, paginationOpts: { numItems: input?.limit ?? 50, cursor: input?.cursor ?? null },
    });
    return { ok: true, data: { page: result.page as AdminPayFastReconciliationRow[], isDone: result.isDone, continueCursor: result.continueCursor } };
  } catch (error: any) {
    console.error("[superAdminService] getPayFastReconciliationPage failed");
    return { ok: false, message: "Failed to load PayFast reconciliation evidence." };
  }
}

export async function reconcilePayFastProductionPayment(input: {
  inboxId: string; basketId: string; transactionId: string; amountMinor: number; evidenceReference: string; evidenceCheckedAt: number;
}): Promise<Result<{ receiptId: string; applicationState: "pending" }>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.reconcilePayFastProductionPayment, {
      sessionToken, inboxId: input.inboxId as any, merchantId: "795495", basketId: input.basketId,
      transactionId: input.transactionId, amountMinor: input.amountMinor, currency: "PKR",
      evidenceReference: input.evidenceReference, evidenceCheckedAt: input.evidenceCheckedAt,
    });
    return { ok: true, data: result as { receiptId: string; applicationState: "pending" } };
  } catch (error: any) {
    console.error("[superAdminService] reconcilePayFastProductionPayment failed");
    return { ok: false, message: "Merchant Portal evidence could not be reconciled to this payment." };
  }
}

export async function getZoneWithdrawalRequests(
  input?: { status?: SuperAdminWithdrawalStatus | "any"; limit?: number }
): Promise<Result<SuperAdminWithdrawalRequest[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const withdrawals = await convex.mutation(api.admin.listZoneWithdrawalRequestsAudited, {
      sessionToken,
      status: input?.status || "pending",
      limit: input?.limit || 50,
    });
    return { ok: true, data: withdrawals as SuperAdminWithdrawalRequest[] };
  } catch (error: any) {
    console.error("[superAdminService] getZoneWithdrawalRequests failed");
    return { ok: false, message: "Failed to load withdrawal requests." };
  }
}

export async function getZoneFinanceSummaries(
  input?: { search?: string; limit?: number },
): Promise<Result<SuperAdminZoneFinanceResult>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listZoneFinanceSummariesAudited, {
      sessionToken,
      search: input?.search || undefined,
      limit: input?.limit || 50,
    });
    return { ok: true, data: result as SuperAdminZoneFinanceResult };
  } catch (error: any) {
    console.error("[superAdminService] getZoneFinanceSummaries failed");
    return { ok: false, message: "Failed to load zone finance summaries." };
  }
}

export async function getZoneWithdrawalRequestsPage(
  input?: {
    status?: SuperAdminWithdrawalStatus | "any";
    limit?: number;
    cursor?: string | null;
    dateFrom?: number;
    dateTo?: number;
    amountMin?: number;
    amountMax?: number;
    search?: string;
  }
): Promise<Result<SuperAdminPageResult<SuperAdminWithdrawalRequest>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listZoneWithdrawalRequestsPageAudited, {
      sessionToken,
      status: input?.status || "pending",
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
      dateFrom: input?.dateFrom,
      dateTo: input?.dateTo,
      amountMin: input?.amountMin,
      amountMax: input?.amountMax,
      search: input?.search,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminWithdrawalRequest[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getZoneWithdrawalRequestsPage failed");
    return { ok: false, message: "Failed to load withdrawal requests." };
  }
}

export async function getZoneWithdrawalPayoutDetails(
  withdrawalId: string,
): Promise<Result<{ accountNumberFull?: string | null; accountNumberMasked?: string | null; bankName?: string | null }>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const detail = await convex.mutation(api.admin.getZoneWithdrawalPayoutDetailsAudited, {
      sessionToken,
      withdrawalId: withdrawalId as Id<"walletTransactions">,
    });
    return { ok: true, data: detail || {} };
  } catch (error) {
    console.error("[superAdminService] getZoneWithdrawalPayoutDetails failed");
    return { ok: false, message: "Failed to load payout details." };
  }
}

export async function getAdminPaymentsPage(
  input?: AdminPaymentsQueryInput & { cursor?: string | null },
): Promise<Result<SuperAdminPageResult<AdminPaymentListItem>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listPaymentsPageV2Audited, {
      sessionToken,
      status: input?.status,
      kind: input?.kind,
      dateFrom: input?.dateFrom,
      dateTo: input?.dateTo,
      amountMin: input?.amountMin,
      amountMax: input?.amountMax,
      search: input?.search,
      includeReconciliation: input?.includeReconciliation,
      limit: input?.limit ?? 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as AdminPaymentListItem[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getAdminPaymentsPage failed");
    return { ok: false, message: "Failed to load payments." };
  }
}

export async function getPayFastIpnReviewPage(input?: {
  state?: "needs_review" | "conflict";
  cursor?: string | null;
  numItems?: number;
}): Promise<Result<SuperAdminPageResult<AdminPayFastIpnReviewRow>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation((api as any).admin.listPayFastIpnReviewPage, {
      sessionToken,
      state: input?.state,
      paginationOpts: { numItems: input?.numItems ?? 50, cursor: input?.cursor ?? null },
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as AdminPayFastIpnReviewRow[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
      },
    };
  } catch {
    console.error("[superAdminService] getPayFastIpnReviewPage failed");
    return { ok: false, message: "Failed to load PayFast callback review evidence." };
  }
}

export async function getReportsPage(input?: {
  status?: "pending" | "reviewed" | "resolved";
  typeGroup?: string;
  game?: string;
  dateFrom?: number;
  dateTo?: number;
  search?: string;
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminReport>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listReportsPageAudited, {
      sessionToken,
      status: input?.status,
      typeGroup: input?.typeGroup,
      game: input?.game,
      dateFrom: input?.dateFrom,
      dateTo: input?.dateTo,
      search: input?.search,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminReport[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
        capped: Boolean(result?.capped),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getReportsPage failed");
    return { ok: false, message: "Failed to load reports." };
  }
}

export async function approveZoneWithdrawal(withdrawalId: string): Promise<SuperAdminWithdrawalDecisionResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.approveZoneWithdrawal, {
      sessionToken,
      withdrawalId: withdrawalId as Id<"walletTransactions">,
    });
    clearSuperAdminCache();
    return result as SuperAdminWithdrawalDecisionResult;
  } catch (error: any) {
    console.error("[superAdminService] approveZoneWithdrawal failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to approve withdrawal.") };
  }
}

export async function rejectZoneWithdrawal(
  withdrawalId: string,
  reason: string,
): Promise<SuperAdminWithdrawalDecisionResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.rejectZoneWithdrawal, {
      sessionToken,
      withdrawalId: withdrawalId as Id<"walletTransactions">,
      reason,
    });
    clearSuperAdminCache();
    return result as SuperAdminWithdrawalDecisionResult;
  } catch (error: any) {
    console.error("[superAdminService] rejectZoneWithdrawal failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to reject withdrawal.") };
  }
}

export async function getSuperAdminMatchrooms(): Promise<Result<SuperAdminMatchroom[]>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const rooms = await convex.mutation(api.admin.listSuperAdminMatchroomsAudited, {
      sessionToken,
      limit: 150,
    });
    return { ok: true, data: rooms as SuperAdminMatchroom[] };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminMatchrooms failed");
    return { ok: false, message: "Failed to load matchrooms." };
  }
}

export async function getSuperAdminMatchroomsPage(input?: {
  limit?: number;
  cursor?: string | null;
}): Promise<Result<SuperAdminPageResult<SuperAdminMatchroom>>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.listSuperAdminMatchroomsPageAudited, {
      sessionToken,
      limit: input?.limit || 50,
      cursor: input?.cursor ?? null,
    });
    return {
      ok: true,
      data: {
        page: (result?.page || []) as SuperAdminMatchroom[],
        isDone: Boolean(result?.isDone),
        continueCursor: result?.continueCursor ?? null,
        total: Number(result?.total || 0),
      },
    };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminMatchroomsPage failed");
    return { ok: false, message: "Failed to load matchrooms." };
  }
}

export async function getSuperAdminMatchroomById(matchroomId: string): Promise<Result<SuperAdminMatchroom | null>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const room = await convex.mutation(api.admin.getSuperAdminMatchroomByIdAudited, {
      sessionToken,
      matchroomId: matchroomId as Id<"matchrooms">,
    });
    return { ok: true, data: room as SuperAdminMatchroom | null };
  } catch (error: any) {
    console.error("[superAdminService] getSuperAdminMatchroomById failed");
    return { ok: false, message: "Failed to load matchroom." };
  }
}

export async function getReportById(reportId: string): Promise<Result<SuperAdminReport | null>> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const report = await convex.mutation(api.admin.getReportByIdAudited, {
      sessionToken,
      reportId: reportId as Id<"reports">,
    });
    return { ok: true, data: report as SuperAdminReport | null };
  } catch (error: any) {
    console.error("[superAdminService] getReportById failed");
    return { ok: false, message: "Failed to load report." };
  }
}

export async function setZoneStatus(
  zoneId: string,
  status: "pending-review" | "approved_pending_migration" | "active" | "rejected" | "suspended",
  rejectionReason?: string
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.setZoneStatus, {
      sessionToken,
      zoneId: zoneId as Id<"zones">,
      status,
      rejectionReason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] setZoneStatus failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to update zone status.") };
  }
}

export async function approveZone(zoneId: string): Promise<BasicResult> {
  return setZoneStatus(zoneId, "active");
}

export async function rejectZone(zoneId: string, reason: string): Promise<BasicResult> {
  return setZoneStatus(zoneId, "rejected", reason);
}

export async function suspendZone(zoneId: string): Promise<BasicResult> {
  return setZoneStatus(zoneId, "suspended");
}

export async function reactivateZone(zoneId: string): Promise<BasicResult> {
  return setZoneStatus(zoneId, "active");
}

export async function retryZoneMigration(zoneId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.retryZoneMigration, {
      sessionToken,
      zoneId: zoneId as Id<"zones">,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] retryZoneMigration failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to retry zone migration.") };
  }
}

export async function updateReportStatus(
  reportId: string,
  status: "pending" | "reviewed" | "resolved",
  options?: {
    reviewerNote?: string;
    resolutionSummary?: string;
  }
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.setReportStatus, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      status,
      reviewerNote: options?.reviewerNote,
      resolutionSummary: options?.resolutionSummary,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] updateReportStatus failed");
    return { ok: false, message: "Failed to update report status." };
  }
}

export async function addReportModerationNote(reportId: string, note: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.addReportModerationNote, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] addReportModerationNote failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to add moderation note.") };
  }
}

export async function warnReportedUser(reportId: string, note: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.warnReportedUser, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] warnReportedUser failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to warn user.") };
  }
}

export async function warnReportedZoneAdmin(reportId: string, note: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.warnReportedZoneAdmin, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] warnReportedZoneAdmin failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to warn zone admin.") };
  }
}

export async function suspendReportedUser(
  reportId: string,
  mode: "temporary" | "permanent",
  reason: string,
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.suspendReportedUser, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      mode,
      reason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] suspendReportedUser failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to suspend user.") };
  }
}

export async function reactivateReportedUser(reportId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.reactivateReportedUser, {
      sessionToken,
      reportId: reportId as Id<"reports">,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] reactivateReportedUser failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to reactivate user.") };
  }
}

export async function flagReportedZone(reportId: string, note?: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.flagReportedZone, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] flagReportedZone failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to flag zone.") };
  }
}

export async function suspendReportedZone(reportId: string, reason: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.suspendReportedZone, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      reason,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] suspendReportedZone failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to suspend zone.") };
  }
}

export async function reactivateReportedZone(reportId: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.reactivateReportedZone, {
      sessionToken,
      reportId: reportId as Id<"reports">,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] reactivateReportedZone failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to reactivate zone.") };
  }
}

export async function markReportedMatchroomForReview(reportId: string, note?: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.markReportedMatchroomForReview, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      note,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] markReportedMatchroomForReview failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to flag matchroom for review.") };
  }
}

export async function cancelReportedMatchroom(reportId: string, reason: string): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    const result = await convex.mutation(api.admin.cancelReportedMatchroom, {
      sessionToken,
      reportId: reportId as Id<"reports">,
      reason,
    });
    if (result?.ok === false) {
      return { ok: false, message: result.message || "Cancellation requires financial review." };
    }
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] cancelReportedMatchroom failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to cancel matchroom.") };
  }
}

export async function updateUserRole(
  userId: string,
  role?: string
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.setUserRole, {
      sessionToken,
      userId: userId as Id<"users">,
      role,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] updateUserRole failed");
    return { ok: false, message: "Failed to update user role." };
  }
}

export async function setUserSuspension(
  userId: string,
  input: {
    status: "active" | "suspended";
    reason?: string;
    suspendedUntil?: number | null;
  }
): Promise<BasicResult> {
  try {
    const sessionToken = await getRequiredSessionToken();
    await convex.mutation(api.admin.setUserSuspension, {
      sessionToken,
      userId: userId as Id<"users">,
      status: input.status,
      reason: input.reason,
      suspendedUntil: input.suspendedUntil ?? null,
    });
    clearSuperAdminCache();
    return { ok: true };
  } catch (error: any) {
    console.error("[superAdminService] setUserSuspension failed");
    return { ok: false, message: getUserFacingErrorMessage(error, "Failed to update user suspension.") };
  }
}
