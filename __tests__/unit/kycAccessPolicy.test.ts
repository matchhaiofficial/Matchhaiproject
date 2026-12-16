import { isKycAccessAllowed as isClientKycAllowed } from "../../src/utils/verificationGate";
import { isManualQaKycExempt, isStrictKycAllowed } from "../../convex/qaVerificationPolicy";

describe("verified-only KYC access policy", () => {
  const previousSkipKyc = process.env.EXPO_PUBLIC_SKIP_KYC_VERIFICATION;
  const previousSkipPhone = process.env.EXPO_PUBLIC_SKIP_PHONE_OTP;

  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_SKIP_KYC_VERIFICATION;
    delete process.env.EXPO_PUBLIC_SKIP_PHONE_OTP;
  });

  afterAll(() => {
    if (previousSkipKyc === undefined) delete process.env.EXPO_PUBLIC_SKIP_KYC_VERIFICATION;
    else process.env.EXPO_PUBLIC_SKIP_KYC_VERIFICATION = previousSkipKyc;
    if (previousSkipPhone === undefined) delete process.env.EXPO_PUBLIC_SKIP_PHONE_OTP;
    else process.env.EXPO_PUBLIC_SKIP_PHONE_OTP = previousSkipPhone;
  });

  it.each([undefined, null, "not_started", "pending", "in_progress", "in_review", "rejected", "expired"])(
    "does not grant gameplay access for %s",
    (status) => {
      expect(isClientKycAllowed(status)).toBe(false);
    },
  );

  it("grants gameplay access only after verification", () => {
    expect(isClientKycAllowed("verified")).toBe(true);
  });

  it("limits the client KYC exemption to a marked QA Player or Zone Admin profile", () => {
    const profile = {
      accountType: "player",
      isDemo: true,
      seedSource: "permanent_dev_manual_qa_2026",
      qaVerificationExemption: "manual_qa_hip_newt_300",
    };
    expect(isClientKycAllowed("not_started", profile, true)).toBe(true);
    expect(isClientKycAllowed("not_started", { ...profile, accountType: "super_admin" }, true)).toBe(false);
    expect(isClientKycAllowed("not_started", profile, false)).toBe(false);
  });

  describe("server-side manual QA exemption", () => {
    const profile = {
      accountType: "player",
      isDemo: true,
      seedSource: "permanent_dev_manual_qa_2026",
      qaVerificationExemption: "manual_qa_hip_newt_300",
      kycVerificationStatus: "not_started",
    };
    const envKeys = [
      "MATCHHAI_QA_VERIFICATION_ENABLED",
      "MATCHHAI_QA_VERIFICATION_DEPLOYMENT",
      "MATCHHAI_ENV",
      "CONVEX_CLOUD_URL",
      "CONVEX_SITE_URL",
    ];
    let priorEnv: Record<string, string | undefined>;

    beforeEach(() => {
      priorEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
      process.env.MATCHHAI_QA_VERIFICATION_ENABLED = "1";
      process.env.MATCHHAI_QA_VERIFICATION_DEPLOYMENT = "hip-newt-300";
      process.env.MATCHHAI_ENV = "development";
      process.env.CONVEX_CLOUD_URL = "https://hip-newt-300.convex.cloud";
      process.env.CONVEX_SITE_URL = "https://hip-newt-300.convex.site";
    });

    afterEach(() => {
      for (const key of envKeys) {
        const value = priorEnv[key];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });

    it("allows only the exact synthetic Player or Zone Admin fixture on hip-newt-300", () => {
      expect(isManualQaKycExempt(profile)).toBe(true);
      expect(isManualQaKycExempt({ ...profile, accountType: "super_admin" })).toBe(false);
      expect(isManualQaKycExempt({ ...profile, isDemo: false })).toBe(false);
      expect(isManualQaKycExempt({ ...profile, seedSource: "other" })).toBe(false);
      expect(isManualQaKycExempt({ ...profile, qaVerificationExemption: undefined })).toBe(false);
    });

    it("rejects the exception outside the exact development deployment", () => {
      process.env.CONVEX_CLOUD_URL = "https://graceful-ant-859.convex.cloud";
      process.env.CONVEX_SITE_URL = "https://graceful-ant-859.convex.site";
      process.env.MATCHHAI_QA_VERIFICATION_DEPLOYMENT = "graceful-ant-859";
      expect(isManualQaKycExempt(profile)).toBe(false);
    });

    it("does not exempt payment and withdrawal paths from strict KYC", () => {
      expect(isStrictKycAllowed(profile.kycVerificationStatus, false)).toBe(false);
      expect(isStrictKycAllowed(profile.kycVerificationStatus, true)).toBe(true);
    });
  });
});
