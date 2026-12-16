/** Explicit sandbox merchant allowlist; credentials never leave the server. */
export const PAYFAST_SANDBOX_MERCHANT_IDS = ["14833", "102"] as const;
export type PayFastSandboxMerchantId = typeof PAYFAST_SANDBOX_MERCHANT_IDS[number];

export function isPayFastSandboxMerchantId(value: unknown): value is PayFastSandboxMerchantId {
  return PAYFAST_SANDBOX_MERCHANT_IDS.includes(value as PayFastSandboxMerchantId);
}

export function configuredPayFastSandboxMerchantId(
  env: Record<string, string | undefined>,
): PayFastSandboxMerchantId | null {
  return isPayFastSandboxMerchantId(env.PAYFAST_SANDBOX_MERCHANT_ID)
    ? env.PAYFAST_SANDBOX_MERCHANT_ID : null;
}

/**
 * Legacy attempts predate the merchant snapshot and were created for the
 * assigned Matchhai account. All new attempts persist the explicit MID.
 */
export function payFastSandboxAttemptMerchantId(
  snapshot: string | undefined,
): PayFastSandboxMerchantId | null {
  if (snapshot === undefined) return "14833";
  return isPayFastSandboxMerchantId(snapshot) ? snapshot : null;
}

\n