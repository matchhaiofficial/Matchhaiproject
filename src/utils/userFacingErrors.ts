import { SLOT_ALREADY_FILLED_PAYMENT_MESSAGE } from "./paymentUiCopy";

export const DEFAULT_USER_FACING_ERROR =
  "Something went wrong. Please try again.";

export const SESSION_EXPIRED_MESSAGE =
  "Your session has expired. Please log in again.";

export const SESSION_VERIFY_MESSAGE =
  "We could not verify your session. Please refresh and try again.";

// True session / token failures: token absent, expired, or explicitly signed-out.
const SESSION_EXPIRED_MARKER =
  /\bunauthenticated\b|not authenticated|please sign in|please log ?in|sign in to continue|session (?:has )?expired|authentication expired/i;

// Identity-lookup failures: token present but backend could not match a user record.
// Distinct from session expiry — the user IS authenticated but the lookup failed.
const AUTH_REQUIRED_MARKER = /\bauthentication required\b/i;

// Combined marker used by isAuthSessionError (retry logic, etc.)
const AUTH_SESSION_ERROR_MARKER = new RegExp(
  `${SESSION_EXPIRED_MARKER.source}|${AUTH_REQUIRED_MARKER.source}`,
  "i",
);

export function isAuthSessionError(error: unknown): boolean {
  return AUTH_SESSION_ERROR_MARKER.test(getRawErrorMessage(error));
}

const TECHNICAL_ERROR_MARKER =
  /\[CONVEX|\[Request ID:|Called by client|Server Error|Uncaught (?:ConvexError|Error)|at handler\b|\s+at\s+(?:async\s+)?[^\s(]+\s*\(/i;

const KNOWN_PAYMENT_ERROR_MARKER =
  /ACCOUNT DOES N[O']?T? EXIST|ACCOUNT DOES NO EXIST|PAYMENT METHOD NOT ENABLED/i;

function getRawErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;

  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return String((error as { message: string }).message);
  }

  if (error && typeof error === "object") return "";
  return error == null ? "" : String(error);
}

function cleanErrorTransportNoise(message: string): string {
  return message
    .replace(/\[CONVEX[^\]]*\]\s*/gi, "")
    .replace(/\[Request ID:[^\]]*\]\s*/gi, "")
    .replace(/\bServer Error\b/gi, "")
    .replace(/\bUncaught (?:ConvexError|Error):\s*/gi, "")
    .replace(/\bat handler\s*\([^)]*\)/gi, "")
    // Convex development errors can append server stack frames to an otherwise
    // useful message. Never render implementation paths/function names to users.
    .replace(/\s+at\s+(?:async\s+)?[^\s(]+(?:\s+\[[^\]]+\])?\s*\([^)]*\)/gi, "")
    .replace(/\s+at\s+(?:async\s+)?(?:\.\.\/|\/)[^\s]+/gi, "")
    .split("Called by client")[0]
    .trim()
    .replace(/\s+/g, " ");
}

export function cleanConvexErrorMessage(
  error: unknown,
  fallback = DEFAULT_USER_FACING_ERROR,
): string {
  return cleanErrorTransportNoise(getRawErrorMessage(error)) || fallback;
}

export function getUserFacingErrorMessage(
  error: unknown,
  fallback = DEFAULT_USER_FACING_ERROR,
): string {
  const raw = getRawErrorMessage(error);

  if (SESSION_EXPIRED_MARKER.test(raw)) {
    return SESSION_EXPIRED_MESSAGE;
  }
  if (AUTH_REQUIRED_MARKER.test(raw)) {
    return SESSION_VERIFY_MESSAGE;
  }

  if (/slot is no longer available|selected slot is no longer available/i.test(raw)) {
    return SLOT_ALREADY_FILLED_PAYMENT_MESSAGE;
  }

  if (/one or more players already have a matchroom or booking request scheduled at this time/i.test(raw)) {
    return "You already have another matchroom or booking at this time. Choose a different time.";
  }

  if (/PAYMENT METHOD NOT ENABLED/i.test(raw)) {
    return "Direct Easypaisa payments have been retired. Use MatchHai Wallet or an available PayFast checkout.";
  }

  if (/\bSYSTEM ERROR\b|\bresponse(?:\s+)?code\s*[:=]?\s*0001\b/i.test(raw)) {
    return "Direct Easypaisa payments have been retired. Use MatchHai Wallet or an available PayFast checkout.";
  }

  if (/ACCOUNT DOES N[O']?T? EXIST|ACCOUNT DOES NO EXIST/i.test(raw)) {
    return "Direct Easypaisa payments have been retired. Use MatchHai Wallet or an available PayFast checkout.";
  }

  return cleanConvexErrorMessage(raw, fallback);
}

export function sanitizeToastMessage(message: string): string {
  const raw = getRawErrorMessage(message);
  if (!raw.trim()) return DEFAULT_USER_FACING_ERROR;

  if (
    !TECHNICAL_ERROR_MARKER.test(raw) &&
    !KNOWN_PAYMENT_ERROR_MARKER.test(raw)
  ) {
    return raw;
  }

  return getUserFacingErrorMessage(raw);
}
