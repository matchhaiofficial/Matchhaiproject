export type ManualQaKycProfile = {
  kycVerificationStatus?: string | null;
  accountStatus?: string | null;
  suspendedUntil?: number | null;
  accountType?: string | null;
  isDemo?: boolean;
  seedSource?: string;
  qaVerificationExemption?: string;
};

/** Exact account-scoped exception for the approved manual QA Player/Zone Admin fixtures. */
export function isManualQaKycExempt(profile?: ManualQaKycProfile | null): boolean {
  const env = process.env;
  return env.MATCHHAI_QA_VERIFICATION_ENABLED === "1"
    && env.MATCHHAI_QA_VERIFICATION_DEPLOYMENT === "hip-newt-300"
    && String(env.MATCHHAI_ENV || "").trim().toLowerCase() === "development"
    && String(env.CONVEX_CLOUD_URL || "").trim() === "https://hip-newt-300.convex.cloud"
    && String(env.CONVEX_SITE_URL || "").trim() === "https://hip-newt-300.convex.site"
    && (profile?.accountType === "player" || profile?.accountType === "zone")
    && profile?.isDemo === true
    && profile.seedSource === "permanent_dev_manual_qa_2026"
    && profile.qaVerificationExemption === "manual_qa_hip_newt_300";
}

/** Payment, withdrawal and provider paths remain verified-only. */
export function isStrictKycAllowed(status?: string | null, globalDevelopmentBypass = false): boolean {
  return status === "verified" || globalDevelopmentBypass;
}
