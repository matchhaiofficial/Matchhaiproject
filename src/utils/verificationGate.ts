import { Alert } from "react-native";
import Constants from "expo-constants";
import Toast from "react-native-toast-message";

import type { AuthUser } from "../lib/auth-client";
import type { UserProfile } from "../context/AuthContext";

export const KYC_VERIFICATION_REQUIRED_MESSAGE =
  "Please complete CNIC & face verification to unlock MatchHai features.";

export const KYC_VERIFICATION_DASHBOARD_DETAIL_MESSAGE =
  `${KYC_VERIFICATION_REQUIRED_MESSAGE} Only profile settings and help are available right now.`;

export const KYC_VERIFICATION_PENDING_MESSAGE =
  "Your verification is under review. MatchHai gameplay features unlock after approval; profile settings and help remain available.";

type QaVerificationProfile = {
  accountType?: string;
  isDemo?: boolean;
  seedSource?: string;
  qaVerificationExemption?: string;
};

export function isSyntheticQaVerificationExempt(
  profile?: QaVerificationProfile | null,
  qaRuntime = Constants.expoConfig?.extra?.appVariant === "qa"
    && process.env.EXPO_PUBLIC_ENV === "development"
    && process.env.EXPO_PUBLIC_CONVEX_URL === "https://hip-newt-300.convex.cloud"
    && process.env.EXPO_PUBLIC_CONVEX_SITE_URL === "https://hip-newt-300.convex.site",
): boolean {
  return qaRuntime
    && (profile?.accountType === "player" || profile?.accountType === "zone")
    && profile?.isDemo === true
    && profile.seedSource === "permanent_dev_manual_qa_2026"
    && profile.qaVerificationExemption === "manual_qa_hip_newt_300";
}

export function isKycAccessAllowed(
  status?: string | null,
  profile?: QaVerificationProfile | null,
  qaRuntime?: boolean,
): boolean {
  return status === "verified" || isSyntheticQaVerificationExempt(profile, qaRuntime);
}

export function isKycReviewActive(status?: string | null): boolean {
  return status === "pending" || status === "in_progress" || status === "in_review";
}

export function isUserFullyVerified(_authUser?: AuthUser | null, userProfile?: UserProfile | null): boolean {
  return isKycAccessAllowed(userProfile?.kycVerificationStatus, userProfile);
}

export function showKycVerificationRequiredToast() {
  Toast.show({
    type: "warning",
    text1: "Verify your identity",
    text2: KYC_VERIFICATION_REQUIRED_MESSAGE,
    visibilityTime: 3500,
    autoHide: true,
    position: "bottom",
  });
}

export function showKycVerificationRequiredAlert() {
  Alert.alert("Verify your identity", KYC_VERIFICATION_REQUIRED_MESSAGE, [{ text: "OK" }]);
}
