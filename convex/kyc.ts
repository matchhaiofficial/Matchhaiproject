import { v } from "convex/values";
import {
  httpAction,
  action,
  internalMutation,
  internalQuery,
  internalAction,
  mutation,
  query,
  type ActionCtx,
} from "./_generated/server";
import { api, components, internal } from "./_generated/api";
import { authComponent } from "./auth";
import { Id } from "./_generated/dataModel";
import { resolveDiditCallbackUrl } from "./diditCallback";
import { notifyKycStatusUpdated, notifySuperAdminsKycReviewNeeded } from "./kycNotifications";
import { captureServerAnalytics } from "./posthog";

const DEFAULT_DIDIT_BASE_URL = "https://verification.didit.me";

const kycStatusValidator = v.union(
  v.literal("not_started"),
  v.literal("pending"),
  v.literal("in_progress"),
  v.literal("in_review"),
  v.literal("verified"),
  v.literal("rejected"),
  v.literal("expired"),
);

const kycRoleValidator = v.union(
  v.literal("player"),
  v.literal("zone_owner"),
  v.literal("venue_admin"),
  v.literal("high_risk_dispute"),
  v.literal("tournament_organizer"),
);

type KycStatus = "not_started" | "pending" | "in_progress" | "in_review" | "verified" | "rejected" | "expired";
type KycRole = "player" | "zone_owner" | "venue_admin" | "high_risk_dispute" | "tournament_organizer";
type DiditSessionStartClaim =
  | { state: "claimed" }
  | { state: "busy" }
  | { state: "already_started" }
  | { state: "reuse"; verificationUrl: string; status: KycStatus };

const DIDIT_SESSION_START_LEASE_MS = 2 * 60 * 1000;
const DIDIT_SESSION_START_WAIT_ATTEMPTS = 30;
const DIDIT_SESSION_START_WAIT_MS = 300;

const ACCOUNT_EMAIL_REQUIRED_MESSAGE =
  "Your account email is missing or invalid. Please update your account email before starting verification.";

async function getAuthIdFromContextOrSessionToken(ctx: any, sessionToken?: string | null) {
  try {
    const authUser = await authComponent.getAuthUser(ctx);
    if (authUser?.userId) return authUser.userId;
  } catch {
    // Fall back to Better Auth session token below.
  }

  const token = String(sessionToken || "").trim();
  if (!token) return null;

  const session = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: "session",
    where: [{ field: "token", operator: "eq", value: token }],
  });

  if (!session?.userId || session.expiresAt <= Date.now()) {
    return null;
  }

  return String(session.userId);
}

function normalizeAccountEmail(value?: string | null) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function isValidAccountEmail(value?: string | null) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeAccountEmail(value));
}

function requireAccountEmail(profile?: any) {
  const email = normalizeAccountEmail(profile?.email);
  if (!isValidAccountEmail(email)) {
    throw new Error(ACCOUNT_EMAIL_REQUIRED_MESSAGE);
  }
  return email;
}

async function getBetterAuthEmail(ctx: any, authId?: string | null, fallbackEmail?: string | null) {
  const fallback = normalizeAccountEmail(fallbackEmail);
  if (fallback) return fallback;
  const id = String(authId || "").trim();
  if (!id) return "";
  const authUser = await ctx.runQuery(components.betterAuth.adapter.findOne, {
    model: "user",
    where: [{ field: "_id", operator: "eq", value: id }],
  });
  return normalizeAccountEmail(authUser?.email);
}

async function logAuthEmailMismatch(
  ctx: any,
  input: {
    userId: Id<"users">;
    verificationId?: Id<"identityVerifications">;
    role: KycRole;
    authEmail?: string | null;
    accountEmail: string;
    timestamp: number;
  },
) {
  const authEmail = normalizeAccountEmail(input.authEmail);
  const accountEmail = normalizeAccountEmail(input.accountEmail);
  if (!authEmail || authEmail === accountEmail) return;
  const [authEmailHash, accountEmailHash] = await Promise.all([sha256Hex(authEmail), sha256Hex(accountEmail)]);

  await ctx.runMutation(internal.kyc.recordKycAuditEvent, {
    userId: input.userId,
    verificationId: input.verificationId,
    provider: "didit",
    role: input.role,
    action: "auth_email_mismatch",
    timestamp: input.timestamp,
    details: {
      authEmailHash,
      accountEmailHash,
      emailUsedForKycHash: accountEmailHash,
      emailsMatch: false,
      sourceOfTruth: "users.email",
    },
  });
}

function getDiditConfig(requestedCallbackScheme?: string) {
  const apiKey = String(process.env.DIDIT_API_KEY || "").trim();
  const workflowId = String(process.env.DIDIT_KYC_WORKFLOW_ID || process.env.DIDIT_WORKFLOW_ID || "").trim();
  const baseUrl = String(process.env.DIDIT_BASE_URL || DEFAULT_DIDIT_BASE_URL).replace(/\/+$/, "");
  const webhookUrl = String(process.env.DIDIT_WEBHOOK_URL || "").trim();
  const appScheme = String(process.env.EXPO_PUBLIC_APP_SCHEME || "matchhai").trim() || "matchhai";
  const configuredCallbackUrl = String(
    process.env.DIDIT_CALLBACK_URL || process.env.DIDIT_APP_CALLBACK_URL || `${appScheme}://`,
  ).trim();
  const callbackUrl = configuredCallbackUrl.includes("/auth/verification-required")
    ? `${appScheme}://`
    : configuredCallbackUrl;

  const resolvedCallbackUrl = requestedCallbackScheme
    ? resolveDiditCallbackUrl({
      configuredCallbackUrl,
      defaultAppScheme: appScheme,
      allowedCallbackSchemes: process.env.DIDIT_ALLOWED_CALLBACK_SCHEMES,
      requestedCallbackScheme,
    })
    : callbackUrl;

  if (!apiKey) throw new Error("Didit KYC is not configured.");
  if (!workflowId) throw new Error("Didit KYC workflow is not configured.");
  if (!webhookUrl) throw new Error("Didit webhook URL is not configured.");
  if (!callbackUrl) throw new Error("Didit callback URL is not configured.");

  return { apiKey, workflowId, baseUrl, webhookUrl, callbackUrl: resolvedCallbackUrl };
}

function splitFullName(value?: string | null) {
  const parts = String(value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return { firstName: undefined, lastName: undefined };
  if (parts.length === 1) return { firstName: parts[0], lastName: undefined };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function buildDiditSessionBody(
  config: ReturnType<typeof getDiditConfig>,
  verificationId: Id<"identityVerifications">,
  profile?: any,
) {
  const { firstName, lastName } = splitFullName(profile?.fullName || profile?.ownerFullName);
  const contactDetails: Record<string, string> = {};
  const expectedDetails: Record<string, string> = {};
  contactDetails.email = requireAccountEmail(profile);
  if (profile?.phone) contactDetails.phone_number = String(profile.phone).trim();
  if (firstName) expectedDetails.first_name = firstName;
  if (lastName) expectedDetails.last_name = lastName;

  return {
    workflow_id: config.workflowId,
    vendor_data: String(verificationId),
    callback: config.callbackUrl,
    ...(Object.keys(contactDetails).length > 0 ? { contact_details: contactDetails } : {}),
    ...(Object.keys(expectedDetails).length > 0 ? { expected_details: expectedDetails } : {}),
  };
}

function getWebhookSecrets() {
  return [process.env.DIDIT_WEBHOOK_SECRET, process.env.DIDIT_WEBHOOK_SECRET_GRACEFUL]
    .map((value) => String(value || "").trim())
    .filter((value, index, values) => Boolean(value) && values.indexOf(value) === index);
}

function normalizeDiditStatus(value: unknown): KycStatus {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
  if (key === "approved" || key === "verified") return "verified";
  if (key === "declined" || key === "rejected") return "rejected";
  if (key === "in review") return "in_review";
  if (key === "not started") return "not_started";
  if (key === "expired" || key === "abandoned" || key === "kyc expired") return "expired";
  if (key === "pending") return "pending";
  return "in_progress";
}

function toSessionCreatedStatus(_status: KycStatus): "in_progress" {
  return "in_progress";
}

function extractString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function extractSessionId(payload: any) {
  return extractString(
    payload?.session_id,
    payload?.sessionId,
    payload?.session?.id,
    payload?.session?.session_id,
    payload?.id,
  );
}

function extractVendorData(payload: any) {
  return extractString(
    payload?.vendor_data,
    payload?.vendorData,
    payload?.session?.vendor_data,
    payload?.session?.vendorData,
  );
}

function extractStatus(payload: any) {
  return extractString(payload?.status, payload?.session?.status, payload?.verification?.status);
}

function extractWorkflowId(payload: any) {
  return extractString(
    payload?.workflow_id,
    payload?.workflowId,
    payload?.session?.workflow_id,
    payload?.session?.workflowId,
  );
}

function extractVerificationUrl(payload: any) {
  return extractString(
    payload?.url,
    payload?.verification_url,
    payload?.verificationUrl,
    payload?.session_url,
    payload?.sessionUrl,
    payload?.session?.url,
    payload?.session?.verification_url,
  );
}

function extractSafeReason(payload: any) {
  const decision = payload?.decision || payload?.session?.decision || {};
  const warningReason = extractFirstWarningReason(
    decision?.face_matches,
    decision?.faceMatches,
    decision?.id_verifications,
    decision?.idVerifications,
    decision?.liveness_checks,
    decision?.livenessChecks,
    decision?.aml_screenings,
    decision?.amlScreenings,
    decision?.ip_analyses,
    decision?.ipAnalyses,
    decision?.email_verifications,
    decision?.emailVerifications,
  );

  return extractString(
    payload?.rejection_reason,
    payload?.rejectionReason,
    payload?.decision?.reason,
    payload?.decision?.category,
    warningReason,
    payload?.session?.rejection_reason,
  )?.slice(0, 240);
}

function extractDecision(payload: any) {
  return extractString(
    payload?.result,
    payload?.decision?.status,
    payload?.session?.result,
    payload?.session?.decision?.status,
    payload?.status,
  )?.slice(0, 120);
}

function normalizeCheckStatus(value: unknown) {
  return extractString(value)?.slice(0, 80);
}

function firstArrayEntry(...values: unknown[]) {
  for (const value of values) {
    if (Array.isArray(value) && value.length > 0) return value[0] as any;
    if (value && typeof value === "object" && !Array.isArray(value)) return value as any;
  }
  return undefined;
}

function extractFirstWarningReason(...values: unknown[]) {
  for (const value of values) {
    const entry = firstArrayEntry(value);
    const warning = firstArrayEntry(entry?.warnings);
    const reason = extractString(warning?.risk, warning?.short_description, warning?.category, warning?.feature);
    if (reason) return reason;
  }
  return undefined;
}

function extractSafeCheckStatuses(payload: any) {
  const checks = payload?.checks || payload?.session?.checks || payload?.verification?.checks || {};
  const decision = payload?.decision || payload?.session?.decision || {};
  const email = checks?.email || checks?.email_verification || checks?.emailVerification || {};
  const id = checks?.id || checks?.id_verification || checks?.idVerification || {};
  const liveness = checks?.liveness || {};
  const face = checks?.face_match || checks?.faceMatch || {};
  const aml = checks?.aml || checks?.aml_screening || checks?.amlScreening || {};
  const ip = checks?.ip_analysis || checks?.ipAnalysis || {};
  const diditEmail = firstArrayEntry(decision?.email_verifications, decision?.emailVerifications);
  const diditId = firstArrayEntry(decision?.id_verifications, decision?.idVerifications);
  const diditLiveness = firstArrayEntry(decision?.liveness_checks, decision?.livenessChecks);
  const diditFace = firstArrayEntry(decision?.face_matches, decision?.faceMatches);
  const diditAml = firstArrayEntry(decision?.aml_screenings, decision?.amlScreenings);
  const diditIp = firstArrayEntry(decision?.ip_analyses, decision?.ipAnalyses);

  return {
    emailVerificationStatus: normalizeCheckStatus(
      email?.status || diditEmail?.status || payload?.email_verification_status,
    ),
    idVerificationStatus: normalizeCheckStatus(id?.status || diditId?.status || payload?.id_verification_status),
    livenessStatus: normalizeCheckStatus(liveness?.status || diditLiveness?.status || payload?.liveness_status),
    faceMatchStatus: normalizeCheckStatus(face?.status || diditFace?.status || payload?.face_match_status),
    amlStatus: normalizeCheckStatus(aml?.status || diditAml?.status || payload?.aml_status),
    ipAnalysisStatus: normalizeCheckStatus(ip?.status || diditIp?.status || payload?.ip_analysis_status),
  };
}

function isTerminal(status: KycStatus) {
  return status === "verified" || status === "rejected" || status === "expired";
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

function createStartToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hmacSha256Hex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return bytesToHex(new Uint8Array(signature));
}

function timingSafeEqualHex(left: string, right: string) {
  const a = String(left || "").toLowerCase();
  const b = String(right || "").toLowerCase();
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

function parseSignatureHeader(value: string | null) {
  const entries: Record<string, string> = {};
  const rawValue = String(value || "").trim();
  if (rawValue && /^[a-f0-9]{64}$/i.test(rawValue)) {
    entries.value = rawValue;
  }
  rawValue.split(",").forEach((part) => {
    const [key, ...rest] = part.trim().split("=");
    if (key && rest.length) entries[key] = rest.join("=");
  });
  return entries;
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = canonicalizeJson(record[key]);
        return acc;
      }, {});
  }
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)) {
    return Math.trunc(value);
  }
  return value;
}

async function verifyDiditSignature(request: Request, rawBody: string, payload: any) {
  const secrets = getWebhookSecrets();
  const timestampHeader = request.headers.get("x-timestamp");
  const timestampSeconds = Number(timestampHeader);
  if (
    secrets.length === 0 ||
    !timestampHeader ||
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > 300
  ) {
    return false;
  }

  let canonicalJson = rawBody;
  try {
    canonicalJson = JSON.stringify(canonicalizeJson(JSON.parse(rawBody)));
  } catch {
    canonicalJson = rawBody;
  }

  const signatures = [
    { header: "x-signature-v2", message: canonicalJson },
    { header: "x-signature-v2-previous", message: canonicalJson },
    { header: "x-signature", message: rawBody },
    { header: "x-signature-previous", message: rawBody },
  ];
  for (const { header, message } of signatures) {
    const signature = String(request.headers.get(header) || "").trim();
    if (!/^[a-f0-9]{64}$/i.test(signature)) continue;
    for (const secret of secrets) {
      const expected = await hmacSha256Hex(secret, message);
      if (timingSafeEqualHex(expected, signature)) return true;
    }
  }
  return false;
}

export const getCurrentUserKyc = query({
  args: {},
  handler: async (ctx) => {
    // Prefer Better Auth session; fall back to Convex JWT identity (mirrors wallet.ts pattern).
    const candidateAuthIds: string[] = [];

    try {
      const authUser = await authComponent.getAuthUser(ctx);
      if (authUser?.userId) candidateAuthIds.push(authUser.userId);
    } catch {}

    if (candidateAuthIds.length === 0) {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) return null;
      for (const raw of [identity.subject, identity.tokenIdentifier]) {
        if (!raw) continue;
        candidateAuthIds.push(raw);
        if (raw.includes("|")) {
          const suffix = raw.split("|").pop();
          if (suffix) candidateAuthIds.push(suffix);
        }
      }
    }

    if (candidateAuthIds.length === 0) return null;

    let profile: any = null;
    for (const authId of candidateAuthIds) {
      profile = await ctx.db
        .query("users")
        .withIndex("by_authId", (q) => q.eq("authId", authId))
        .unique();
      if (profile) break;
    }

    if (!profile?.identityVerificationId) return null;
    try {
      return await ctx.db.get(profile.identityVerificationId as Id<"identityVerifications">);
    } catch {
      return null;
    }
  },
});

async function createOrReuseDiditProviderSession(
  ctx: ActionCtx,
  verificationId: Id<"identityVerifications">,
  profile: any,
  requestedCallbackScheme?: string,
): Promise<{
  verificationUrl: string;
  verificationId: Id<"identityVerifications">;
  status: KycStatus;
}> {
  const leaseToken = createStartToken();
  let claimed = false;

  for (let attempt = 0; attempt < DIDIT_SESSION_START_WAIT_ATTEMPTS; attempt += 1) {
    const claim: DiditSessionStartClaim = await ctx.runMutation(internal.kyc.claimDiditSessionStart, {
      verificationId,
      leaseToken,
      now: Date.now(),
      leaseDurationMs: DIDIT_SESSION_START_LEASE_MS,
    });

    if (claim.state === "reuse") {
      return {
        verificationUrl: claim.verificationUrl,
        verificationId,
        status: claim.status,
      };
    }
    if (claim.state === "already_started") {
      throw new Error(
        "Identity verification is already in progress. Return to the existing Didit session or refresh its status.",
      );
    }
    if (claim.state === "claimed") {
      claimed = true;
      break;
    }

    await new Promise((resolve) => setTimeout(resolve, DIDIT_SESSION_START_WAIT_MS));
  }

  if (!claimed) {
    throw new Error("Identity verification is already opening. Please wait a moment and try again.");
  }

  try {
    const config = getDiditConfig(requestedCallbackScheme);
    const response = await fetch(`${config.baseUrl}/v3/session/`, {
      method: "POST",
      headers: {
        "x-api-key": config.apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(buildDiditSessionBody(config, verificationId, profile)),
    });

    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      throw new Error("Could not start identity verification. Please try again.");
    }

    const verificationUrl = extractVerificationUrl(payload);
    if (!verificationUrl) {
      throw new Error("Didit did not return a verification URL.");
    }

    const diditStatus = normalizeDiditStatus(extractStatus(payload) || "pending");
    const status = toSessionCreatedStatus(diditStatus);
    await ctx.runMutation(internal.kyc.markKycSessionCreated, {
      verificationId,
      providerSessionId: extractSessionId(payload),
      providerReference: extractString(payload?.reference, payload?.session?.reference),
      verificationUrl,
      leaseToken,
      status,
      now: Date.now(),
    });

    return { verificationUrl, verificationId, status };
  } catch (error) {
    await ctx.runMutation(internal.kyc.releaseDiditSessionStart, {
      verificationId,
      leaseToken,
    });
    throw error;
  }
}

export const startDiditKycSession = action({
  args: { role: kycRoleValidator, callbackScheme: v.optional(v.string()) },
  handler: async (
    ctx,
    args,
  ): Promise<{
    verificationUrl: string;
    verificationId: Id<"identityVerifications">;
    status: KycStatus;
  }> => {
    if (args.role === "high_risk_dispute" || args.role === "tournament_organizer") {
      throw new Error("This verification role is not available yet.");
    }

    const authUser = await authComponent.getAuthUser(ctx);
    if (!authUser?.userId) throw new Error("Please sign in to continue.");

    const profile: any = await ctx.runQuery(api.users.getByAuthId, {
      authId: authUser.userId,
    });
    if (!profile?._id) throw new Error("User profile not found.");
    if (args.role === "player" && profile.accountType !== "player") {
      throw new Error("Player verification is only available for player accounts.");
    }
    if ((args.role === "zone_owner" || args.role === "venue_admin") && profile.accountType !== "zone") {
      throw new Error("Zone verification is only available for zone admin accounts.");
    }
    const accountEmail = requireAccountEmail(profile);

    const config = getDiditConfig(args.callbackScheme);
    const verificationId: Id<"identityVerifications"> = await ctx.runMutation(
      internal.kyc.createOrReuseKycVerification,
      {
        userId: profile._id,
        role: args.role,
        workflowId: config.workflowId,
        now: Date.now(),
      },
    );
    await logAuthEmailMismatch(ctx, {
      userId: profile._id,
      verificationId,
      role: args.role,
      authEmail: authUser.email,
      accountEmail,
      timestamp: Date.now(),
    });

    return await createOrReuseDiditProviderSession(ctx, verificationId, profile, args.callbackScheme);
  },
});

export const createDiditKycStartIntent = mutation({
  args: {
    role: kycRoleValidator,
    sessionToken: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    verificationId: Id<"identityVerifications">;
    startToken: string;
  }> => {
    if (args.role === "high_risk_dispute" || args.role === "tournament_organizer") {
      throw new Error("This verification role is not available yet.");
    }

    const authId = await getAuthIdFromContextOrSessionToken(ctx, args.sessionToken);
    if (!authId) throw new Error("Please sign in to continue.");

    const profile = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();
    if (!profile?._id) throw new Error("User profile not found.");
    if (args.role === "player" && profile.accountType !== "player") {
      throw new Error("Player verification is only available for player accounts.");
    }
    if ((args.role === "zone_owner" || args.role === "venue_admin") && profile.accountType !== "zone") {
      throw new Error("Zone verification is only available for zone admin accounts.");
    }
    const accountEmail = requireAccountEmail(profile);
    const authEmail = await getBetterAuthEmail(ctx, authId);

    const config = getDiditConfig();
    const now = Date.now();
    let currentVerification: any = null;
    if (profile.identityVerificationId) {
      try {
        currentVerification = await ctx.db.get(profile.identityVerificationId as Id<"identityVerifications">);
      } catch {
        currentVerification = null;
      }
    }
    const currentActive =
      currentVerification &&
      String(currentVerification.userId) === String(profile._id) &&
      currentVerification.role === args.role &&
      !isTerminal(currentVerification.status as KycStatus)
        ? currentVerification
        : null;
    const existingPending = currentActive
      ? null
      : await ctx.db
          .query("identityVerifications")
          .withIndex("by_userId_and_status", (q) => q.eq("userId", profile._id).eq("status", "pending"))
          .first();
    const existingInProgress =
      currentActive || existingPending
        ? null
        : await ctx.db
            .query("identityVerifications")
            .withIndex("by_userId_and_status", (q) => q.eq("userId", profile._id).eq("status", "in_progress"))
            .first();
    const existingInReview =
      currentActive || existingPending || existingInProgress
        ? null
        : await ctx.db
            .query("identityVerifications")
            .withIndex("by_userId_and_status", (q) => q.eq("userId", profile._id).eq("status", "in_review"))
            .first();
    const existingNotStarted =
      currentActive || existingPending || existingInProgress || existingInReview
        ? null
        : await ctx.db
            .query("identityVerifications")
            .withIndex("by_userId_and_status", (q) => q.eq("userId", profile._id).eq("status", "not_started"))
            .first();
    const existing = currentActive ?? existingPending ?? existingInProgress ?? existingInReview ?? existingNotStarted;
    const verificationId =
      existing?._id ??
      (await ctx.db.insert("identityVerifications", {
        userId: profile._id,
        type: "kyc",
        role: args.role,
        provider: "didit",
        vendorData: "",
        workflowId: config.workflowId,
        status: "pending",
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
      }));
    const intentStatus: KycStatus =
      existing?.status === "not_started" ? "pending" : (existing?.status as KycStatus | undefined) || "pending";

    const startToken = createStartToken();
    await ctx.db.patch(verificationId, {
      role: args.role,
      vendorData: String(verificationId),
      workflowId: config.workflowId,
      status: intentStatus,
      startTokenHash: await sha256Hex(startToken),
      startTokenExpiresAt: now + 10 * 60 * 1000,
      updatedAt: now,
    });
    await logAuthEmailMismatch(ctx, {
      userId: profile._id,
      verificationId,
      role: args.role,
      authEmail,
      accountEmail,
      timestamp: now,
    });

    await ctx.db.patch(profile._id, {
      kycVerificationStatus: intentStatus,
      kycProvider: "didit",
      identityVerificationId: String(verificationId),
      updatedAt: now,
    });

    return { verificationId, startToken };
  },
});

export const startDiditKycSessionFromIntent = action({
  args: {
    verificationId: v.id("identityVerifications"),
    startToken: v.string(),
    callbackScheme: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    verificationUrl: string;
    verificationId: Id<"identityVerifications">;
    status: KycStatus;
  }> => {
    const verification: any = await ctx.runQuery(internal.kyc.getVerificationForStartIntent, {
      verificationId: args.verificationId,
    });
    const profile: any = verification?.userId
      ? await ctx.runQuery(api.users.getById, { userId: verification.userId })
      : null;
    requireAccountEmail(profile);
    if (!verification?.startTokenHash || !verification.startTokenExpiresAt) {
      throw new Error("Verification session expired. Please try again.");
    }
    if (verification.startTokenExpiresAt < Date.now()) {
      throw new Error("Verification session expired. Please try again.");
    }
    const providedHash = await sha256Hex(args.startToken);
    if (providedHash !== verification.startTokenHash) {
      throw new Error("Verification session expired. Please try again.");
    }

    return await createOrReuseDiditProviderSession(ctx, args.verificationId, profile, args.callbackScheme);
  },
});

export const refreshDiditVerificationStatus = action({
  args: { verificationId: v.optional(v.id("identityVerifications")) },
  handler: async (
    ctx,
    args,
  ): Promise<{
    status?: KycStatus;
    updatedAt?: number;
    refreshed: boolean;
  }> => {
    try {
      const authUser = await authComponent.getAuthUser(ctx);
      if (!authUser?.userId) return { refreshed: false };

      const profile: any = await ctx.runQuery(api.users.getByAuthId, {
        authId: authUser.userId,
      });
      const verification: any = args.verificationId
        ? await ctx.runQuery(internal.kyc.getVerificationForRefresh, {
          verificationId: args.verificationId,
        })
        : await ctx.runQuery(internal.kyc.getLatestRefreshableVerificationForUser, {
          userId: profile?._id,
        });
      if (!profile?._id || !verification || String(verification.userId) !== String(profile._id)) {
        return { refreshed: false };
      }

      if (!verification.providerSessionId) {
        return {
          status: verification.status,
          updatedAt: verification.updatedAt,
          refreshed: false,
        };
      }

      const config = getDiditConfig();
      const response = await fetch(
        `${config.baseUrl}/v3/session/${encodeURIComponent(verification.providerSessionId)}/decision/`,
        {
          method: "GET",
          headers: {
            "x-api-key": config.apiKey,
            accept: "application/json",
          },
        },
      );

      if (!response.ok) {
        return {
          status: verification.status,
          updatedAt: verification.updatedAt,
          refreshed: false,
        };
      }

      const payload = await response.json();
      const returnedSessionId = extractSessionId(payload);
      const returnedVendorData = extractVendorData(payload);
      if (
        !returnedSessionId ||
        returnedSessionId !== verification.providerSessionId ||
        (returnedVendorData && returnedVendorData !== String(verification._id))
      ) {
        return {
          status: verification.status,
          updatedAt: verification.updatedAt,
          refreshed: false,
        };
      }
      const status = normalizeDiditStatus(extractStatus(payload) || extractDecision(payload) || verification.status);
      const now = Date.now();
      await ctx.runMutation(internal.kyc.applyDiditStatusUpdate, {
        verificationId: verification._id,
        providerSessionId: returnedSessionId,
        workflowId: extractWorkflowId(payload),
        status,
        decision: extractDecision(payload),
        rejectionReason: extractSafeReason(payload),
        checkStatuses: extractSafeCheckStatuses(payload),
        now,
      });
      return { status, updatedAt: now, refreshed: true };
    } catch {
      return { refreshed: false };
    }
  },
});

export const diditWebhook = httpAction(async (ctx, request) => {
  const rawBody = await request.text();
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const valid = await verifyDiditSignature(request, rawBody, payload);
  if (!valid) {
    try {
      await ctx.runMutation(internal.kyc.recordKycAuditEvent, {
        action: "signature_failed",
        provider: "didit",
        role: undefined,
        status: undefined,
        verificationId: undefined,
        userId: undefined,
        timestamp: Date.now(),
      });
    } catch {
      // Signature failures should still reject quickly.
    }
    return new Response("Invalid signature", { status: 401 });
  }

  const webhookType = extractString(payload?.webhook_type, payload?.webhookType, payload?.event);
  if (webhookType && webhookType !== "status.updated" && webhookType !== "data.updated") {
    return new Response("OK", { status: 200 });
  }

  // A signing secret authenticates the sender, but a production endpoint should
  // still ignore events from a different environment or workflow.
  const eventEnvironment = String(payload?.environment || payload?.session?.environment || "").toLowerCase();
  const eventWorkflowId = extractWorkflowId(payload);
  const configuredWorkflowId = String(process.env.DIDIT_KYC_WORKFLOW_ID || "").trim();
  if (
    (eventEnvironment && eventEnvironment !== "live") ||
    (eventWorkflowId && configuredWorkflowId && eventWorkflowId !== configuredWorkflowId)
  ) {
    return new Response("Ignored out-of-scope Didit event", { status: 200 });
  }

  const vendorData = extractVendorData(payload);
  const providerSessionId = extractSessionId(payload);
  if (!providerSessionId) return new Response("Missing session id", { status: 400 });
  const verification: any = await ctx.runQuery(internal.kyc.findVerificationFromDiditPayload, {
    vendorData,
    providerSessionId,
  });
  if (!verification?._id) {
    const eventKey = extractString(payload?.event_id, payload?.eventId) || await sha256Hex(rawBody);
    const eventCreatedAt = typeof payload?.created_at === "number"
      ? payload.created_at * 1000
      : typeof payload?.created_at === "string" && Number.isFinite(Date.parse(payload.created_at))
        ? Date.parse(payload.created_at)
        : undefined;
    await ctx.runMutation(internal.kyc.recordUnmatchedDiditWebhook, {
      eventKey,
      providerSessionId,
      providerEventAt: eventCreatedAt,
      now: Date.now(),
    });
    // The authenticated receipt is durable; a background reconciliation will
    // consult Didit's server of record and only apply it after an exact local
    // vendor_data/session association is found.
    return new Response("Accepted for reconciliation", { status: 202 });
  }

  const status = normalizeDiditStatus(extractStatus(payload) || extractDecision(payload));
  const eventCreatedAt = typeof payload?.created_at === "number"
    ? payload.created_at * 1000
    : typeof payload?.created_at === "string" && Number.isFinite(Date.parse(payload.created_at))
      ? Date.parse(payload.created_at)
      : undefined;
  await ctx.runMutation(internal.kyc.applyDiditStatusUpdate, {
    verificationId: verification._id,
    providerSessionId,
    workflowId: extractWorkflowId(payload),
    status,
    decision: extractDecision(payload),
    rejectionReason: extractSafeReason(payload),
    checkStatuses: extractSafeCheckStatuses(payload),
    providerEventAt: eventCreatedAt,
    now: Date.now(),
  });

  await captureServerAnalytics({
    distinctId: verification.userId,
    event: "kyc_status_updated",
    properties: {
      kyc_role: verification.role,
      status,
      provider: "didit",
    },
  });

  return new Response("OK", { status: 200 });
});

export const createOrReuseKycVerification = internalMutation({
  args: {
    userId: v.id("users"),
    role: kycRoleValidator,
    workflowId: v.string(),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (user?.identityVerificationId) {
      try {
        const current = await ctx.db.get(user.identityVerificationId as Id<"identityVerifications">);
        if (current && current.role === args.role && !isTerminal(current.status as KycStatus)) {
          return current._id;
        }
      } catch {
        // Fall through to indexed active-session lookup.
      }
    }

    for (const status of ["pending", "in_progress", "in_review", "not_started"] as const) {
      const existing = await ctx.db
        .query("identityVerifications")
        .withIndex("by_userId_and_status", (q) => q.eq("userId", args.userId).eq("status", status))
        .first();
      if (existing && existing.role === args.role) {
        return existing._id;
      }
    }

    const verificationId = await ctx.db.insert("identityVerifications", {
      userId: args.userId,
      type: "kyc",
      role: args.role,
      provider: "didit",
      vendorData: "pending",
      workflowId: args.workflowId,
      status: "pending",
      submittedAt: args.now,
      createdAt: args.now,
      updatedAt: args.now,
    });
    await ctx.db.patch(verificationId, { vendorData: String(verificationId) });
    await ctx.db.patch(args.userId, {
      kycVerificationStatus: "pending",
      kycProvider: "didit",
      identityVerificationId: String(verificationId),
      updatedAt: args.now,
    });
    return verificationId;
  },
});

export const claimDiditSessionStart = internalMutation({
  args: {
    verificationId: v.id("identityVerifications"),
    leaseToken: v.string(),
    now: v.number(),
    leaseDurationMs: v.number(),
  },
  handler: async (ctx, args): Promise<DiditSessionStartClaim> => {
    const verification = await ctx.db.get(args.verificationId);
    if (!verification) {
      throw new Error("Verification record not found.");
    }

    if (verification.verificationUrl && !isTerminal(verification.status as KycStatus)) {
      return {
        state: "reuse",
        verificationUrl: verification.verificationUrl,
        status: verification.status as KycStatus,
      };
    }

    if (verification.providerSessionId && !isTerminal(verification.status as KycStatus)) {
      return { state: "already_started" };
    }

    if (
      verification.sessionStartLeaseToken &&
      verification.sessionStartLeaseExpiresAt &&
      verification.sessionStartLeaseExpiresAt > args.now
    ) {
      return { state: "busy" };
    }

    await ctx.db.patch(args.verificationId, {
      sessionStartLeaseToken: args.leaseToken,
      sessionStartLeaseExpiresAt: args.now + args.leaseDurationMs,
      updatedAt: args.now,
    });
    return { state: "claimed" };
  },
});

export const releaseDiditSessionStart = internalMutation({
  args: {
    verificationId: v.id("identityVerifications"),
    leaseToken: v.string(),
  },
  handler: async (ctx, args) => {
    const verification = await ctx.db.get(args.verificationId);
    if (!verification || verification.sessionStartLeaseToken !== args.leaseToken) {
      return false;
    }
    await ctx.db.patch(args.verificationId, {
      sessionStartLeaseToken: undefined,
      sessionStartLeaseExpiresAt: undefined,
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const markKycSessionCreated = internalMutation({
  args: {
    verificationId: v.id("identityVerifications"),
    providerSessionId: v.optional(v.string()),
    providerReference: v.optional(v.string()),
    verificationUrl: v.string(),
    leaseToken: v.string(),
    status: kycStatusValidator,
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const verification = await ctx.db.get(args.verificationId);
    if (!verification) return;
    if (verification.sessionStartLeaseToken !== args.leaseToken) {
      throw new Error("Verification session start lease expired.");
    }
    const safeStatus = toSessionCreatedStatus(args.status);
    const patch: Record<string, unknown> = {
      status: safeStatus,
      submittedAt: verification.submittedAt || args.now,
      verificationUrl: args.verificationUrl,
      startTokenHash: undefined,
      startTokenExpiresAt: undefined,
      sessionStartLeaseToken: undefined,
      sessionStartLeaseExpiresAt: undefined,
      updatedAt: args.now,
    };
    if (args.providerSessionId) patch.providerSessionId = args.providerSessionId;
    if (args.providerReference) patch.providerReference = args.providerReference;
    await ctx.db.patch(args.verificationId, patch);
    await ctx.db.patch(verification.userId, {
      kycVerificationStatus: safeStatus,
      kycProvider: "didit",
      identityVerificationId: String(args.verificationId),
      updatedAt: args.now,
    });
  },
});

export const findVerificationFromDiditPayload = internalQuery({
  args: {
    vendorData: v.optional(v.string()),
    providerSessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let byVendor: any = null;
    let bySession: any = null;
    if (args.vendorData) {
      const matches = await ctx.db
        .query("identityVerifications")
        .withIndex("by_vendorData", (q) => q.eq("vendorData", args.vendorData!))
        .take(2);
      if (matches.length > 1) return null;
      byVendor = matches[0] || null;
    }
    if (args.providerSessionId) {
      bySession = await ctx.db
        .query("identityVerifications")
        .withIndex("by_providerSessionId", (q) => q.eq("providerSessionId", args.providerSessionId!))
        .unique();
    }
    if (byVendor && bySession && String(byVendor._id) !== String(bySession._id)) return null;
    const matched = byVendor || bySession;
    if (!matched || matched.provider !== "didit") return null;
    if (matched.providerSessionId && args.providerSessionId && matched.providerSessionId !== args.providerSessionId) {
      return null;
    }
    return matched;
  },
});

export const recordUnmatchedDiditWebhook = internalMutation({
  args: {
    eventKey: v.string(),
    providerSessionId: v.string(),
    providerEventAt: v.optional(v.number()),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("diditWebhookReceipts")
      .withIndex("by_eventKey", (q) => q.eq("eventKey", args.eventKey))
      .unique();
    if (existing) return { receiptId: existing._id, duplicate: true };
    const receiptId = await ctx.db.insert("diditWebhookReceipts", {
      eventKey: args.eventKey,
      providerSessionId: args.providerSessionId,
      receivedAt: args.now,
      providerEventAt: args.providerEventAt,
      state: "pending",
      attemptCount: 0,
      nextAttemptAt: args.now,
    });
    await ctx.scheduler.runAfter(0, internal.kyc.retryUnmatchedDiditWebhook, { receiptId });
    return { receiptId, duplicate: false };
  },
});

export const retryUnmatchedDiditWebhook = internalAction({
  args: { receiptId: v.id("diditWebhookReceipts") },
  handler: async (ctx, args) => {
    const receipt = await ctx.runQuery(internal.kyc.getDiditWebhookReceipt, args);
    if (!receipt || receipt.state !== "pending") return { state: "done" };

    let matched: any = null;
    let providerData: any = null;
    let errorCode = "provider_unavailable";
    try {
      const config = getDiditConfig();
      const response = await fetch(
        `${config.baseUrl}/v3/session/${encodeURIComponent(receipt.providerSessionId)}/decision/`,
        { method: "GET", headers: { "x-api-key": config.apiKey, accept: "application/json" } },
      );
      if (response.ok) {
        providerData = await response.json();
        const returnedSessionId = extractSessionId(providerData);
        const returnedVendorData = extractVendorData(providerData);
        const environment = String(providerData?.environment || "").toLowerCase();
        const workflowId = extractWorkflowId(providerData);
        if (
          returnedSessionId === receipt.providerSessionId &&
          environment === "live" &&
          workflowId === config.workflowId
        ) {
          matched = await ctx.runQuery(internal.kyc.findVerificationFromDiditPayload, {
            vendorData: returnedVendorData,
            providerSessionId: returnedSessionId,
          });
        } else {
          errorCode = "provider_scope_mismatch";
        }
      } else {
        errorCode = response.status === 404 ? "provider_session_unavailable" : "provider_unavailable";
      }
    } catch {
      errorCode = "provider_unavailable";
    }

    if (matched?._id && providerData) {
      const now = Date.now();
      const providerEventAt = typeof providerData?.created_at === "number"
        ? providerData.created_at * 1000
        : typeof providerData?.created_at === "string" && Number.isFinite(Date.parse(providerData.created_at))
          ? Date.parse(providerData.created_at)
          : receipt.providerEventAt;
      await ctx.runMutation(internal.kyc.applyDiditStatusUpdate, {
        verificationId: matched._id,
        providerSessionId: receipt.providerSessionId,
        workflowId: extractWorkflowId(providerData),
        status: normalizeDiditStatus(extractStatus(providerData) || extractDecision(providerData)),
        decision: extractDecision(providerData),
        rejectionReason: extractSafeReason(providerData),
        checkStatuses: extractSafeCheckStatuses(providerData),
        providerEventAt,
        now,
      });
      await ctx.runMutation(internal.kyc.markDiditWebhookReceiptResolved, {
        receiptId: args.receiptId,
        verificationId: matched._id,
        now,
      });
      return { state: "applied" };
    }

    await ctx.runMutation(internal.kyc.deferDiditWebhookReceipt, {
      receiptId: args.receiptId,
      now: Date.now(),
      errorCode,
    });
    return { state: "pending" };
  },
});

export const getDiditWebhookReceipt = internalQuery({
  args: { receiptId: v.id("diditWebhookReceipts") },
  handler: async (ctx, args) => ctx.db.get(args.receiptId),
});

export const deferDiditWebhookReceipt = internalMutation({
  args: { receiptId: v.id("diditWebhookReceipts"), now: v.number(), errorCode: v.string() },
  handler: async (ctx, args) => {
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt || receipt.state !== "pending") return;
    const attemptCount = receipt.attemptCount + 1;
    const delayMs = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000, 12 * 60 * 60_000][
      Math.min(attemptCount - 1, 4)
    ];
    const nextAttemptAt = args.now + delayMs;
    await ctx.db.patch(args.receiptId, {
      attemptCount,
      lastAttemptAt: args.now,
      nextAttemptAt,
      lastErrorCode: args.errorCode,
    });
    await ctx.scheduler.runAfter(delayMs, internal.kyc.retryUnmatchedDiditWebhook, { receiptId: args.receiptId });
  },
});

export const markDiditWebhookReceiptResolved = internalMutation({
  args: {
    receiptId: v.id("diditWebhookReceipts"),
    verificationId: v.id("identityVerifications"),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const receipt = await ctx.db.get(args.receiptId);
    if (!receipt || receipt.state === "applied") return;
    await ctx.db.patch(args.receiptId, {
      state: "applied",
      resolvedVerificationId: args.verificationId,
      resolvedAt: args.now,
      lastAttemptAt: args.now,
      lastErrorCode: undefined,
    });
  },
});

export const getVerificationForRefresh = internalQuery({
  args: { verificationId: v.id("identityVerifications") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.verificationId);
  },
});

export const getLatestRefreshableVerificationForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const profile = await ctx.db.get(args.userId);
    if (!profile) return null;

    const linkedId = String(profile.identityVerificationId || "");
    if (linkedId) {
      try {
        const linked = await ctx.db.get(linkedId as Id<"identityVerifications">);
        if (linked?.userId === args.userId && linked.provider === "didit" && linked.providerSessionId) {
          return linked;
        }
      } catch {
        // Fall back to this user's own recent in-progress Didit records.
      }
    }

    const statuses: KycStatus[] = ["pending", "in_progress", "in_review"];
    const candidates = (await Promise.all(statuses.map((status) =>
      ctx.db
        .query("identityVerifications")
        .withIndex("by_userId_and_status", (q) => q.eq("userId", args.userId).eq("status", status))
        .order("desc")
        .take(10),
    )))
      .flat()
      .filter((verification) => verification.provider === "didit" && verification.providerSessionId)
      .sort((left, right) => right.createdAt - left.createdAt);

    return candidates[0] || null;
  },
});

export const getVerificationForStartIntent = internalQuery({
  args: { verificationId: v.id("identityVerifications") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.verificationId);
  },
});

export const applyDiditStatusUpdate = internalMutation({
  args: {
    verificationId: v.id("identityVerifications"),
    providerSessionId: v.optional(v.string()),
    workflowId: v.optional(v.string()),
    status: kycStatusValidator,
    decision: v.optional(v.string()),
    providerEventAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    checkStatuses: v.object({
      emailVerificationStatus: v.optional(v.string()),
      idVerificationStatus: v.optional(v.string()),
      livenessStatus: v.optional(v.string()),
      faceMatchStatus: v.optional(v.string()),
      amlStatus: v.optional(v.string()),
      ipAnalysisStatus: v.optional(v.string()),
    }),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const verification = await ctx.db.get(args.verificationId);
    if (!verification) return;
    if (args.providerEventAt && verification.providerEventAt && args.providerEventAt < verification.providerEventAt) {
      return;
    }
    const profile = await ctx.db.get(verification.userId);
    const isCurrentVerification = String(profile?.identityVerificationId || "") === String(args.verificationId);
    const shouldApplyToUser = isCurrentVerification || args.status === "verified";
    const previousStatus = verification.status as KycStatus;
    const effectiveStatus: KycStatus = args.status;
    const statusChanged = previousStatus !== effectiveStatus;

    const verificationPatch: Record<string, unknown> = {
      status: effectiveStatus,
      updatedAt: args.now,
    };
    if (args.providerSessionId || verification.providerSessionId)
      verificationPatch.providerSessionId = args.providerSessionId || verification.providerSessionId;
    if (args.workflowId || verification.workflowId)
      verificationPatch.workflowId = args.workflowId || verification.workflowId;
    if (args.decision) verificationPatch.decision = args.decision;
    if (args.providerEventAt) verificationPatch.providerEventAt = args.providerEventAt;
    if (args.rejectionReason) verificationPatch.rejectionReason = args.rejectionReason;
    Object.entries(args.checkStatuses).forEach(([key, value]) => {
      if (value) verificationPatch[key] = value;
    });
    if (effectiveStatus === "verified") verificationPatch.verifiedAt = args.now;
    if (effectiveStatus === "rejected") verificationPatch.rejectedAt = args.now;
    if (effectiveStatus === "in_review") verificationPatch.reviewedAt = args.now;
    if (isTerminal(effectiveStatus)) {
      verificationPatch.verificationUrl = undefined;
      verificationPatch.sessionStartLeaseToken = undefined;
      verificationPatch.sessionStartLeaseExpiresAt = undefined;
    }

    await ctx.db.patch(args.verificationId, verificationPatch);

    let pendingEmailAuthSyncStatus: "not_attempted" | "synced" | "missing_auth_id" | "failed" = "not_attempted";
    if (shouldApplyToUser) {
      const userPatch: Record<string, unknown> = {
        kycVerificationStatus: effectiveStatus,
        kycProvider: "didit",
        identityVerificationId: String(args.verificationId),
        updatedAt: args.now,
      };
      if (args.checkStatuses.emailVerificationStatus) {
        userPatch.emailVerificationStatus = args.checkStatuses.emailVerificationStatus;
      }
      if (effectiveStatus === "verified") {
        userPatch.kycVerifiedAt = args.now;
        if (args.checkStatuses.emailVerificationStatus) userPatch.emailVerifiedAt = args.now;
        if (profile?.pendingEmail) {
          const pendingEmailToSync = String(profile.pendingEmail).trim().toLowerCase();
          const pendingEmailAuthId = profile.authId || null;
          if (pendingEmailAuthId) {
            try {
              await ctx.runMutation(components.betterAuth.adapter.updateOne, {
                input: {
                  model: "user",
                  where: [{ field: "_id", operator: "eq", value: pendingEmailAuthId }],
                  update: {
                    email: pendingEmailToSync,
                    emailVerified: true,
                    updatedAt: args.now,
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
      }
      await ctx.db.patch(verification.userId, userPatch);
    }
    await ctx.db.insert("zoneAuditEvents", {
      zoneId: "identity",
      module: "kyc",
      actorUid: String(verification.userId),
      action:
        effectiveStatus === "verified"
          ? "verified"
          : effectiveStatus === "rejected"
            ? "rejected"
            : effectiveStatus === "expired"
              ? "expired"
              : "webhook_received",
      targetType: "identityVerification",
      targetId: String(args.verificationId),
      summary: `Didit KYC status updated to ${effectiveStatus}`,
      details: {
        verificationId: String(args.verificationId),
        provider: "didit",
        role: verification.role,
        status: effectiveStatus,
        decision: args.decision || null,
        rejectionReason: args.rejectionReason || null,
        emailVerificationStatus: args.checkStatuses.emailVerificationStatus || null,
        idVerificationStatus: args.checkStatuses.idVerificationStatus || null,
        livenessStatus: args.checkStatuses.livenessStatus || null,
        faceMatchStatus: args.checkStatuses.faceMatchStatus || null,
        amlStatus: args.checkStatuses.amlStatus || null,
        ipAnalysisStatus: args.checkStatuses.ipAnalysisStatus || null,
        pendingEmailAuthSyncStatus,
        appliedToUser: shouldApplyToUser,
      },
      createdAt: args.now,
    });

    if (shouldApplyToUser && statusChanged && effectiveStatus !== "not_started") {
      await notifyKycStatusUpdated(ctx, {
        verificationId: args.verificationId,
        userId: verification.userId,
        role: verification.role,
        status: effectiveStatus,
        now: args.now,
      });

      if (previousStatus !== "in_review" && effectiveStatus === "in_review") {
        await notifySuperAdminsKycReviewNeeded(ctx, {
          verificationId: args.verificationId,
          userId: verification.userId,
          role: verification.role,
          now: args.now,
        });
      }
    }
  },
});

export const recordKycAuditEvent = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    verificationId: v.optional(v.id("identityVerifications")),
    provider: v.literal("didit"),
    role: v.optional(kycRoleValidator),
    action: v.string(),
    status: v.optional(kycStatusValidator),
    timestamp: v.number(),
    details: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const auditEvent: Record<string, unknown> = {
      zoneId: "identity",
      module: "kyc",
      actorUid: args.userId ? String(args.userId) : "system",
      action: args.action,
      targetType: "identityVerification",
      summary: `Didit KYC audit event: ${args.action}`,
      details: {
        verificationId: args.verificationId ? String(args.verificationId) : null,
        provider: args.provider,
        role: args.role || null,
        status: args.status || null,
        ...(args.details || {}),
      },
      createdAt: args.timestamp,
    };
    if (args.verificationId) auditEvent.targetId = String(args.verificationId);
    await ctx.db.insert("zoneAuditEvents", auditEvent as any);
  },
});

export const markProfileImage = mutation({
  args: {
    storageId: v.id("_storage"),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authId = await getAuthIdFromContextOrSessionToken(ctx, args.sessionToken);
    if (!authId) throw new Error("Please sign in to continue.");
    const profile = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();
    if (!profile) throw new Error("User profile not found.");
    const metadata = await ctx.db.system.get(args.storageId);
    const contentType = String(metadata?.contentType || "").toLowerCase();
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(contentType)) {
      throw new Error("Upload a JPG, PNG, or WebP image.");
    }
    if (Number(metadata?.size || 0) > 5 * 1024 * 1024) {
      throw new Error("Profile image must be 5MB or smaller.");
    }
    const now = Date.now();
    const fileUrl = await ctx.storage.getUrl(args.storageId);
    await ctx.db.patch(profile._id, {
      profileImageStorageId: args.storageId,
      profileImageUpdatedAt: now,
      ...(fileUrl ? { photoURL: fileUrl } : {}),
      updatedAt: now,
    });
    return true;
  },
});

export const requestEmailChange = mutation({
  args: { email: v.string(), sessionToken: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const authId = await getAuthIdFromContextOrSessionToken(ctx, args.sessionToken);
    if (!authId) throw new Error("Please sign in to continue.");
    const email = String(args.email || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) throw new Error("This email is already registered.");
    const profile = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();
    if (!profile) throw new Error("User profile not found.");
    await ctx.db.patch(profile._id, {
      pendingEmail: email,
      kycVerificationStatus: "pending",
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const requestPhoneChange = mutation({
  args: {
    phoneE164: v.string(),
    phoneMasked: v.string(),
    phoneHash: v.string(),
    verifiedAt: v.number(),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authId = await getAuthIdFromContextOrSessionToken(ctx, args.sessionToken);
    if (!authId) throw new Error("Please sign in to continue.");
    const existing = await ctx.db
      .query("users")
      .withIndex("by_phone", (q) => q.eq("phone", args.phoneE164))
      .unique();
    if (existing) throw new Error("This phone number is already registered.");
    const profile = await ctx.db
      .query("users")
      .withIndex("by_authId", (q) => q.eq("authId", authId))
      .unique();
    if (!profile) throw new Error("User profile not found.");
    await ctx.db.patch(profile._id, {
      pendingPhone: null,
      phone: args.phoneE164,
      phoneOtpVerified: true,
      phoneOtpVerifiedAt: args.verifiedAt,
      phoneNumberMasked: args.phoneMasked,
      phoneNumberHash: args.phoneHash,
      updatedAt: Date.now(),
    });
    return true;
  },
});
