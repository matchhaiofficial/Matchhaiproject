import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { findSuperAdminAllowlistEntry } from "./superAdminAccess";

export type SuperAdminAuditStatus = "success" | "failed" | "denied";

export type SuperAdminAuditActor = {
  authUser?: { email?: string; _id?: string; id?: string } | null;
  profile?: {
    _id?: Id<"users">;
    authId?: string;
    email?: string;
    fullName?: string;
    username?: string;
  } | null;
} | null;

function normalizeEmail(email: string) {
  return String(email || "").trim().toLowerCase();
}

export function resolveSuperAdminAuditIdentity(
  authUser: NonNullable<SuperAdminAuditActor>["authUser"],
  profile: NonNullable<SuperAdminAuditActor>["profile"],
) {
  const email = normalizeEmail(authUser?.email || profile?.email || "");
  const allowlistEntry = findSuperAdminAllowlistEntry(email);
  return {
    superAdminUserId: profile?._id,
    superAdminAuthId: String(authUser?._id || authUser?.id || profile?.authId || ""),
    superAdminName: allowlistEntry?.displayName || profile?.fullName || profile?.username || "Unknown Super Admin",
    superAdminEmail: email || "unknown",
  };
}

function sanitizeAuditMetadata(value: unknown): any {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.slice(0, 240);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map(sanitizeAuditMetadata);
  if (typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [key, rawValue] of Object.entries(value).slice(0, 30)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes("password") || lowerKey.includes("token") || lowerKey.includes("secret")
        || lowerKey.includes("cnic") || lowerKey.includes("payload") || lowerKey.includes("body")
        || lowerKey.includes("conversation") || lowerKey.includes("bankaccount")
        || lowerKey.includes("accountnumber") || lowerKey.includes("phone")
      ) continue;
      out[key] = sanitizeAuditMetadata(rawValue);
    }
    return out;
  }
  return undefined;
}

export async function insertSuperAdminAuditLog(
  ctx: MutationCtx,
  admin: SuperAdminAuditActor,
  input: {
    action: string;
    module: string;
    targetType?: string;
    targetId?: string;
    status: SuperAdminAuditStatus;
    reason?: string;
    metadataSafe?: unknown;
  },
) {
  const identity = resolveSuperAdminAuditIdentity(admin?.authUser, admin?.profile);
  await ctx.db.insert("superAdminAuditLogs", {
    superAdminUserId: identity.superAdminUserId,
    superAdminAuthId: identity.superAdminAuthId || undefined,
    superAdminName: identity.superAdminName,
    superAdminEmail: identity.superAdminEmail,
    action: input.action,
    module: input.module,
    targetType: input.targetType,
    targetId: input.targetId,
    status: input.status,
    reason: input.reason?.slice(0, 240),
    metadataSafe: sanitizeAuditMetadata(input.metadataSafe),
    createdAt: Date.now(),
  });
}
