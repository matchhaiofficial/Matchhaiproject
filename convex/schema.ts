import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { paymentPurposeValidator, paymentQuoteValidator, mockScenarioValidator } from "./paymentModel";

// Skill score validator (reusable)
const skillScoreValidator = v.object({
  rating: v.number(),
  tier: v.string(),
  // Dynamic, server-authoritative MatchHai ELO (1000-based). Additive field:
  // `rating` (0-100) remains the UI projection for backward compatibility while
  // `elo` is the source of truth updated by verified match results. Optional so
  // pre-existing scores (rating/tier only) keep validating; seeded on first use.
  elo: v.optional(v.number()),
  matchesPlayed: v.number(),
  wins: v.number(),
  losses: v.number(),
  initialSource: v.optional(v.string()),
  initialRating: v.optional(v.number()),
  lastMatchDate: v.optional(v.union(v.number(), v.null())),
  lastUpdated: v.number(),
});

// PSN game stats validator
const psnGameStatsValidator = v.object({
  present: v.boolean(),
  progress: v.union(v.number(), v.null()),
  earnedTrophies: v.union(
    v.object({
      bronze: v.number(),
      silver: v.number(),
      gold: v.number(),
      platinum: v.number(),
    }),
    v.null()
  ),
  lastPlayedDateTime: v.union(v.string(), v.null()),
  playDuration: v.optional(v.union(v.string(), v.null())),
  formatPlayDuration: v.optional(v.union(v.string(), v.null())),
});

// PSN stats validator
const psnStatsValidator = v.object({
  psnOnlineId: v.string(),
  psnAccountId: v.string(),
  avatarUrl: v.optional(v.string()),
  profileUrl: v.optional(v.string()),
  trophyLevel: v.optional(v.string()),
  trophyTier: v.optional(v.string()),
  totalTrophies: v.optional(
    v.object({
      bronze: v.number(),
      silver: v.number(),
      gold: v.number(),
      platinum: v.number(),
    })
  ),
  tekken8: psnGameStatsValidator,
  fc: psnGameStatsValidator,
  psnLastSyncedAt: v.optional(v.string()),
});

// Steam stats validator
const steamStatsValidator = v.object({
  steamId: v.string(),
  personaName: v.string(),
  avatarUrl: v.optional(v.string()),
  countryCode: v.optional(v.union(v.string(), v.null())),
  cs2Hours: v.optional(v.union(v.number(), v.null())),
  stats: v.optional(
    v.object({
      totalKills: v.optional(v.number()),
      totalDeaths: v.optional(v.number()),
      totalWins: v.optional(v.number()),
      totalDamage: v.optional(v.number()),
      kdRatio: v.optional(v.union(v.number(), v.string())),
    })
  ),
});

// FACEIT stats validator
const faceitStatsValidator = v.object({
  faceitId: v.string(),
  nickname: v.string(),
  game: v.optional(v.string()),
  elo: v.optional(v.union(v.number(), v.null())),
  skillLevel: v.optional(v.union(v.number(), v.null())),
  country: v.optional(v.union(v.string(), v.null())),
  avatarUrl: v.optional(v.union(v.string(), v.null())),
});

// Slot validator for matchrooms (Firebase-compatible)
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

// Player in matchroom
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

// Chat message attachment (image or file)
const chatAttachmentValidator = v.object({
  storageId: v.id("_storage"),
  fileName: v.optional(v.string()),
  mimeType: v.optional(v.string()),
  sizeBytes: v.optional(v.number()),
  width: v.optional(v.number()),
  height: v.optional(v.number()),
});

// Chat message reaction entry
const chatReactionValidator = v.object({
  emoji: v.string(),
  userId: v.id("users"),
  createdAt: v.number(),
});

// Extended chat message type union (text/voice/image/file)
const chatMessageTypeValidator = v.union(
  v.literal("text"),
  v.literal("voice"),
  v.literal("image"),
  v.literal("file")
);

export default defineSchema({
  // ============================================
  // USERS TABLE
  // ============================================
  users: defineTable({
    // Auth linking
    authId: v.optional(v.string()), // Links to auth system

    // Core fields
    email: v.string(),
    fullName: v.string(),
    username: v.string(),
    usernameLower: v.string(),
    phone: v.optional(v.string()),
    phoneValidated: v.optional(v.boolean()),
    phoneValidationProvider: v.optional(v.string()),
    phoneValidationCheckedAt: v.optional(v.number()),
    phoneOtpVerified: v.optional(v.boolean()),
    phoneOtpVerifiedAt: v.optional(v.number()),
    phoneNumberMasked: v.optional(v.string()),
    phoneNumberHash: v.optional(v.string()),
    pendingEmail: v.optional(v.union(v.string(), v.null())),
    pendingPhone: v.optional(v.union(v.string(), v.null())),
    // "super_admin" is a SEPARATE operational/admin account type, never a
    // player/zone account. Super Admin accounts are created via the bootstrap
    // flow (admin.bootstrapPartnerSuperAdmins) and are hidden from every
    // player/zone-facing surface (see convex/userVisibility.ts). Backend
    // authorization still treats role === "super_admin" as the source of truth.
    accountType: v.union(v.literal("player"), v.literal("zone"), v.literal("super_admin")),

    // Profile
    photoURL: v.optional(v.string()),
    profileImageStorageId: v.optional(v.id("_storage")),
    profileImageUpdatedAt: v.optional(v.number()),
    bio: v.optional(v.string()),

    // Status
    isOnline: v.boolean(),
    isVerified: v.optional(v.boolean()),
    isDemo: v.optional(v.boolean()),
    seedSource: v.optional(v.string()),
    // Assigned only by the secret-gated permanent development fixture mutation.
    // This is an access simulation marker, never proof of Didit or SMS verification.
    qaVerificationExemption: v.optional(v.literal("manual_qa_hip_newt_300")),
    accountStatus: v.optional(v.union(v.literal("active"), v.literal("suspended"))),
    suspendedAt: v.optional(v.number()),
    suspendedUntil: v.optional(v.union(v.number(), v.null())),
    suspensionReason: v.optional(v.union(v.string(), v.null())),
    suspendedByAdminUserId: v.optional(v.id("users")),
    accountDeletionJobId: v.optional(v.id("accountDeletionJobs")),
    accountDeletionStatus: v.optional(v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("blocked"),
      v.literal("failed"),
      v.literal("completed"),
    )),
    accountDeletionStage: v.optional(v.string()),
    accountDeletionError: v.optional(v.string()),
    accountDeletionUpdatedAt: v.optional(v.number()),
    kycVerificationStatus: v.optional(v.union(
      v.literal("not_started"),
      v.literal("pending"),
      v.literal("in_progress"),
      v.literal("in_review"),
      v.literal("verified"),
      v.literal("rejected"),
      v.literal("expired")
    )),
    kycVerifiedAt: v.optional(v.number()),
    kycFixtureSource: v.optional(v.literal("synthetic_local_qa")),
    kycProvider: v.optional(v.literal("didit")),
    identityVerificationId: v.optional(v.string()),
    emailVerificationStatus: v.optional(v.string()),
    emailVerifiedAt: v.optional(v.number()),
    cnicMasked: v.optional(v.string()),

    // Location preferences (Step 2)
    areasPreferred: v.optional(v.array(v.string())),
    city: v.optional(v.string()),
    ageRange: v.optional(v.string()),

    // Game preferences (Step 2)
    playsCs2: v.optional(v.boolean()),
    cs2Role: v.optional(v.union(v.string(), v.null())),
    playsCs16: v.optional(v.boolean()),
    cs16Role: v.optional(v.union(v.string(), v.null())),
    playsValorant: v.optional(v.boolean()),
    valorantRole: v.optional(v.union(v.string(), v.null())),
    valorantAgent: v.optional(v.union(v.string(), v.null())),
    playsFc: v.optional(v.boolean()),
    fcTeam: v.optional(v.union(v.string(), v.null())),
    fcFormation: v.optional(v.union(v.string(), v.null())),
    selectedFcLeagueId: v.optional(v.union(v.string(), v.null())),
    playsTekken: v.optional(v.boolean()),
    tekkenFavorites: v.optional(v.array(v.string())),

    // Sports preferences (Step 2)
    playsFutsal: v.optional(v.boolean()),
    playsIndoorCricket: v.optional(v.boolean()),
    playsPadel: v.optional(v.boolean()),
    playsPickleball: v.optional(v.boolean()),
    futsalPosition: v.optional(v.union(v.string(), v.null())),
    futsalPositions: v.optional(v.array(v.string())),
    indoorCricketRole: v.optional(v.union(v.string(), v.null())),
    indoorCricketBowlingStyle: v.optional(v.union(v.string(), v.null())),
    indoorCricketBattingStyle: v.optional(v.union(v.string(), v.null())),
    padelRole: v.optional(v.union(v.string(), v.null())),
    pickleballRole: v.optional(v.union(v.string(), v.null())),

    // Platform URLs (Step 3)
    steamProfileUrl: v.optional(v.union(v.string(), v.null())),
    faceitProfileUrl: v.optional(v.union(v.string(),v.null())),
    eaProfileUrl: v.optional(v.string()),
    xboxGamertag: v.optional(v.string()),

    // External IDs
    steamId: v.optional(v.union(v.string(), v.null())),
    steamPersonaName: v.optional(v.union(v.string(), v.null())),
    steamCs2Hours: v.optional(v.union(v.number(), v.null())),
    eaId: v.optional(v.string()),
    faceitElo: v.optional(v.union(v.number(), v.null())),
    faceitSkillLevel: v.optional(v.union(v.number(), v.null())),
    faceitId: v.optional(v.union(v.string(), v.null())),
    faceitNickname: v.optional(v.union(v.string(), v.null())),
    faceitGame: v.optional(v.union(v.string(), v.null())),
    psnAccountId: v.optional(v.union(v.string(), v.null())),
    psnOnlineId: v.optional(v.union(v.string(), v.null())),

    // External stats (full objects)
    steamStats: v.optional(v.union(v.any(),v.null())),
    steamFc26Hours :v.optional(v.union(v.any(),v.null())),
    steamTekken8Hours :v.optional(v.union(v.any(),v.null())),
    faceitStats: v.optional(v.any()),
    psnStats: v.optional(v.any()),
    lastExternalSyncAt: v.optional(v.number()),
    steamLastSyncedAt: v.optional(v.number()),
    faceitLastSyncedAt: v.optional(v.number()),
    psnLastSyncedAt: v.optional(v.number()),

    // Skill scores (embedded)
    skillScores: v.optional(
      v.object({
        cs2: v.optional(skillScoreValidator),
        cs16: v.optional(skillScoreValidator),
        valorant: v.optional(skillScoreValidator),
        tekken: v.optional(skillScoreValidator),
        tekken8: v.optional(skillScoreValidator),
        futsal: v.optional(skillScoreValidator),
        cricket: v.optional(skillScoreValidator),
        indoor_cricket: v.optional(skillScoreValidator),
        fc25: v.optional(skillScoreValidator),
        fc26: v.optional(skillScoreValidator),
        padel: v.optional(skillScoreValidator),
        pickleball: v.optional(skillScoreValidator),
      })
    ),

    // Onboarding
    onboardingStep: v.optional(v.number()),
    onboardingCompleted: v.optional(v.boolean()),

    // Trust score
    trustScore: v.optional(v.number()),

    // Role for super admin
    role: v.optional(v.string()),

    // Forced password change (e.g. system-provisioned partner Super Admins).
    // mustChangePassword gates the app until the user sets their own password.
    // No plaintext password is ever stored here — only these flags/metadata.
    mustChangePassword: v.optional(v.boolean()),
    passwordChangedAt: v.optional(v.union(v.number(), v.null())),
    passwordResetRequestedAt: v.optional(v.number()),
    createdBySuperAdmin: v.optional(v.string()),

    // Separate Super Admin / system-admin account markers. These accounts are
    // operational only and MUST stay hidden from every player/zone surface.
    // isSystemAdminAccount marks an account provisioned as an admin (not an
    // upgraded player); hiddenFromPublic is the explicit public-visibility kill
    // switch honored by convex/userVisibility.ts.
    isSystemAdminAccount: v.optional(v.boolean()),
    hiddenFromPublic: v.optional(v.boolean()),
    isHiddenFromDiscovery: v.optional(v.boolean()),

    // Team references
    teamsByGame: v.optional(v.any()),

    // Privacy settings
    hideAreasPublicly: v.optional(v.boolean()),
    hidePlatformsPublicly: v.optional(v.boolean()),
    restrictInvitesToFriends: v.optional(v.boolean()),

    // Wallet
    walletBalance: v.optional(v.number()),
    walletHeldBalance: v.optional(v.number()),
    activeTopupPaymentTransactionId: v.optional(v.id("paymentTransactions")),
    activeTopupAmount: v.optional(v.number()),
    activeTopupExpiresAt: v.optional(v.number()),

    // Chat presence & preferences
    lastActiveAt: v.optional(v.number()),
    chatMuted: v.optional(v.array(v.string())),

    // Timestamps
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_usernameLower", ["usernameLower"])
    .index("by_phone", ["phone"])
    .index("by_seedSource", ["seedSource"])
    .index("by_steamId", ["steamId"])
    .index("by_faceitId", ["faceitId"])
    .index("by_psnAccountId", ["psnAccountId"])
    .index("by_eaId", ["eaId"])
    .index("by_xboxGamertag", ["xboxGamertag"])
    .index("by_accountType", ["accountType"])
    .index("by_authId", ["authId"])
    .index("by_role", ["role"])
    .index("by_updatedAt", ["updatedAt"])
    .index("by_accountStatus_updatedAt", ["accountStatus", "updatedAt"])
    .index("by_accountType_updatedAt", ["accountType", "updatedAt"]),

  accountDeletionJobs: defineTable({
    userId: v.id("users"),
    ticketId: v.optional(v.id("supportTickets")),
    ticketIds: v.optional(v.array(v.id("supportTickets"))),
    requestedByAdminId: v.optional(v.id("users")),
    requestedByAdminName: v.string(),
    requestedByAdminEmail: v.string(),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("blocked"),
      v.literal("failed"),
      v.literal("completed"),
    ),
    stage: v.string(),
    cursor: v.optional(v.string()),
    error: v.optional(v.string()),
    authId: v.optional(v.string()),
    verificationIdentifiers: v.array(v.string()),
    displayNames: v.optional(v.array(v.string())),
    shortId: v.string(),
    anonEmail: v.string(),
    processedRows: v.number(),
    attempts: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    priorAccountStatus: v.optional(v.union(v.literal("active"), v.literal("suspended"))),
    priorSuspendedAt: v.optional(v.number()),
    priorSuspendedUntil: v.optional(v.union(v.number(), v.null())),
    priorSuspensionReason: v.optional(v.union(v.string(), v.null())),
    priorSuspendedByAdminUserId: v.optional(v.id("users")),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_ticketId", ["ticketId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_status_and_updatedAt", ["status", "updatedAt"]),

  // ============================================
  // IDENTITY VERIFICATIONS
  // ============================================
  identityVerifications: defineTable({
    userId: v.id("users"),
    type: v.literal("kyc"),
    role: v.union(
      v.literal("player"),
      v.literal("zone_owner"),
      v.literal("venue_admin"),
      v.literal("high_risk_dispute"),
      v.literal("tournament_organizer")
    ),
    provider: v.literal("didit"),
    providerSessionId: v.optional(v.string()),
    providerReference: v.optional(v.string()),
    verificationUrl: v.optional(v.string()),
    vendorData: v.string(),
    workflowId: v.string(),
    startTokenHash: v.optional(v.string()),
    startTokenExpiresAt: v.optional(v.number()),
    sessionStartLeaseToken: v.optional(v.string()),
    sessionStartLeaseExpiresAt: v.optional(v.number()),
    status: v.union(
      v.literal("not_started"),
      v.literal("pending"),
      v.literal("in_progress"),
      v.literal("in_review"),
      v.literal("verified"),
      v.literal("rejected"),
      v.literal("expired")
    ),
    decision: v.optional(v.string()),
    providerEventAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    emailVerificationStatus: v.optional(v.string()),
    idVerificationStatus: v.optional(v.string()),
    livenessStatus: v.optional(v.string()),
    faceMatchStatus: v.optional(v.string()),
    amlStatus: v.optional(v.string()),
    ipAnalysisStatus: v.optional(v.string()),
    cnicMasked: v.optional(v.string()),
    cnicHash: v.optional(v.string()),
    submittedAt: v.number(),
    verifiedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_providerSessionId", ["providerSessionId"])
    .index("by_vendorData", ["vendorData"])
    .index("by_status_and_submittedAt", ["status", "submittedAt"])
    .index("by_role_and_status", ["role", "status"])
    .index("by_type_and_role_and_status", ["type", "role", "status"]),

  // Stores only provider references and decision metadata for authenticated
  // Didit events that could not yet be joined to a local verification. The
  // full webhook body (which may contain sensitive identity data) is never kept.
  diditWebhookReceipts: defineTable({
    eventKey: v.string(),
    providerSessionId: v.string(),
    receivedAt: v.number(),
    providerEventAt: v.optional(v.number()),
    state: v.union(v.literal("pending"), v.literal("applied")),
    attemptCount: v.number(),
    nextAttemptAt: v.number(),
    lastAttemptAt: v.optional(v.number()),
    lastErrorCode: v.optional(v.string()),
    resolvedVerificationId: v.optional(v.id("identityVerifications")),
    resolvedAt: v.optional(v.number()),
  })
    .index("by_eventKey", ["eventKey"])
    .index("by_state_and_nextAttemptAt", ["state", "nextAttemptAt"])
    .index("by_providerSessionId", ["providerSessionId"]),

  // ============================================
  // FRIENDSHIPS
  // ============================================
  friendships: defineTable({
    userId: v.id("users"),
    friendId: v.id("users"),
    friendUsername: v.string(),
    createdAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_friendId", ["friendId"])
    .index("by_userId_and_friendId", ["userId", "friendId"]),

  // ============================================
  // USER BLOCKS
  // ============================================
  userBlocks: defineTable({
    userId: v.id("users"),
    blockedUserId: v.id("users"),
    createdAt: v.number(),
    // Missing on historical rows; only new explicit privacy actions set this.
    source: v.optional(v.literal("user_action")),
  })
    .index("by_userId", ["userId"])
    .index("by_blockedUserId", ["blockedUserId"])
    .index("by_userId_and_blockedUserId", ["userId", "blockedUserId"]),

  // ============================================
  // WALLET TRANSACTIONS
  // ============================================
  walletTransactions: defineTable({
    userId: v.id("users"),
    type: v.union(
      v.literal("deposit"),
      v.literal("withdrawal"),
      v.literal("booking_payment"),
      v.literal("refund"),
      v.literal("hold"),
      v.literal("hold_release"),
      v.literal("hold_capture")
    ),
    amount: v.number(),
    status: v.union(
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed")
    ),
    reference: v.optional(v.string()),
    metadata: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_userId_and_status_and_createdAt", ["userId", "status", "createdAt"])
    .index("by_type", ["type"])
    .index("by_type_and_status", ["type", "status"])
    .index("by_type_and_status_and_createdAt", ["type", "status", "createdAt"])
    .index("by_reference", ["reference"])
    .index("by_userId_and_reference", ["userId", "reference"])
    .index("by_metadata_originalHoldReference", ["metadata.originalHoldReference"])
    .index("by_metadata_originalReference", ["metadata.originalReference"])
    .index("by_userId_and_metadata_matchroomId", ["userId", "metadata.matchroomId"])
    .index("by_userId_and_metadata_challengeId", ["userId", "metadata.challengeId"])
    .index("by_metadata_originalCaptureReference", ["metadata.originalCaptureReference"])
    .index("by_metadata_originalTransactionId", ["metadata.originalTransactionId"])
    .index("by_metadata_paymentReceiptId", ["metadata.paymentReceiptId"])
    .index("by_metadata_matchroomId", ["metadata.matchroomId"]),

  // Authoritative platform revenue accounting events. Amounts are integer paisa;
  // walletTransactions remains the user/venue balance ledger.
  matchhaiRevenueEvents: defineTable({
    idempotencyKey: v.string(),
    eventType: v.union(v.literal("commission_recognized"), v.literal("commission_reversed"), v.literal("cancellation_fee_recognized")),
    amountMinor: v.number(),
    currency: v.literal("PKR"),
    matchroomId: v.optional(v.id("matchrooms")),
    sourceReference: v.string(),
    walletTransactionId: v.optional(v.id("walletTransactions")),
    supportTicketId: v.optional(v.id("supportTickets")),
    originalPayoutReference: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_matchroomId_and_eventType", ["matchroomId", "eventType"])
    .index("by_supportTicketId", ["supportTicketId"]),

  matchhaiRevenueDailyTotals: defineTable({
    dayStartAt: v.number(),
    commissionRecognizedMinor: v.number(),
    commissionReversedMinor: v.number(),
    cancellationFeeMinor: v.number(),
    eventCount: v.number(),
  }).index("by_dayStartAt", ["dayStartAt"]),

  matchhaiRevenueReconciliationReviews: defineTable({
    payoutReference: v.string(),
    walletTransactionId: v.optional(v.id("walletTransactions")),
    reason: v.string(),
    status: v.union(v.literal("open"), v.literal("resolved")),
    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    resolvedAt: v.optional(v.number()),
  })
    .index("by_payoutReference", ["payoutReference"])
    .index("by_status_and_lastSeenAt", ["status", "lastSeenAt"]),

  phoneVerifications: defineTable({
    userId: v.optional(v.id("users")),
    phoneHash: v.string(),
    phoneMasked: v.string(),
    otpHash: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("expired"),
      v.literal("failed")
    ),
    attempts: v.number(),
    resendCount: v.number(),
    provider: v.literal("veevotech"),
    providerMessageId: v.optional(v.string()),
    receiverNetwork: v.optional(v.string()),
    providerStatus: v.optional(v.string()),
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_phoneHash_and_createdAt", ["phoneHash", "createdAt"])
    .index("by_phoneHash_and_status_and_updatedAt", ["phoneHash", "status", "updatedAt"]),

  paymentIntents: defineTable({
    userId: v.id("users"), environment: v.union(v.literal("synthetic"), v.literal("sandbox"), v.literal("production")), purpose: paymentPurposeValidator,
    quote: paymentQuoteValidator, state: v.literal("created"), requestKey: v.string(), requestIdentity: v.string(),
    createdAt: v.number(), updatedAt: v.number(),
  })
    .index("by_userId_and_environment_and_requestKey", ["userId", "environment", "requestKey"])
    .index("by_userId_and_environment_and_createdAt", ["userId", "environment", "createdAt"])
    .index("by_userId", ["userId"]),

  paymentReceipts: defineTable(v.union(v.object({
    intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), userId: v.id("users"),
    provider: v.literal("mock"), environment: v.literal("synthetic"), scope: v.literal("synthetic_v1"),
    reference: v.string(), verification: v.literal("synthetic"), outcome: v.literal("paid"),
    currency: v.literal("PKR"), amountMinor: v.number(), applicationState: v.union(v.literal("pending"), v.literal("applied")),
    walletTransactionId: v.optional(v.id("walletTransactions")), appliedAt: v.optional(v.number()), createdAt: v.number(),
  }), v.object({
    intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), userId: v.id("users"),
    provider: v.literal("payfast"), environment: v.literal("sandbox"), scope: v.literal("payfast_ipn_sandbox_v1"),
    reference: v.string(), verification: v.literal("payfast_ipn"), outcome: v.literal("paid"),
    merchantId: v.union(v.literal("102"), v.literal("14833")), basketId: v.string(),
    providerTransactionId: v.string(), transactionIdProvenance: v.literal("ipn_field_not_common_hash_authenticated"),
    amountVerificationBasis: v.union(v.literal("provider_written_token_amount_binding_assurance"), v.literal("static_qr_validation_data")),
    currency: v.literal("PKR"), amountMinor: v.number(), verificationEvidenceId: v.id("payfastIpnInbox"),
    tokenIssueEventId: v.id("paymentEvents"), applicationState: v.union(v.literal("pending"), v.literal("review"), v.literal("applied")),
    walletTransactionId: v.optional(v.id("walletTransactions")), appliedAt: v.optional(v.number()),
    fulfillmentState: v.optional(v.union(v.literal("pending"), v.literal("fulfilled"), v.literal("wallet_credit_only"), v.literal("review"))),
    fulfillmentErrorCode: v.optional(v.string()), fulfilledAt: v.optional(v.number()),
    createdAt: v.number(), verifiedAt: v.number(),
  }), v.object({
    intentId: v.id("paymentIntents"), attemptId: v.id("paymentTransactions"), userId: v.id("users"),
    provider: v.literal("payfast"), environment: v.literal("production"), scope: v.literal("payfast_merchant_portal_review_v1"),
    reference: v.string(), verification: v.literal("payfast_ipn"), outcome: v.literal("paid"),
    merchantId: v.literal("795495"), basketId: v.string(), providerTransactionId: v.string(),
    transactionIdProvenance: v.literal("merchant_portal_transaction_detail"),
    amountVerificationBasis: v.literal("merchant_portal_transaction_detail"), currency: v.literal("PKR"), amountMinor: v.number(),
    verificationEvidenceId: v.id("payfastIpnInbox"), reconciliationEvidenceId: v.id("payfastFinancialReviews"),
    applicationState: v.union(v.literal("pending"), v.literal("review"), v.literal("applied")),
    walletTransactionId: v.optional(v.id("walletTransactions")), appliedAt: v.optional(v.number()),
    fulfillmentState: v.optional(v.union(v.literal("pending"), v.literal("fulfilled"), v.literal("wallet_credit_only"), v.literal("review"))),
    fulfillmentErrorCode: v.optional(v.string()), fulfilledAt: v.optional(v.number()), createdAt: v.number(), verifiedAt: v.number(),
  })))
    .index("by_attemptId", ["attemptId"])
    .index("by_provider_and_environment_and_scope_and_reference", ["provider", "environment", "scope", "reference"])
    .index("by_userId_and_applicationState", ["userId", "applicationState"]),

  // An append-only, audited record of a reviewer reconciling one authenticated
  // callback against the official Merchant Portal transaction detail.
  payfastFinancialReviews: defineTable({
    attemptId: v.id("paymentTransactions"), intentId: v.id("paymentIntents"), inboxId: v.id("payfastIpnInbox"),
    reviewerId: v.id("users"), merchantId: v.literal("795495"), basketId: v.string(), transactionId: v.string(),
    amountMinor: v.number(), currency: v.literal("PKR"), evidenceReference: v.string(), evidenceCheckedAt: v.number(), createdAt: v.number(),
  }).index("by_attemptId", ["attemptId"]).index("by_inboxId", ["inboxId"]),

  // This register records internal wallet refunds after their ledger operation
  // commits. Provider-originated refunds remain separate lifecycle records and
  // cannot be completed from a request response alone.
  paymentRefunds: defineTable({
    refundKey: v.string(),
    kind: v.union(v.literal("internal_wallet"), v.literal("provider_original_instrument")),
    status: v.union(v.literal("requested"), v.literal("approved"), v.literal("submitted"),
      v.literal("pending_confirmation"), v.literal("completed"), v.literal("failed"),
      v.literal("unknown"), v.literal("needs_review"), v.literal("disputed"), v.literal("unresolved")),
    userId: v.id("users"), currency: v.literal("PKR"), amountMinor: v.number(),
    originalWalletTransactionId: v.id("walletTransactions"),
    refundWalletTransactionId: v.optional(v.id("walletTransactions")),
    provider: v.optional(v.union(v.literal("easypaisa"), v.literal("payfast"))),
    environment: v.optional(v.union(v.literal("sandbox"), v.literal("production"), v.literal("legacy"))),
    providerReference: v.optional(v.string()), evidenceSource: v.optional(v.string()),
    evidenceReference: v.optional(v.string()), reason: v.optional(v.string()),
    originalPaymentReceiptId: v.optional(v.id("paymentReceipts")),
    requestedBy: v.optional(v.id("users")), reviewedBy: v.optional(v.id("users")),
    requestedAt: v.optional(v.number()), reviewedAt: v.optional(v.number()), completedAt: v.optional(v.number()),
    createdAt: v.number(), updatedAt: v.number(),
  })
    .index("by_refundKey", ["refundKey"])
    .index("by_originalWalletTransactionId", ["originalWalletTransactionId"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_status_and_createdAt", ["status", "createdAt"])
    .index("by_provider_and_providerReference", ["provider", "providerReference"])
    .index("by_createdAt", ["createdAt"]),

  payfastRefundReviews: defineTable({
    refundId: v.id("paymentRefunds"), receiptId: v.id("paymentReceipts"), reviewerId: v.id("users"),
    merchantId: v.literal("795495"), providerTransactionId: v.string(), providerRefundReference: v.string(),
    amountMinor: v.number(), status: v.union(v.literal("pending_confirmation"), v.literal("completed"),
      v.literal("failed"), v.literal("unknown"), v.literal("needs_review"), v.literal("disputed"), v.literal("unresolved")),
    evidenceSource: v.literal("payfast_merchant_portal"), evidenceReference: v.string(), evidenceCheckedAt: v.number(), createdAt: v.number(),
  })
    .index("by_refundId_and_createdAt", ["refundId", "createdAt"])
    .index("by_providerRefundReference", ["providerRefundReference"]),

  payfastSettlementEvidence: defineTable({
    settlementKey: v.string(), merchantId: v.literal("795495"), environment: v.literal("production"),
    settlementReference: v.string(), settlementDate: v.number(), currency: v.literal("PKR"),
    paymentReceiptIds: v.array(v.id("paymentReceipts")), paymentRefundIds: v.array(v.id("paymentRefunds")),
    grossMinor: v.number(), refundedMinor: v.number(), feeMinor: v.number(), taxMinor: v.number(),
    adjustmentMinor: v.number(), netMinor: v.number(), bankReference: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("reconciled"), v.literal("disputed"), v.literal("unresolved")),
    evidenceReference: v.string(), evidenceCheckedAt: v.number(), reviewerId: v.id("users"),
    discrepancyCodes: v.array(v.string()), createdAt: v.number(), updatedAt: v.number(),
  })
    .index("by_settlementKey", ["settlementKey"])
    .index("by_settlementReference", ["settlementReference"])
    .index("by_status_and_settlementDate", ["status", "settlementDate"])
    .index("by_settlementDate", ["settlementDate"]),

  // Durable production payment-attempt audit totals plus an operational
  // initiation kill switch. Totals are informational and do not cap payments.
  payfastPilotBudgets: defineTable({
    pilotKey: v.literal("founder_controlled_2026_v1"),
    attemptsReserved: v.number(),
    grossReservedMinor: v.number(),
    initiationEnabled: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_pilotKey", ["pilotKey"]),

  payfastPilotAttempts: defineTable({
    pilotKey: v.literal("founder_controlled_2026_v1"),
    requestKey: v.string(),
    providerAttemptId: v.string(),
    intentId: v.optional(v.id("paymentIntents")), paymentAttemptId: v.optional(v.id("paymentTransactions")),
    payerUserId: v.id("users"),
    venueId: v.id("zones"),
    amountMinor: v.number(),
    providerTransactionId: v.optional(v.string()),
    state: v.union(v.literal("reserved"), v.literal("submitted"), v.literal("pending"),
      v.literal("paid"), v.literal("failed"), v.literal("cancelled"), v.literal("unknown"), v.literal("needs_review")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_pilotKey_and_requestKey", ["pilotKey", "requestKey"])
    .index("by_providerAttemptId", ["providerAttemptId"])
    .index("by_payerUserId_and_createdAt", ["payerUserId", "createdAt"]),

  // PayFast callback evidence is deliberately separate from verified financial
  // receipts. Standard validation_hash omits the amount and transaction ID.
  payfastIpnInbox: defineTable({
    attemptId: v.optional(v.id("paymentTransactions")), pilotAttemptId: v.optional(v.id("payfastPilotAttempts")),
    intentId: v.optional(v.id("paymentIntents")),
    userId: v.optional(v.id("users")), basketId: v.optional(v.string()),
    merchantId: v.optional(v.union(v.literal("102"), v.literal("14833"), v.literal("795495"))),
    environment: v.union(v.literal("sandbox"), v.literal("production")), state: v.union(v.literal("needs_review"), v.literal("conflict"),
      v.literal("verified"), v.literal("failed"), v.literal("pending")),
    transactionId: v.string(), requestId: v.string(), merchantReference: v.optional(v.string()),
    errorCode: v.string(), currency: v.string(), reportedAmount: v.string(), transactionAmount: v.optional(v.string()),
    paymentName: v.optional(v.string()), qrType: v.optional(v.string()), transactionStatus: v.optional(v.string()),
    validationHash: v.string(), validationData: v.optional(v.string()),
    amountBinding: v.union(v.literal("common_hash_only"), v.literal("static_qr")),
    amountMatchesQuote: v.union(v.boolean(), v.null()), issueCodes: v.array(v.string()),
    fingerprint: v.string(), conflictingTransactionId: v.optional(v.string()), conflictingFingerprint: v.optional(v.string()),
    deliveryCount: v.number(), conflictCount: v.number(), firstReceivedAt: v.number(), lastReceivedAt: v.number(),
    lastRequestId: v.string(),
  })
    .index("by_userId", ["userId"])
    .index("by_attemptId", ["attemptId"])
    .index("by_attemptId_and_transactionId", ["attemptId", "transactionId"])
    .index("by_basketId_and_transactionId", ["basketId", "transactionId"])
    .index("by_transactionId", ["transactionId"])
    .index("by_state_and_firstReceivedAt", ["state", "firstReceivedAt"]),

  paymentEvents: defineTable({
    intentId: v.id("paymentIntents"), actorId: v.optional(v.id("users")),
    actorKind: v.optional(v.union(v.literal("user"), v.literal("synthetic_adapter"), v.literal("payfast_adapter"))),
    kind: v.union(v.literal("intent_created"), v.literal("attempt_created"), v.literal("receipt_recorded"), v.literal("receipt_applied"),
      v.literal("simulation_started"), v.literal("simulation_pending"), v.literal("simulation_finished"),
      v.literal("payfast_token_request_claimed"), v.literal("payfast_token_issued"), v.literal("payfast_token_issued_withheld_for_review"),
      v.literal("payfast_token_outcome_unknown"), v.literal("payfast_ipn_verified"),
      v.literal("domain_fulfillment_succeeded"), v.literal("domain_fulfillment_fallback")),
    simulationOutcome: v.optional(v.union(v.literal("failed"), v.literal("expired"), v.literal("cancelled"))),
    attemptId: v.optional(v.id("paymentTransactions")),
    receiptId: v.optional(v.id("paymentReceipts")),
    walletTransactionId: v.optional(v.id("walletTransactions")),
    environment: v.union(v.literal("synthetic"), v.literal("sandbox"), v.literal("production")), createdAt: v.number(),
  })
    .index("by_intentId", ["intentId"])
    .index("by_attemptId_and_kind", ["attemptId", "kind"])
    .index("by_kind_and_createdAt", ["kind", "createdAt"]),

  payfastCheckoutLaunches: defineTable({
    grantHash: v.string(), attemptId: v.id("paymentTransactions"), intentId: v.id("paymentIntents"),
    ownerUserId: v.id("users"), merchantId: v.union(v.literal("14833"), v.literal("102"), v.literal("795495")),
    amountMinor: v.number(), currency: v.literal("PKR"), purposeIdentity: v.string(),
    state: v.union(v.literal("preparing"), v.literal("ready"), v.literal("consumed"), v.literal("failed")),
    createdAt: v.number(), expiresAt: v.number(), consumedAt: v.optional(v.number()),
    formFields: v.optional(v.array(v.object({ name: v.string(), value: v.string() }))),
  })
    .index("by_grantHash", ["grantHash"])
    .index("by_attemptId", ["attemptId"])
    .index("by_expiresAt", ["expiresAt"]),

  paymentTransactions: defineTable({
    provider: v.union(v.literal("easypaisa"), v.literal("mock"), v.literal("payfast")),
    paymentIntentId: v.optional(v.id("paymentIntents")),
    payfastMerchantId: v.optional(v.union(v.literal("14833"), v.literal("102"), v.literal("795495"))),
    attemptRequestKey: v.optional(v.string()),
    receiptId: v.optional(v.id("paymentReceipts")),
    environment: v.optional(v.union(v.literal("synthetic"), v.literal("sandbox"), v.literal("production"))),
    mockScenario: v.optional(mockScenarioValidator),
    mockJobId: v.optional(v.id("_scheduled_functions")),
    mockGeneration: v.optional(v.number()), mockDeadline: v.optional(v.number()), mockRecoveryCount: v.optional(v.number()),
    mockPhase: v.optional(v.union(v.literal("complete"), v.literal("expire"), v.literal("apply"))),
    amountMinor: v.optional(v.number()),
    kind: v.union(v.literal("booking_intent"), v.literal("wallet_topup")),
    status: v.union(
      v.literal("created"),
      v.literal("redirected"),
      v.literal("token_received"),
      v.literal("pending"),
      v.literal("paid"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("cancelled")
    ),
    userId: v.id("users"),
    bookingIntentId: v.optional(v.id("bookingIntents")),
    amount: v.number(),
    currency: v.string(),
    orderRefNum: v.string(),
    checkoutToken: v.optional(v.string()),
    payfastTokenRequestState: v.optional(v.union(v.literal("requesting"), v.literal("issued"), v.literal("unknown"))),
    payfastTokenRequestClaimId: v.optional(v.string()),
    payfastTokenRequestStartedAt: v.optional(v.number()),
    payfastTokenRequestResolvedAt: v.optional(v.number()),
    checkoutUrl: v.optional(v.string()),
    appReturnUrl: v.optional(v.string()),
    providerStatus: v.optional(v.string()),
    providerDescription: v.optional(v.string()),
    paymentMethod: v.optional(v.string()),
    authToken: v.optional(v.string()),
    providerReference: v.optional(v.string()),
    providerPayload: v.optional(v.any()),
    callbackCount: v.optional(v.number()),
    lastCallbackAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    processedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    nextReconcileAt: v.optional(v.number()),
    inquiryClaimGeneration: v.optional(v.number()),
    inquiryClaimExpiresAt: v.optional(v.number()),
    nextInquiryAt: v.optional(v.number()),
    reconcileScheduledAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_userId_and_status_and_createdAt", ["userId", "status", "createdAt"])
    .index("by_orderRefNum", ["orderRefNum"])
    .index("by_userId_and_provider_and_orderRefNum", ["userId", "provider", "orderRefNum"])
    .index("by_paymentIntentId", ["paymentIntentId"])
    .index("by_checkoutToken", ["checkoutToken"])
    .index("by_userId_and_provider_and_createdAt", ["userId", "provider", "createdAt"])
    .index("by_userId_and_provider_and_environment_and_kind_and_createdAt", ["userId", "provider", "environment", "kind", "createdAt"])
    .index("by_userId_and_provider_and_status_and_createdAt", ["userId", "provider", "status", "createdAt"])
    .index("by_bookingIntentId", ["bookingIntentId"])
    .index("by_bookingIntentId_and_provider", ["bookingIntentId", "provider"])
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_status_and_createdAt", ["status", "createdAt"])
    .index("by_provider_and_createdAt", ["provider", "createdAt"])
    .index("by_provider_and_providerReference", ["provider", "providerReference"])
    .index("by_provider_and_status_and_createdAt", ["provider", "status", "createdAt"])
    .index("by_provider_and_status_and_nextReconcileAt", ["provider", "status", "nextReconcileAt"])
    .index("by_provider_and_kind_and_createdAt", ["provider", "kind", "createdAt"]),

  // ============================================
  // MATCHROOMS
  // ============================================
  matchrooms: defineTable({
    // Core
    hostUid: v.string(), // Can be string or ID - Firebase uses string UID
    hostName: v.string(),
    game: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    status: v.union(
      v.literal("open"),
      v.literal("in-progress"),
      v.literal("completed"),
      v.literal("locked"),
      v.literal("expired"),
      v.literal("cancelled")
    ),

    // Players
    maxPlayers: v.number(),
    currentPlayers: v.number(),
    players: v.array(playerValidator),
    playerUids: v.array(v.string()),

    // Location
    location: v.optional(v.string()),
    coordinates: v.optional(v.object({
      latitude: v.number(),
      longitude: v.number(),
    })),
    locationMode: v.optional(v.union(v.literal("zone"), v.literal("broadcast"))),
    broadcastAreas: v.optional(v.array(v.string())),
    broadcastRequestStatus: v.optional(
      v.union(
        v.literal("idle"),
        v.literal("waiting_for_fill"),
        v.literal("waiting_for_zones"),
        v.literal("zone_confirmed"),
        v.literal("failed"),
        v.literal("expired"),
        v.literal("cancelled")
      )
    ),
    broadcastRequestStartedAt: v.optional(v.number()),
    broadcastRequestExpiresAt: v.optional(v.number()),
    confirmedZoneId: v.optional(v.string()),
    confirmedBranchId: v.optional(v.string()),
    venueConfirmedAt: v.optional(v.number()),
    refundStatus: v.optional(
      v.union(v.literal("none"), v.literal("pending"), v.literal("completed"))
    ),
    refundCompletedAt: v.optional(v.number()),
    zoneId: v.optional(v.string()),
    zoneOwnerUid: v.optional(v.string()),
    branchId: v.optional(v.string()),
    resourceIds: v.optional(v.array(v.id("zoneResources"))),

    // Timing & Pricing
    startTime: v.optional(v.number()),
    startedAt: v.optional(v.number()),
    startedWithFullRoster: v.optional(v.boolean()),
    startedPlayerCount: v.optional(v.number()),
    scheduledDate: v.optional(v.string()),
    scheduledTime: v.optional(v.string()),
    scheduledStartAt: v.optional(v.number()),
    lockAt: v.optional(v.number()),
    lifecycleDueAt: v.optional(v.number()),
    lifecycleScheduledAt: v.optional(v.number()),
    lifecycleScheduledFnId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    durationMinutes: v.optional(v.number()),
    pricing: v.object({
      perPlayer: v.number(),
      currency: v.string(),
    }),
    requestedResourceAssetType: v.optional(v.string()),
    requestedResourceSurface: v.optional(v.string()),
    requestedResourceTier: v.optional(v.string()),
    selectedZoneRateKey: v.optional(v.string()),
    matchCode: v.optional(v.string()),
    flexibility: v.optional(v.string()),
    bookingSource: v.optional(v.string()),
    skipBookingRequest: v.optional(v.boolean()),

    // Game-Specific Fields
    format: v.optional(v.string()),
    seriesType: v.optional(v.string()),
    durationHours: v.optional(v.number()),
    selectedMaps: v.optional(v.array(v.string())),
    skillLevel: v.optional(v.string()),
    hostSkillScore: v.optional(v.number()),
    hostSkillTier: v.optional(v.string()),
    hostRole: v.optional(v.string()),
    hostSkillContext: v.optional(v.any()),

    // Live Fairness Stats
    avgSkillScoreLive: v.optional(v.number()),
    totalSkillSum: v.optional(v.number()),
    ratedPlayerCount: v.optional(v.number()),

    // Game-specific options
    playstyle: v.optional(v.string()),
    rankRequirement: v.optional(v.string()),
    overs: v.optional(v.number()),
    sidePreference: v.optional(v.string()),
    composition: v.optional(v.string()),
    battingOrder: v.optional(v.string()),
    battingStyle: v.optional(v.string()),
    bowlingStyle: v.optional(v.string()),
    bowlingOrder: v.optional(v.string()),
    ruleset: v.optional(v.any()),

    // Slot-based System
    slotsA: v.array(slotValidator),
    slotsB: v.array(slotValidator),
    captainUidA: v.optional(v.string()),
    captainUidB: v.optional(v.string()),

    // Team fields
    teamMode: v.optional(v.union(v.literal("team"), v.literal("solo"))),
    teamId: v.optional(v.string()),
    teamName: v.optional(v.string()),
    reservedSlots: v.optional(v.number()),
    teamPaymentMode: v.optional(v.union(v.literal("captain_pays_all"), v.literal("captain_pays_self"))),
    assignedTeamMembers: v.optional(v.array(v.object({
      uid: v.string(),
      username: v.string(),
      role: v.string(),
    }))),

    // Lock/Privacy
    isPrivate: v.optional(v.boolean()),
    isLocked: v.optional(v.boolean()),
    lockedAt: v.optional(v.number()),
    zoneAdminApproved: v.optional(v.boolean()),

    // Payment
    paymentStatus: v.optional(v.union(v.literal("paid"), v.literal("unpaid"))),
    paymentAmount: v.optional(v.number()),
    paymentReservedSlots: v.optional(v.number()),
    paymentCurrency: v.optional(v.string()),
    sourcePaymentOrderRefNum: v.optional(v.string()),
    // P1: per-user idempotency key for the direct wallet/free create path. A
    // stable key generated once per create attempt lets the server return the
    // existing room (instead of inserting a duplicate + double-debiting the
    // wallet) when the same attempt is retried (double-tap, network retry).
    clientCreateRequestId: v.optional(v.string()),
    createFinancialIdentity: v.optional(v.string()),
    merchantSettlementStatus: v.optional(v.union(v.literal("pending"), v.literal("captured"))),
    merchantSettlementAt: v.optional(v.number()),
    merchantSettlementAmount: v.optional(v.number()),
    merchantSettlementReference: v.optional(v.string()),
    venuePayoutStatus: v.optional(v.union(v.literal("pending"), v.literal("paid"))),
    venuePayoutAt: v.optional(v.number()),
    venuePayoutAmount: v.optional(v.number()),
    venuePayoutReference: v.optional(v.string()),
    venuePayoutEligibleAt: v.optional(v.number()),
    venuePayoutScheduledFnId: v.optional(v.string()),

    // Result verification
    resultVerification: v.optional(v.object({
      status: v.union(
        v.literal("pending"),
        v.literal("participant_vote"),
        v.literal("admin_review"),
        v.literal("resolved")
      ),
      team1Captain: v.optional(v.string()),
      team2Captain: v.optional(v.string()),
      captainReports: v.optional(v.object({
        team1Captain: v.optional(v.object({
          result: v.union(v.literal("team1"), v.literal("team2")),
          timestamp: v.optional(v.number()),
        })),
        team2Captain: v.optional(v.object({
          result: v.union(v.literal("team1"), v.literal("team2")),
          timestamp: v.optional(v.number()),
        })),
      })),
      participantVotes: v.optional(v.any()),
      deadline: v.optional(v.number()),
      votes: v.optional(v.any()),
      finalWinner: v.optional(v.union(v.literal("team1"), v.literal("team2"))),
      resolvedAt: v.optional(v.number()),
      resolutionSource: v.optional(v.string()),
      adminReviewReason: v.optional(v.string()),
      validationError: v.optional(v.string()),
      lifecyclePromptedAt: v.optional(v.number()),
    })),

    // Cancellation
    cancelledBy: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    cancelReason: v.optional(v.string()),
    cancelNote: v.optional(v.string()),

    // Walk-in data
    walkIn: v.optional(v.any()),

    // Skill rating application markers (idempotency for ELO updates).
    // Set once when a finalized verified result applies player/team ELO so the
    // same match can never be processed twice.
    skillRatingAppliedAt: v.optional(v.number()),
    skillRatingAppliedBy: v.optional(v.string()),
    skillRatingVersion: v.optional(v.number()),

    // Timestamps
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_zoneId_and_scheduledStartAt", ["zoneId", "scheduledStartAt"])
    .index("by_hostUid", ["hostUid"])
    .index("by_hostUid_and_clientCreateRequestId", ["hostUid", "clientCreateRequestId"])
    .index("by_hostUid_and_scheduledStartAt", ["hostUid", "scheduledStartAt"])
    .index("by_hostUid_and_createdAt", ["hostUid", "createdAt"])
    .index("by_status", ["status"])
    .index("by_status_and_lifecycleDueAt", ["status", "lifecycleDueAt"])
    .index("by_game", ["game"])
    .index("by_status_and_game", ["status", "game"])
    .index("by_status_and_game_and_scheduledStartAt", ["status", "game", "scheduledStartAt"])
    .index("by_zoneId", ["zoneId"])
    .index("by_zoneOwnerUid_and_status", ["zoneOwnerUid", "status"])
    .index("zoneOwnerUid_status_resultVerificationStatus_venuePayoutStatus", ["zoneOwnerUid", "status", "resultVerification.status", "venuePayoutStatus"])
    .index("by_zoneId_and_createdAt", ["zoneId", "createdAt"])
    .index("by_zoneId_and_status_and_createdAt", ["zoneId", "status", "createdAt"])
    .index("by_zoneId_and_bookingSource_and_createdAt", ["zoneId", "bookingSource", "createdAt"])
    .index("by_matchCode", ["matchCode"])
    .index("by_sourcePaymentOrderRefNum", ["sourcePaymentOrderRefNum"])
    .index("by_createdAt", ["createdAt"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["game"],
    })
    .searchIndex("search_location", {
      searchField: "location",
      filterFields: ["game"],
    }),

  // ============================================
  // MATCHROOM MEMBERS (player-scoped index)
  // ============================================
  // Join table enabling correct, scalable "rooms this user is in" queries.
  // Convex cannot index array membership (matchrooms.playerUids), so user-scoped
  // lists previously scanned the global newest-200 rooms and silently dropped a
  // user's older rooms at scale. Maintained on membership add; reads post-filter
  // against the live matchrooms.playerUids so stale rows can never cause wrong
  // results. `uid` mirrors the value stored in matchrooms.playerUids.
  matchroomMembers: defineTable({
    matchroomId: v.id("matchrooms"),
    uid: v.string(),
    createdAt: v.number(),
  })
    .index("by_uid", ["uid"])
    .index("by_uid_and_createdAt", ["uid", "createdAt"])
    .index("by_matchroomId", ["matchroomId"])
    .index("by_matchroomId_and_uid", ["matchroomId", "uid"]),

  // ============================================
  // BOOKING INTENTS
  // ============================================
  bookingIntents: defineTable({
    matchroomId: v.id("matchrooms"),
    createdByUid: v.id("users"),
    createdByUsername: v.optional(v.string()),
    side: v.union(v.literal("A"), v.literal("B")),
    selectedSlots: v.array(v.number()),
    selectedSlotIds: v.optional(v.array(v.string())),
    role: v.optional(v.string()),
    source: v.optional(
      v.union(
        v.literal("direct_join"),
        v.literal("captain_approved_join"),
        v.literal("captain_invite")
      )
    ),
    sourceNotificationId: v.optional(v.id("notifications")),
    status: v.union(
      v.literal("pending_approvals"),
      v.literal("approved"),
      v.literal("approved_pending_payment"),
      v.literal("confirmed"),
      v.literal("rejected"),
      v.literal("expired"),
      v.literal("cancelled")
    ),

    // Approvals
    captainApproval: v.optional(
      v.object({
        approved: v.boolean(),
        approvedAt: v.optional(v.number()),
      })
    ),
    zoneApproval: v.optional(
      v.object({
        approved: v.boolean(),
        approvedAt: v.optional(v.number()),
      })
    ),

    // Pricing
    pricing: v.optional(
      v.object({
        totalCost: v.number(),
        perPlayerCost: v.number(),
        currency: v.optional(v.string()),
      })
    ),

    // Game reference
    game: v.optional(v.string()),

    // Payment
    paymentStatus: v.union(v.literal("unpaid"), v.literal("paid")),
    heldStatus: v.optional(
      v.union(
        v.literal("none"),
        v.literal("held"),
        v.literal("captured"),
        v.literal("released"),
        v.literal("refunded")
      )
    ),
    heldReference: v.optional(v.string()),
    heldAmount: v.optional(v.number()),
    heldCreatedAt: v.optional(v.number()),
    heldCapturedAt: v.optional(v.number()),
    bookingSupportRefundedAmount: v.optional(v.number()),
    heldReleasedAt: v.optional(v.number()),
    captureScheduledAt: v.optional(v.number()),
    captureScheduledFnId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    activePaymentTransactionId: v.optional(v.id("paymentTransactions")),
    activePaymentOrderRefNum: v.optional(v.string()),
    activePaymentExpiresAt: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_matchroomId", ["matchroomId"])
    .index("by_createdByUid", ["createdByUid"])
    .index("by_createdByUid_matchroomId", ["createdByUid", "matchroomId"])
    .index("by_creator_room_payment_status_createdAt", ["createdByUid", "matchroomId", "paymentStatus", "status", "createdAt"])
    .index("by_createdByUid_status_updatedAt", ["createdByUid", "status", "updatedAt"])
    .index("by_status", ["status"])
    .index("by_sourceNotificationId", ["sourceNotificationId"]),

  // ============================================
  // BOOKING REQUESTS
  // ============================================
  bookingRequests: defineTable({
    userId: v.id("users"),
    gameKey: v.string(),
    zoneId: v.optional(v.id("zones")),
    userName: v.optional(v.string()),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    maxPlayers: v.optional(v.number()),
    format: v.optional(v.string()),
    seriesType: v.optional(v.string()),
    durationHours: v.optional(v.number()),
    selectedMaps: v.optional(v.array(v.string())),
    skillLevel: v.optional(v.string()),
    hostSkillScore: v.optional(v.number()),
    hostSkillTier: v.optional(v.string()),
    hostSkillContext: v.optional(v.any()),
    overs: v.optional(v.string()),
    teamMode: v.optional(v.union(v.literal("solo"), v.literal("team"))),
    teamId: v.optional(v.string()),
    reservedSlots: v.optional(v.number()),
    requestKind: v.optional(
      v.union(v.literal("direct_zone"), v.literal("broadcast_fanout"))
    ),
    workflowVersion: v.optional(
      v.union(v.literal("legacy_v1"), v.literal("canonical_v2"))
    ),
    fanoutGroupKey: v.optional(v.string()),
    responseExpiresAt: v.optional(v.number()),
    targetAreaLabel: v.optional(v.string()),
    closedReason: v.optional(v.string()),
    status: v.union(
      v.literal("open"),
      v.literal("pending_payment"),
      v.literal("accepted"),
      v.literal("expired"),
      v.literal("cancelled")
    ),

    preferredDate: v.optional(v.number()),
    preferredTime: v.optional(v.string()),
    scheduledStartAt: v.optional(v.number()),
    flexibilityWindow: v.optional(v.string()),
    locationMode: v.optional(v.union(v.literal("zone"), v.literal("broadcast"))),
    preferredAreas: v.optional(v.array(v.string())),
    budgetPerPlayer: v.optional(v.number()),
    currency: v.optional(v.string()),
    playerCount: v.number(),
    paymentStatus: v.optional(v.union(v.literal("paid"), v.literal("unpaid"))),
    paymentAmount: v.optional(v.number()),
    paymentReservedSlots: v.optional(v.number()),
    requestedResourceAssetType: v.optional(v.string()),
    requestedResourceSurface: v.optional(v.string()),
    requestedResourceTier: v.optional(v.string()),
    selectedZoneRateKey: v.optional(v.string()),
    matchroomId: v.optional(v.id("matchrooms")),
    allocatedBranchId: v.optional(v.string()),
    allocatedResourceIds: v.optional(v.array(v.id("zoneResources"))),
    allocatedAt: v.optional(v.number()),
    allocatedByUid: v.optional(v.string()),
    lifecycleStatus: v.optional(v.string()),
    lifecycleDueAt: v.optional(v.number()),
    notes: v.optional(v.string()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_zoneId_and_scheduledStartAt", ["zoneId", "scheduledStartAt"])
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_zoneId", ["zoneId"])
    .index("by_matchroomId", ["matchroomId"])
    .index("by_status", ["status"])
    .index("by_status_and_lifecycleDueAt", ["status", "lifecycleDueAt"])
    .index("by_gameKey", ["gameKey"])
    .index("by_zoneId_and_status", ["zoneId", "status"])
    .index("by_zoneId_and_status_and_updatedAt", ["zoneId", "status", "updatedAt"])
    .index("by_zoneId_and_requestKind_and_status_and_updatedAt", ["zoneId", "requestKind", "status", "updatedAt"])
    .index("by_zoneId_and_requestKind_and_updatedAt", ["zoneId", "requestKind", "updatedAt"]),

  // ============================================
  // ZONE OFFERS
  // ============================================
  zoneOffers: defineTable({
    requestId: v.id("bookingRequests"),
    zoneId: v.id("zones"),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("rejected"),
      v.literal("expired")
    ),
    offerType: v.optional(
      v.union(v.literal("standard_accept"), v.literal("counter_offer"))
    ),
    requestKind: v.optional(
      v.union(v.literal("direct_zone"), v.literal("broadcast_fanout"))
    ),

    proposedPrice: v.number(),
    proposedDate: v.optional(v.number()),
    proposedTime: v.optional(v.string()),
    // Real local-time epoch (ms) of the primary proposed slot. Source of truth
    // for the accepted start so crossing midnight rolls the day correctly.
    proposedStartAt: v.optional(v.number()),
    scheduleOptions: v.optional(v.array(v.object({
      date: v.string(),
      time: v.string(),
      endTime: v.optional(v.string()),
      startAt: v.optional(v.number()),
    }))),
    recipientUids: v.optional(v.array(v.string())),
    responses: v.optional(v.array(v.object({
      uid: v.string(),
      decision: v.union(v.literal("accepted"), v.literal("rejected")),
      respondedAt: v.number(),
      selectedOptionIndex: v.optional(v.number()),
    }))),
    selectedOptionIndex: v.optional(v.number()),
    resolvedMatchroomId: v.optional(v.id("matchrooms")),
    expiresAt: v.optional(v.number()),
    zoneName: v.optional(v.string()),
    zoneOwnerUid: v.optional(v.string()),
    branchId: v.optional(v.string()),
    branchName: v.optional(v.string()),
    resourceIds: v.optional(v.array(v.id("zoneResources"))),
    requestOwnerUid: v.optional(v.string()),
    message: v.optional(v.string()),
    responseExpiresAt: v.optional(v.number()),
    expiryScheduledAt: v.optional(v.number()),
    expiryScheduledFnId: v.optional(v.string()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_requestId", ["requestId"])
    .index("by_requestId_and_status", ["requestId", "status"])
    .index("by_zoneId", ["zoneId"])
    .index("by_status", ["status"])
    .index("by_zoneId_and_status_and_updatedAt", ["zoneId", "status", "updatedAt"])
    .index("by_zoneId_and_status_and_expiresAt", ["zoneId", "status", "expiresAt"]),

  // ============================================
  // TEAMS
  // ============================================
  teams: defineTable({
    name: v.string(),
    nameLower: v.string(),
    tag: v.optional(v.string()),
    game: v.string(),
    captainUid: v.id("users"),
    captainUsername: v.optional(v.string()),

    // Members
    memberUids: v.array(v.string()),
    memberCount: v.number(),
    maxMembers: v.number(),
    mainRosterSize: v.optional(v.number()),
    maxSubstitutes: v.optional(v.number()),

    // Logo/branding
    logoStorageId: v.optional(v.id("_storage")),
    logoUrl: v.optional(v.string()),

    // Stats
    stats: v.optional(
      v.object({
        wins: v.number(),
        losses: v.number(),
        matchesPlayed: v.number(),
      })
    ),

    // Per-game team ELO (1000-based), updated only by verified team-vs-team
    // challenge results. Keyed by canonical game key. Additive/optional so
    // existing teams keep validating; seeded from active-lineup average on first
    // rated match.
    eloByGame: v.optional(v.record(v.string(), v.number())),

    // Description
    description: v.optional(v.string()),

    status: v.optional(v.union(v.literal("active"), v.literal("deleted"))),
    deletedAt: v.optional(v.number()),
    deletedByUid: v.optional(v.id("users")),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_captainUid", ["captainUid"])
    .index("by_game", ["game"])
    .index("by_nameLower", ["nameLower"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["game"],
    }),

  // ============================================
  // TEAM MEMBERS
  // ============================================
  teamMembers: defineTable({
    teamId: v.id("teams"),
    odxerId: v.id("users"),
    username: v.string(),
    role: v.union(v.literal("captain"), v.literal("member")),
    rosterRole: v.optional(v.union(v.literal("main"), v.literal("substitute"))),
    rosterOrder: v.optional(v.number()),
    joinedAt: v.number(),
  })
    .index("by_teamId", ["teamId"])
    .index("by_userId", ["odxerId"])
    .index("by_teamId_and_userId", ["teamId", "odxerId"]),

  // ============================================
  // TEAM CHALLENGES
  // ============================================
  teamChallenges: defineTable({
    challengerTeamId: v.id("teams"),
    challengerTeamName: v.optional(v.string()),
    opponentTeamId: v.id("teams"),
    opponentTeamName: v.optional(v.string()),
    game: v.string(),
    gameKey: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("venue_proposed"),
      v.literal("venue_confirmed"),
      v.literal("admin_pending"),
      v.literal("completed"),
      v.literal("rejected"),
      v.literal("expired")
    ),
    captainAUid: v.optional(v.id("users")),
    captainAName: v.optional(v.string()),
    captainBUid: v.optional(v.id("users")),
    captainBName: v.optional(v.string()),
    format: v.optional(v.string()),
    seriesType: v.optional(v.string()),
    maxPlayers: v.optional(v.number()),
    scheduledDate: v.optional(v.string()),
    scheduledTime: v.optional(v.string()),
    pricePerPlayer: v.optional(v.number()),
    zoneRateKey: v.optional(v.string()),
    zoneRateLabel: v.optional(v.string()),
    zoneRatePrice: v.optional(v.number()),
    teamAPaymentStatus: v.optional(v.union(v.literal("unpaid"), v.literal("pending"), v.literal("paid"))),
    teamBPaymentStatus: v.optional(v.union(v.literal("unpaid"), v.literal("pending"), v.literal("paid"))),
    teamAPaymentAmount: v.optional(v.number()),
    teamBPaymentAmount: v.optional(v.number()),

    // ============================================
    // REBUILT CAPTAIN-PAID PAYMENT STATE MACHINE (server-owned)
    // ============================================
    // Only the captain of each team pays the full team amount. Funds are HELD
    // (escrow) on create/accept, CAPTURED when the challenge becomes valid/final,
    // or RELEASED back to the captain's wallet on any failure. State is owned by
    // the server; clients can only start payment or read status.
    paymentMode: v.optional(v.union(v.literal("free"), v.literal("paid"))),
    teamAPaymentState: v.optional(v.union(
      v.literal("unpaid"),
      v.literal("payment_required"),
      v.literal("held"),
      v.literal("captured"),
      v.literal("released"),
      v.literal("refunded"),
      v.literal("failed"),
      v.literal("expired"),
    )),
    teamBPaymentState: v.optional(v.union(
      v.literal("unpaid"),
      v.literal("payment_required"),
      v.literal("held"),
      v.literal("captured"),
      v.literal("released"),
      v.literal("refunded"),
      v.literal("failed"),
      v.literal("expired"),
    )),
    teamAPayerUid: v.optional(v.id("users")),
    teamBPayerUid: v.optional(v.id("users")),
    teamAAmountDue: v.optional(v.number()),
    teamBAmountDue: v.optional(v.number()),
    teamAHoldReference: v.optional(v.string()),
    teamBHoldReference: v.optional(v.string()),
    teamAProviderOrderRef: v.optional(v.string()),
    teamBProviderOrderRef: v.optional(v.string()),
    teamAHeldAt: v.optional(v.number()),
    teamBHeldAt: v.optional(v.number()),
    teamACapturedAt: v.optional(v.number()),
    teamBCapturedAt: v.optional(v.number()),
    teamAReleasedAt: v.optional(v.number()),
    teamBReleasedAt: v.optional(v.number()),
    commonAreas: v.optional(v.array(v.string())),
    proposedVenueByCaptainA: v.optional(
      v.object({
        zoneId: v.string(),
        venueName: v.string(),
        areaLabel: v.optional(v.union(v.string(), v.null())),
        branchId: v.optional(v.string()),
        branchName: v.optional(v.string()),
      })
    ),
    alternativeVenueByCaptainB: v.optional(
      v.object({
        zoneId: v.string(),
        venueName: v.string(),
        areaLabel: v.optional(v.union(v.string(), v.null())),
        branchId: v.optional(v.string()),
        branchName: v.optional(v.string()),
      })
    ),
    captainVenueChoices: v.optional(v.any()),
    confirmedVenue: v.optional(
      v.object({
        zoneId: v.string(),
        venueName: v.string(),
        areaLabel: v.optional(v.union(v.string(), v.null())),
        branchId: v.optional(v.string()),
        branchName: v.optional(v.string()),
      })
    ),
    chatId: v.optional(v.string()),
    matchroomId: v.optional(v.id("matchrooms")),
    bookingRequestId: v.optional(v.string()),
    adminReviewStatus: v.optional(
      v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.null())
    ),
    lineupA: v.optional(v.array(v.string())),
    lineupB: v.optional(v.array(v.string())),

    // Venue
    zoneId: v.optional(v.id("zones")),
    zoneName: v.optional(v.string()),
    scheduledAt: v.optional(v.number()),
    lifecycleDueAt: v.optional(v.number()),
    lifecycleScheduledAt: v.optional(v.number()),
    lifecycleScheduledFnId: v.optional(v.string()),

    // Result
    result: v.optional(
      v.object({
        winnerId: v.id("teams"),
        score: v.optional(v.string()),
      })
    ),

    message: v.optional(v.string()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_challengerTeamId", ["challengerTeamId"])
    .index("by_opponentTeamId", ["opponentTeamId"])
    .index("by_captainAUid_and_createdAt", ["captainAUid", "createdAt"])
    .index("by_captainBUid_and_createdAt", ["captainBUid", "createdAt"])
    .index("by_captainAUid_and_status", ["captainAUid", "status"])
    .index("by_captainAUid_status_teamAPaymentStatus", ["captainAUid", "status", "teamAPaymentStatus"])
    .index("by_captainBUid_and_status", ["captainBUid", "status"])
    .index("by_status", ["status"])
    .index("by_status_and_lifecycleDueAt", ["status", "lifecycleDueAt"])
    .index("by_matchroomId", ["matchroomId"]),

  // ============================================
  // RATING HISTORY (ELO LEDGER)
  // ============================================
  // Append-only audit trail of every ELO change applied by a verified,
  // finalized match result. Serves as the source of truth for "what happened"
  // and complements the per-matchroom idempotency marker. One row per
  // subject (player or team) per finalized match.
  ratingHistory: defineTable({
    matchroomId: v.id("matchrooms"),
    game: v.string(),
    subjectType: v.union(v.literal("player"), v.literal("team")),
    userId: v.optional(v.id("users")),
    teamId: v.optional(v.id("teams")),
    teamSide: v.optional(v.union(v.literal("team1"), v.literal("team2"))),
    oldElo: v.number(),
    newElo: v.number(),
    delta: v.number(),
    teamAverageElo: v.number(),
    opponentAverageElo: v.number(),
    matchroomAverageElo: v.optional(v.number()),
    expectedScore: v.number(),
    actualScore: v.number(),
    kFactor: v.number(),
    adjustmentFactors: v.optional(
      v.object({
        individual: v.optional(v.number()),
        matchroom: v.optional(v.number()),
      })
    ),
    resultSource: v.string(),
    appliedAt: v.number(),
  })
    .index("by_matchroomId", ["matchroomId"])
    .index("by_userId", ["userId"])
    .index("by_teamId", ["teamId"])
    .index("by_matchroom_and_user", ["matchroomId", "userId"]),

  // ============================================
  // TEAM CHALLENGE CHAT MESSAGES
  // ============================================
  teamChallengeChatMessages: defineTable({
    chatId: v.string(), // The challenge chat ID (matches teamChallenge ID or custom chat ID)
    // Kept as string for backwards compatibility with existing challenge chat messages.
    // Target shape: v.id("users") after a dedicated migration.
    senderUid: v.string(),
    senderName: v.string(),
    text: v.string(),
    type: v.optional(chatMessageTypeValidator),
    audioStorageId: v.optional(v.id("_storage")),
    audioDurationMs: v.optional(v.number()),
    attachment: v.optional(chatAttachmentValidator),
    reactions: v.optional(v.array(chatReactionValidator)),
    editedAt: v.optional(v.number()),
    clientMessageId: v.optional(v.string()),
    replyTo: v.optional(v.object({
      messageId: v.string(),
      senderName: v.string(),
      text: v.string(),
    })),
    deletedFor: v.optional(v.array(v.string())),
    createdAt: v.number(),
  })
    .index("by_chatId", ["chatId"])
    .index("by_senderUid", ["senderUid"])
    .index("by_chatId_and_createdAt", ["chatId", "createdAt"]),

  // ============================================
  // TEAM CHALLENGE CHATS (metadata)
  // ============================================
  teamChallengeChats: defineTable({
    chatId: v.string(), // External chat ID
    challengeId: v.optional(v.id("teamChallenges")),
    participantUids: v.optional(v.array(v.id("users"))),
    lastMessage: v.optional(v.object({
      text: v.string(),
      senderUid: v.id("users"),
      senderName: v.optional(v.string()),
      type: v.optional(chatMessageTypeValidator),
      audioDurationMs: v.optional(v.number()),
      createdAt: v.optional(v.number()),
    })),
    lastReadBy: v.optional(v.any()),
    pinnedMessageIds: v.optional(v.array(v.string())),
    updatedAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_chatId", ["chatId"]),

  teamChallengeChatMembers: defineTable({
    chatId: v.string(),
    userId: v.id("users"),
    joinedAt: v.number(),
    lastReadAt: v.optional(v.number()),
    unreadCount: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_chatId", ["chatId"])
    .index("by_userId", ["userId"])
    .index("by_userId_and_updatedAt", ["userId", "updatedAt"])
    .index("by_chatId_and_userId", ["chatId", "userId"]),

  // ============================================
  // ZONES
  // ============================================
  zones: defineTable({
    ownerUid: v.id("users"),
    ownerUsername: v.optional(v.string()),
    ownerFullName: v.optional(v.string()),

    // Core fields (Firebase compatible)
    name: v.string(), // Legacy - use venueBrandName
    venueBrandName: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    contactPhone: v.optional(v.string()),

    // Business type
    type: v.optional(v.union(
      v.literal("gaming"),
      v.literal("sports"),
      v.literal("hybrid")
    )),

    status: v.union(
      v.literal("pending-review"),
      v.literal("approved_pending_migration"),
      v.literal("active"),
      v.literal("rejected"),
      v.literal("suspended")
    ),
    onboardingStep: v.optional(v.number()),

    // Details
    description: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    phone: v.optional(v.string()),
    notes: v.optional(v.string()),

    // Demo markers
    isDemo: v.optional(v.boolean()),
    seedSource: v.optional(v.string()),

    // Primary Branch (for display)
    primaryBranch: v.optional(v.object({
      branchDisplayName: v.optional(v.string()),
      city: v.optional(v.string()),
      areaLabel: v.optional(v.string()),
      addressLine1: v.optional(v.string()),
      googleMapsUrl: v.optional(v.string()),
    })),

    // Games supported (object format for Firebase compat)
    games: v.union(
      v.array(v.string()),
      v.object({
        supportsCs2: v.optional(v.boolean()),
        supportsCs16: v.optional(v.boolean()),
        supportsValorant: v.optional(v.boolean()),
        supportsFc25: v.optional(v.boolean()),
        supportsFc26: v.optional(v.boolean()),
        supportsTekken8: v.optional(v.boolean()),
        supportsFutsal: v.optional(v.boolean()),
        supportsIndoorCricket: v.optional(v.boolean()),
        supportsPadel: v.optional(v.boolean()),
        supportsPickleball: v.optional(v.boolean()),
      })
    ),

    // Branches (detailed)
    branches: v.array(v.any()),

    // Capacity (aggregated)
    capacity: v.optional(v.object({
      pcSeats: v.optional(v.number()),
      consoleSeats: v.optional(v.number()),
      consolePlatform: v.optional(v.string()),
      futsalCourts: v.optional(v.number()),
      indoorCricketNets: v.optional(v.number()),
      padelCourts: v.optional(v.number()),
      pickleballCourts: v.optional(v.number()),
    })),

    // Pricing (complex nested - use v.any() for flexibility)
    pricing: v.optional(v.any()),

    // Pricing defaults (legacy)
    defaultPricing: v.optional(
      v.object({
        hourlyRate: v.number(),
        currency: v.string(),
      })
    ),

    // Legacy fields
    hourlyRate: v.optional(v.number()),
    ps5HourlyRate: v.optional(v.number()),

    // Approval tracking
    approvedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    pilotStatus: v.optional(v.union(
      v.literal("none"),
      v.literal("active"),
      v.literal("ended")
    )),
    pilotStartedAt: v.optional(v.number()),
    pilotEndsAt: v.optional(v.number()),
    pilotEndedAt: v.optional(v.number()),
    // Idempotency marker for the one-shot pilot expiry job. Keeping the
    // deadline and scheduler id on the zone prevents recovery/backfill runs
    // from enqueueing duplicate jobs for the same pilot.
    pilotExpiryScheduledAt: v.optional(v.number()),
    pilotExpiryScheduledFnId: v.optional(v.string()),
    pilotPayoutRate: v.optional(v.number()),
    normalPayoutRate: v.optional(v.number()),
    migration: v.optional(v.object({
      perBranchSeatModel: v.optional(v.boolean()),
      status: v.optional(v.union(
        v.literal("not_started"),
        v.literal("pending"),
        v.literal("succeeded"),
        v.literal("failed")
      )),
      resourceModelVersion: v.optional(v.number()),
      migratedAt: v.optional(v.number()),
      lastAttemptAt: v.optional(v.number()),
      lastError: v.optional(v.string()),
      retryCount: v.optional(v.number()),
      branchCount: v.optional(v.number()),
      resourceCount: v.optional(v.number()),
    })),
    scheduleIndexVersion: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_ownerUid", ["ownerUid"])
    .index("by_seedSource", ["seedSource"])
    .index("by_status", ["status"])
    .index("by_updatedAt", ["updatedAt"])
    .index("by_status_updatedAt", ["status", "updatedAt"])
    .index("by_pilotStatus_and_pilotEndsAt", ["pilotStatus", "pilotEndsAt"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["status"],
    })
    .searchIndex("search_venueBrandName", {
      searchField: "venueBrandName",
      filterFields: ["status"],
    })
    .searchIndex("search_city", {
      searchField: "city",
      filterFields: ["status"],
    })
    .searchIndex("search_address", {
      searchField: "address",
      filterFields: ["status"],
    })
    .searchIndex("search_primaryBranch_areaLabel", {
      searchField: "primaryBranch.areaLabel",
      filterFields: ["status"],
    })
    .searchIndex("search_primaryBranch_addressLine1", {
      searchField: "primaryBranch.addressLine1",
      filterFields: ["status"],
    }),

  // ============================================
  // ZONE PRICING RULES
  // ============================================
  pricingRules: defineTable({
    zoneId: v.id("zones"),
    branchId: v.optional(v.string()),
    assetType: v.string(),
    isEnabled: v.boolean(),
    priority: v.number(),
    tier: v.optional(v.string()),
    surface: v.optional(v.string()),
    ruleType: v.optional(v.union(v.literal("percentage_discount"), v.literal("fixed_override"))),
    value: v.optional(v.number()),

    // Time-based rules
    timeStart: v.optional(v.string()),
    timeEnd: v.optional(v.string()),
    daysOfWeek: v.optional(v.array(v.number())),
    validFrom: v.optional(v.string()),
    validTo: v.optional(v.string()),

    // Price modifications
    priceMultiplier: v.optional(v.number()),
    flatRate: v.optional(v.number()),

    name: v.optional(v.string()),
    description: v.optional(v.string()),
    createdByUid: v.optional(v.string()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_zoneId", ["zoneId"])
    .index("by_zoneId_and_isEnabled", ["zoneId", "isEnabled"])
    .index("by_zoneId_and_assetType", ["zoneId", "assetType"]),

  // ============================================
  // ZONE AUDIT EVENTS
  // ============================================
  zoneAuditEvents: defineTable({
    zoneId: v.string(),
    module: v.string(),
    action: v.string(),
    actorUid: v.optional(v.string()),
    actorLabel: v.optional(v.string()),
    targetType: v.string(),
    targetId: v.optional(v.string()),
    summary: v.string(),
    details: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_zoneId_createdAt", ["zoneId", "createdAt"])
    .index("by_zoneId_module_createdAt", ["zoneId", "module", "createdAt"])
    .index("by_zoneId_action_createdAt", ["zoneId", "action", "createdAt"]),

  // ============================================
  // ZONE RESOURCES
  // ============================================
  zoneResources: defineTable({
    zoneId: v.id("zones"),
    branchId: v.string(),
    kind: v.string(),
    name: v.string(),
    assetType: v.string(),
    tier: v.optional(v.string()),
    surface: v.optional(v.string()),
    roomLabel: v.optional(v.string()),
    lifecycleStatus: v.union(
      v.literal("available"),
      v.literal("held"),
      v.literal("booked"),
      v.literal("maintenance")
    ),
    bookingRequestId: v.optional(v.id("bookingRequests")),
    matchroomId: v.optional(v.id("matchrooms")),
    bookedAt: v.optional(v.number()),
    bookedByUid: v.optional(v.string()),
    isActive: v.optional(v.boolean()),

    // Demo markers
    isDemo: v.optional(v.boolean()),
    seedSource: v.optional(v.string()),

    // Capacity
    capacity: v.optional(v.number()),

    // Pricing override
    hourlyRate: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_zoneId", ["zoneId"])
    .index("by_zoneId_and_branchId", ["zoneId", "branchId"])
    .index("by_seedSource", ["seedSource"])
    .index("by_lifecycleStatus", ["lifecycleStatus"])
    .index("by_bookingRequestId", ["bookingRequestId"]),

  // Low-churn public inventory projection. Player clients subscribe to this
  // aggregate instead of every resource row, so booking/status events do not
  // repeatedly charge hundreds of Database I/O reads.
  zoneResourceCapacitySnapshots: defineTable({
    zoneId: v.id("zones"),
    branchId: v.string(),
    capacityByKey: v.record(v.string(), v.number()),
    complete: v.boolean(),
    updatedAt: v.number(),
  })
    .index("by_zoneId", ["zoneId"])
    .index("by_zoneId_and_branchId", ["zoneId", "branchId"]),

  // ============================================
  // NOTIFICATIONS
  // ============================================
  notifications: defineTable({
    toUid: v.id("users"),
    fromUid: v.optional(v.id("users")),
    fromUsername: v.optional(v.string()),

    type: v.string(),

    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("rejected"),
      v.literal("declined"),
      v.literal("read"),
      v.literal("expired")
    ),
    isRead: v.optional(v.boolean()),
    isArchived: v.optional(v.boolean()),
    archivedAt: v.optional(v.number()),
    readAt: v.optional(v.number()),
    recipientRole: v.optional(
      v.union(
        v.literal("player"),
        v.literal("zone_admin"),
        v.literal("super_admin")
      )
    ),
    route: v.optional(v.string()),
    dedupeKey: v.optional(v.string()),
    pushPolicy: v.optional(
      v.union(v.literal("none"), v.literal("eligible"), v.literal("force"))
    ),
    pushState: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("sending"),
        v.literal("pending"),
        v.literal("sent"),
        v.literal("receipt_ok"),
        v.literal("failed"),
        v.literal("no_device"),
        v.literal("skipped")
      )
    ),
    pushAttemptedAt: v.optional(v.number()),
    pushDeliveredAt: v.optional(v.number()),
    pushError: v.optional(v.string()),

    // Entity references
    entityKey: v.optional(v.string()),
    entityId: v.optional(v.string()),

    // For team-related notifications
    teamId: v.optional(v.id("teams")),
    teamName: v.optional(v.string()),

    // For matchroom invites
    matchroomId: v.optional(v.id("matchrooms")),

    // Content
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    data: v.optional(v.any()),

    // Expiry
    expiresAt: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_toUid", ["toUid"])
    .index("by_status", ["status"])
    .index("by_status_and_expiresAt", ["status", "expiresAt"])
    .index("by_toUid_and_status", ["toUid", "status"])
    .index("by_toUid_and_type", ["toUid", "type"])
    .index("by_toUid_and_data_intentId_and_type_and_status", ["toUid", "data.intentId", "type", "status"])
    .index("by_toUid_isRead_createdAt", ["toUid", "isRead", "createdAt"])
    .index("by_toUid_status_createdAt", ["toUid", "status", "createdAt"])
    .index("by_fromUid", ["fromUid"])
    .index("by_fromUid_type_status", ["fromUid", "type", "status"])
    .index("by_teamId_type_status", ["teamId", "type", "status"])
    .index("by_matchroomId", ["matchroomId"])
    .index("by_matchroomId_type_status", ["matchroomId", "type", "status"])
    .index("by_matchroomId_type_fromUid_status", ["matchroomId", "type", "fromUid", "status"])
    .index("by_matchroomId_type_fromUid_requesterUid_status", ["matchroomId", "type", "fromUid", "data.requesterUid", "status"])
    .index("by_entityKey", ["entityKey"])
    .index("by_dedupeKey", ["dedupeKey"])
    // Dedupe lookups inspect the newest records first. Keeping creation time
    // in the index lets those lookups stay bounded even after old versions
    // have accumulated under one logical key.
    .index("by_dedupeKey_and_createdAt", ["dedupeKey", "createdAt"]),

  pushDevices: defineTable({
    userId: v.id("users"),
    installationId: v.string(),
    provider: v.union(v.literal("expo"), v.literal("fcm")),
    pushToken: v.optional(v.string()),
    platform: v.union(
      v.literal("ios"),
      v.literal("android"),
      v.literal("web"),
      v.literal("unknown")
    ),
    expoPushToken: v.optional(v.string()),
    projectId: v.optional(v.string()),
    deviceName: v.optional(v.string()),
    appVersion: v.optional(v.string()),
    permissionStatus: v.union(
      v.literal("granted"),
      v.literal("denied"),
      v.literal("undetermined")
    ),
    isActive: v.boolean(),
    lastRegisteredAt: v.number(),
    lastDeliveredAt: v.optional(v.number()),
    lastTicketId: v.optional(v.string()),
    lastReceiptCheckedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_installationId", ["installationId"])
    .index("by_pushToken", ["pushToken"])
    .index("by_expoPushToken", ["expoPushToken"]),

  pushTickets: defineTable({
    notificationId: v.optional(v.id("notifications")),
    deviceId: v.id("pushDevices"),
    pushKind: v.union(v.literal("notification"), v.literal("chat")),
    receiptId: v.string(),
    ticketStatus: v.union(v.literal("ok"), v.literal("error")),
    receiptStatus: v.optional(v.union(v.literal("ok"), v.literal("error"))),
    receiptCheckedAt: v.optional(v.number()),
    errorCode: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_deviceId", ["deviceId"])
    .index("by_receiptId", ["receiptId"])
    .index("by_notificationId", ["notificationId"])
    .index("by_pushKind_and_createdAt", ["pushKind", "createdAt"])
    .index("by_ticketStatus_and_receiptCheckedAt", ["ticketStatus", "receiptCheckedAt"]),

  // ============================================
  // CHATROOMS (for matchrooms + friend DMs)
  // ============================================
  chatrooms: defineTable({
    // "matchroom" (default/legacy), "dm" for friend direct messages, or "team"
    // for the private team member-only chatroom.
    type: v.optional(v.union(v.literal("matchroom"), v.literal("dm"), v.literal("team"))),
    // Matchroom-specific (optional for DMs)
    matchroomId: v.optional(v.id("matchrooms")),
    // Team-specific: the owning team for a private team chat (type === "team").
    teamId: v.optional(v.id("teams")),
    // DM-specific: sorted pair of user IDs for dedup lookup (e.g. "id1_id2")
    dmPairKey: v.optional(v.string()),
    // Stored as strings for compatibility with existing matchroom/chatroom records.
    // Target shape: v.array(v.id("users")) after a dedicated migration.
    participantUids: v.array(v.string()),
    lastMessage: v.optional(v.object({
      text: v.string(),
      senderUid: v.string(),
      senderName: v.string(),
      type: v.optional(chatMessageTypeValidator),
      audioDurationMs: v.optional(v.number()),
      createdAt: v.number(),
    })),
    lastReadBy: v.optional(v.any()), // Record<userId, timestamp>
    pinnedMessageIds: v.optional(v.array(v.string())),
    zoneId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_matchroomId", ["matchroomId"])
    .index("by_dmPairKey", ["dmPairKey"])
    .index("by_teamId", ["teamId"]),

  chatroomMembers: defineTable({
    chatroomId: v.id("chatrooms"),
    // Stored as strings to stay aligned with chatrooms.participantUids until a full migration is planned.
    // Target shape: v.id("users") after chatrooms.participantUids migrates.
    userId: v.string(),
    joinedAt: v.number(),
    lastReadAt: v.optional(v.number()),
    unreadCount: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_chatroomId", ["chatroomId"])
    .index("by_userId", ["userId"])
    .index("by_userId_and_updatedAt", ["userId", "updatedAt"])
    .index("by_chatroomId_and_userId", ["chatroomId", "userId"]),

  // ============================================
  // CHAT MESSAGES
  // ============================================
  chatMessages: defineTable({
    chatroomId: v.id("chatrooms"),
    senderUid: v.id("users"),
    senderUsername: v.string(),
    content: v.string(),
    type: v.optional(chatMessageTypeValidator),
    audioStorageId: v.optional(v.id("_storage")),
    audioDurationMs: v.optional(v.number()),
    attachment: v.optional(chatAttachmentValidator),
    reactions: v.optional(v.array(chatReactionValidator)),
    editedAt: v.optional(v.number()),
    clientMessageId: v.optional(v.string()),
    replyTo: v.optional(v.object({
      messageId: v.string(),
      senderName: v.string(),
      text: v.string(),
    })),
    deletedFor: v.optional(v.array(v.string())),
    createdAt: v.number(),
  })
    .index("by_senderUid", ["senderUid"])
    .index("by_chatroomId", ["chatroomId"])
    .index("by_chatroomId_and_createdAt", ["chatroomId", "createdAt"]),

  // ============================================
  // CHAT TYPING STATUS
  // ============================================
  chatTypingStatus: defineTable({
    chatKey: v.string(), // chatroomId (matchroom chat) or teamChallengeChat chatId
    userId: v.id("users"),
    userName: v.string(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_chatKey", ["chatKey"])
    .index("by_chatKey_and_userId", ["chatKey", "userId"]),

  // ============================================
  // REPORTS
  // ============================================
  reports: defineTable({
    reporterUid: v.id("users"),
    type: v.union(
      v.literal("matchroom_complaint"),
      v.literal("user_report"),
      v.literal("zone_complaint"),
      v.literal("friend_chat_message_report"),
      v.literal("matchroom_chat_message_report"),
      v.literal("team_challenge_chat_message_report"),
      v.literal("team_report")
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("reviewed"),
      v.literal("resolved")
    ),

    // References
    matchroomId: v.optional(v.id("matchrooms")),
    reportedUserId: v.optional(v.id("users")),
    zoneId: v.optional(v.id("zones")),
    branchId: v.optional(v.string()),
    branchLabel: v.optional(v.string()),
    chatroomId: v.optional(v.id("chatrooms")),
    chatMessageId: v.optional(v.id("chatMessages")),
    teamChallengeChatId: v.optional(v.string()),
    teamChallengeChatMessageId: v.optional(v.id("teamChallengeChatMessages")),
    supportConversationId: v.optional(v.id("supportConversations")),
    supportTicketId: v.optional(v.id("supportTickets")),
    source: v.optional(v.string()),
    targetType: v.optional(v.string()),
    targetReference: v.optional(v.string()),
    messagePreview: v.optional(v.string()),

    // Details
    game: v.optional(v.string()),
    reason: v.string(),
    dedupeKey: v.optional(v.string()),
    description: v.optional(v.string()),
    reviewedByUid: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    reviewerNote: v.optional(v.string()),
    resolvedByUid: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    resolutionSummary: v.optional(v.string()),

    // Append-only internal moderation trail (super-admin only). Each entry records
    // a free-text note and, when relevant, the moderation action it accompanied.
    moderationNotes: v.optional(
      v.array(
        v.object({
          id: v.string(),
          note: v.string(),
          action: v.optional(v.string()),
          authorUid: v.optional(v.id("users")),
          authorName: v.optional(v.string()),
          createdAt: v.number(),
        })
      )
    ),
    // Set when an admin flags the linked venue/matchroom for follow-up review.
    flaggedForReview: v.optional(v.boolean()),
    flaggedAt: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_reporterUid", ["reporterUid"])
    .index("by_reporterUid_and_updatedAt", ["reporterUid", "updatedAt"])
    .index("by_reporterUid_and_status_and_updatedAt", ["reporterUid", "status", "updatedAt"])
    .index("by_status", ["status"])
    .index("by_type", ["type"])
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_matchroomId", ["matchroomId"])
    .index("by_matchroomId_and_updatedAt", ["matchroomId", "updatedAt"])
    .index("by_zoneId", ["zoneId"])
    .index("by_zoneId_and_status_and_updatedAt", ["zoneId", "status", "updatedAt"])
    .index("by_zoneId_branchId", ["zoneId", "branchId"])
    .index("by_reportedUserId", ["reportedUserId"])
    .index("by_updatedAt", ["updatedAt"])
    .index("by_status_updatedAt", ["status", "updatedAt"]),

  // ============================================
  // SUPPORT TICKETS
  // ============================================
  supportTickets: defineTable({
    caseType: v.optional(v.literal("booking_support")),
    bookingCaseStatus: v.optional(v.union(
      v.literal("submitted"), v.literal("under_review"), v.literal("awaiting_info"),
      v.literal("resolved_no_refund"), v.literal("refund_approved"),
      v.literal("refund_pending"), v.literal("refund_complete"), v.literal("rejected"),
      v.literal("financial_review")
    )),
    bookingCaseCategory: v.optional(v.union(
      v.literal("resource_unavailable"), v.literal("equipment_failure"),
      v.literal("venue_closed_or_refused"), v.literal("payment_or_additional_charge"),
      v.literal("attendance_disagreement"), v.literal("other")
    )),
    bookingCaseContribution: v.optional(v.object({
      intentId: v.optional(v.id("bookingIntents")),
      amount: v.number(),
      currency: v.string(),
      heldStatus: v.string(),
      heldReference: v.optional(v.string()),
    })),
    bookingCaseWindowEndsAt: v.optional(v.number()),
    bookingCaseResolvedAt: v.optional(v.number()),
    bookingCasePreservationHold: v.optional(v.object({
      active: v.boolean(),
      placedBy: v.id("users"),
      placedAt: v.number(),
      reason: v.string(),
      releasedBy: v.optional(v.id("users")),
      releasedAt: v.optional(v.number()),
      releaseReason: v.optional(v.string()),
    })),
    bookingCaseDecisionBy: v.optional(v.id("users")),
    bookingCaseDecisionAt: v.optional(v.number()),
    bookingCaseDecisionReason: v.optional(v.string()),
    bookingCaseRefundAmount: v.optional(v.number()),
    bookingCaseRefundStatus: v.optional(v.union(v.literal("none"), v.literal("pending"), v.literal("complete"), v.literal("financial_review"))),
    reference: v.string(),
    userId: v.id("users"),
    userRole: v.optional(v.string()),
    category: v.optional(v.string()),
    subcategory: v.optional(v.string()),
    intent: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("low"),
        v.literal("medium"),
        v.literal("high"),
        v.literal("urgent")
      )
    ),
    issueSummary: v.string(),
    conversationExcerpt: v.array(
      v.object({
        role: v.union(v.literal("user"), v.literal("assistant")),
        text: v.string(),
      })
    ),
    suggestedAdminAction: v.optional(v.string()),
    relatedMatchroomId: v.optional(v.id("matchrooms")),
    relatedPaymentId: v.optional(v.id("paymentTransactions")),
    relatedBookingId: v.optional(v.id("bookingIntents")),
    relatedTeamId: v.optional(v.id("teams")),
    relatedZoneId: v.optional(v.id("zones")),
    conversationId: v.optional(v.id("supportConversations")),
    assignedAdminId: v.optional(v.id("users")),
    lastAdminResponseAt: v.optional(v.number()),
    lastUserResponseAt: v.optional(v.number()),
    resolutionSummary: v.optional(v.string()),
    internalTags: v.optional(v.array(v.string())),
    metadata: v.optional(v.any()),
    status: v.union(
      v.literal("open"),
      v.literal("in_review"),
      v.literal("resolved"),
      v.literal("closed")
    ),
    source: v.union(v.literal("help_support_chat"), v.literal("help_support_ai_agent")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_reference", ["reference"])
    .index("by_userId", ["userId"])
    .index("by_caseType_and_userId_createdAt", ["caseType", "userId", "createdAt"])
    // Keep the published index for existing clients during the transition.
    .index("by_caseType_userId_relatedMatchroomId_bookingCaseStatus", ["caseType", "userId", "relatedMatchroomId", "bookingCaseStatus"])
    .index("by_conversationId", ["conversationId"])
    .index("by_conversationId_createdAt", ["conversationId", "createdAt"])
    .index("by_assignedAdminId", ["assignedAdminId"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_caseType_and_status_createdAt", ["caseType", "status", "createdAt"])
    .index("by_caseType_and_bookingCaseStatus_createdAt", ["caseType", "bookingCaseStatus", "createdAt"])
    .index("by_caseType_and_bookingCaseStatus_and_status_createdAt", ["caseType", "bookingCaseStatus", "status", "createdAt"])
    .index("by_priority_createdAt", ["priority", "createdAt"])
    .index("by_assignedAdminId_createdAt", ["assignedAdminId", "createdAt"]),

  bookingSupportEvents: defineTable({
    ticketId: v.id("supportTickets"),
    actorId: v.optional(v.id("users")),
    visibility: v.union(v.literal("public"), v.literal("internal")),
    eventType: v.string(),
    message: v.string(),
    createdAt: v.number(),
  }).index("by_ticketId_createdAt", ["ticketId", "createdAt"]),

  bookingSupportEvidence: defineTable({
    ticketId: v.id("supportTickets"),
    storageId: v.optional(v.id("_storage")),
    uploaderId: v.id("users"),
    mimeType: v.union(v.literal("image/jpeg"), v.literal("image/png"), v.literal("image/webp")),
    size: v.number(),
    width: v.number(),
    height: v.number(),
    createdAt: v.number(),
    retainUntil: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
  })
    .index("by_ticketId_createdAt", ["ticketId", "createdAt"])
    .index("by_uploaderId_createdAt", ["uploaderId", "createdAt"])
    .index("by_storageId", ["storageId"])
    .index("by_retainUntil", ["retainUntil"]),

  // Each case is limited to six upload reservations over its lifetime (three
  // attachments plus bounded retry/orphan headroom). This keeps abandoned
  // storage uploads bounded even if a client exits before linking a file.
  bookingSupportEvidenceUploads: defineTable({
    ticketId: v.id("supportTickets"),
    uploaderId: v.id("users"),
    expectedMimeType: v.union(v.literal("image/jpeg"), v.literal("image/png"), v.literal("image/webp")),
    expectedSize: v.number(),
    createdAt: v.number(),
    expiresAt: v.number(),
    orphanAfter: v.optional(v.number()),
    orphanCleanedAt: v.optional(v.number()),
    status: v.union(v.literal("pending"), v.literal("attached"), v.literal("rejected"), v.literal("unresolved")),
    storageId: v.optional(v.id("_storage")),
    failureCode: v.optional(v.string()),
  })
    .index("by_ticketId_createdAt", ["ticketId", "createdAt"])
    .index("by_uploaderId_createdAt", ["uploaderId", "createdAt"])
    .index("by_storageId", ["storageId"])
    .index("by_expiresAt", ["expiresAt"])
    .index("by_orphanAfter", ["orphanAfter"]),

  supportConversations: defineTable({
    userId: v.id("users"),
    module: v.union(
      v.literal("player"),
      v.literal("zone_admin"),
      v.literal("super_admin")
    ),
    status: v.union(v.literal("open"), v.literal("closed")),
    activeTicketId: v.optional(v.id("supportTickets")),
    summary: v.optional(v.string()),
    priority: v.optional(
      v.union(
        v.literal("low"),
        v.literal("medium"),
        v.literal("high"),
        v.literal("urgent")
      )
    ),
    lastIntent: v.optional(v.string()),
    lastMessageAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId_updatedAt", ["userId", "updatedAt"])
    .index("by_userId_status_updatedAt", ["userId", "status", "updatedAt"])
    .index("by_status_updatedAt", ["status", "updatedAt"]),

  supportMessages: defineTable({
    conversationId: v.id("supportConversations"),
    role: v.union(v.literal("user"), v.literal("assistant"), v.literal("system"), v.literal("admin")),
    textRedacted: v.string(),
    metadata: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_conversationId_createdAt", ["conversationId", "createdAt"]),

  supportTicketNotes: defineTable({
    ticketId: v.id("supportTickets"),
    adminId: v.optional(v.id("users")),
    author: v.union(v.literal("agent"), v.literal("admin"), v.literal("system")),
    textRedacted: v.string(),
    createdAt: v.number(),
  })
    .index("by_ticketId_createdAt", ["ticketId", "createdAt"]),

  supportAgentAuditLogs: defineTable({
    requestId: v.string(),
    userId: v.optional(v.id("users")),
    conversationId: v.optional(v.id("supportConversations")),
    actionType: v.string(),
    actionStatus: v.union(
      v.literal("executed"),
      v.literal("denied"),
      v.literal("failed"),
      v.literal("rate_limited")
    ),
    reasonCategory: v.optional(v.string()),
    ticketId: v.optional(v.id("supportTickets")),
    ticketReference: v.optional(v.string()),
    timestamp: v.number(),
  })
    .index("by_userId_timestamp", ["userId", "timestamp"])
    .index("by_conversationId_timestamp", ["conversationId", "timestamp"])
    .index("by_actionType_timestamp", ["actionType", "timestamp"]),

  supportAgentRateLimits: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"]),

  supportKnowledgeDocuments: defineTable({
    title: v.string(),
    slug: v.string(),
    category: v.string(),
    roleScope: v.union(
      v.literal("player"),
      v.literal("zone_admin"),
      v.literal("super_admin"),
      v.literal("all")
    ),
    locale: v.union(v.literal("en"), v.literal("ur"), v.literal("mixed")),
    sourceType: v.union(
      v.literal("markdown"),
      v.literal("manual"),
      v.literal("policy"),
      v.literal("faq"),
      v.literal("internal")
    ),
    contentHash: v.string(),
    sourceLabel: v.optional(v.string()),
    isActive: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_isActive", ["isActive"])
    .index("by_roleScope_and_isActive", ["roleScope", "isActive"])
    .index("by_category_and_isActive", ["category", "isActive"]),

  supportKnowledgeChunks: defineTable({
    documentId: v.id("supportKnowledgeDocuments"),
    chunkIndex: v.number(),
    title: v.string(),
    category: v.string(),
    roleScope: v.union(
      v.literal("player"),
      v.literal("zone_admin"),
      v.literal("super_admin"),
      v.literal("all")
    ),
    locale: v.union(v.literal("en"), v.literal("ur"), v.literal("mixed")),
    sourceType: v.union(
      v.literal("markdown"),
      v.literal("manual"),
      v.literal("policy"),
      v.literal("faq"),
      v.literal("internal")
    ),
    chunkText: v.string(),
    embedding: v.array(v.float64()),
    sourceLabel: v.string(),
    isActive: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_documentId", ["documentId"])
    .index("by_documentId_and_chunkIndex", ["documentId", "chunkIndex"])
    .index("by_roleScope_and_isActive", ["roleScope", "isActive"])
    .index("by_category_and_isActive", ["category", "isActive"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 384,
      filterFields: ["isActive", "roleScope", "locale", "category"],
    }),

  superAdminAuditLogs: defineTable({
    superAdminUserId: v.optional(v.id("users")),
    superAdminAuthId: v.optional(v.string()),
    superAdminName: v.string(),
    superAdminEmail: v.string(),
    action: v.string(),
    module: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    status: v.union(v.literal("success"), v.literal("failed"), v.literal("denied")),
    reason: v.optional(v.string()),
    metadataSafe: v.optional(v.any()),
    ipHash: v.optional(v.string()),
    userAgentSafe: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_superAdminUserId_createdAt", ["superAdminUserId", "createdAt"])
    .index("by_action_createdAt", ["action", "createdAt"])
    .index("by_module_createdAt", ["module", "createdAt"])
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_targetType_targetId", ["targetType", "targetId"]),

  // A committed claim makes the primary staging Super Admin bootstrap
  // single-use. This table contains no password, authorization token, or hash.
  superAdminBootstrapClaims: defineTable({
    bootstrapId: v.union(
      v.literal("primary_staging_super_admin"),
      v.literal("task09_qa_super_admin"),
      v.literal("task09_qa_super_admin_02"),
    ),
    deploymentId: v.literal("dev:hip-newt-300"),
    claimedAt: v.number(),
  }).index("by_bootstrapId", ["bootstrapId"]),

  // ============================================
  // PSN TOKEN CACHE (for PSN API authentication)
  // ============================================
  psnTokenCache: defineTable({
    accessToken: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
    updatedAt: v.number(),
  }),

  qaStatefulFixtureManifests: defineTable({
    deploymentId: v.literal("matchhai-stateful-e2e-2026-12-02"),
    fixtureVersion: v.literal(1),
    createdAt: v.number(),
    accountIds: v.array(v.string()),
    zoneIds: v.array(v.string()),
    branchIds: v.array(v.string()),
    resourceIds: v.array(v.string()),
    teamIds: v.array(v.string()),
    walletCreditTotal: v.number(),
  }).index("by_deploymentId", ["deploymentId"]),
});
