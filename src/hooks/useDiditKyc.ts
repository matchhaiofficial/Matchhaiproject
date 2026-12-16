import { useAction, useMutation } from "convex/react";
import { useCallback } from "react";
import { Linking } from "react-native";

import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { useAuth } from "../context/AuthContext";
import { authClient } from "../lib/auth-client";
import { getUserFacingErrorMessage } from "../utils/userFacingErrors";
import { captureAnalyticsEvent } from "../lib/analytics/posthog";
import { classifyAnalyticsFailure } from "../lib/analytics/privacy";
import { isLocalQaEnvironment } from "../lib/runtime/localQa";

export type KycRole = "player" | "zone_owner" | "venue_admin";
type KycStartResult =
  | {
      ok: true;
      verificationId: Id<"identityVerifications">;
      status: string;
      verificationUrl: string;
    }
  | { ok: false; message: string };

const inFlightKycStarts = new Map<string, Promise<KycStartResult>>();

const ACCOUNT_EMAIL_REQUIRED_MESSAGE =
  "Your account email is missing or invalid. Please update your account email before starting verification.";

function isValidAccountEmail(value?: string | null) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    String(value || "")
      .trim()
      .toLowerCase(),
  );
}

export function useStartDiditKyc() {
  const { user } = useAuth();
  const createIntent = useMutation(api.kyc.createDiditKycStartIntent);
  const startSession = useAction(api.kyc.startDiditKycSessionFromIntent);

  return useCallback(
    async (role: KycRole): Promise<KycStartResult> => {
      const requestKey = `${String(user?._id || user?.email || "unknown")}:${role}`;
      const existingRequest = inFlightKycStarts.get(requestKey);
      if (existingRequest) {
        return await existingRequest;
      }

      const request = (async (): Promise<KycStartResult> => {
        try {
          if (isLocalQaEnvironment()) {
            return {
              ok: false,
              message: "Identity verification is unavailable in local QA. Use a verified fixture account for role testing; this account remains unverified.",
            };
          }
          if (!isValidAccountEmail(user?.email)) {
            captureAnalyticsEvent("kyc_session_start_failed", {
              kyc_role: role,
              failure_category: "account_email_missing",
            });
            return { ok: false, message: ACCOUNT_EMAIL_REQUIRED_MESSAGE };
          }
          const session = await authClient.getSession();
          const sessionToken = session.data?.session?.token;
          const intent = await createIntent({ role, sessionToken });
          const result = await startSession({
            verificationId: intent.verificationId,
            startToken: intent.startToken,
            callbackScheme: process.env.EXPO_PUBLIC_APP_SCHEME || "matchhai",
          });
          await Linking.openURL(result.verificationUrl);
          captureAnalyticsEvent("kyc_session_started", {
            kyc_role: role,
            status: result.status,
          });
          return {
            ok: true,
            verificationId: result.verificationId,
            status: result.status,
            verificationUrl: result.verificationUrl,
          };
        } catch (error: any) {
          captureAnalyticsEvent("kyc_session_start_failed", {
            kyc_role: role,
            failure_category: classifyAnalyticsFailure(error),
          });
          return {
            ok: false,
            message: getUserFacingErrorMessage(error, "Could not start identity verification."),
          };
        }
      })();

      inFlightKycStarts.set(requestKey, request);
      try {
        return await request;
      } finally {
        if (inFlightKycStarts.get(requestKey) === request) {
          inFlightKycStarts.delete(requestKey);
        }
      }
    },
    [createIntent, startSession, user?._id, user?.email],
  );
}
