// Display-only projections for legacy diagnostics. These values never authorize
// financial application or substitute for provider verification evidence.
export function safeProviderStatus(value: unknown): string | null {
  return typeof value === "string" && ["SUCCESS", "FAILED", "PENDING", "EXPIRED", "CANCELLED", "0000"].includes(value) ? value : null;
}

export function safePaymentMethod(value: unknown): string | null {
  return typeof value === "string" && ["MA", "OTC", "easypaisa", "wallet", "free"].includes(value) ? value : null;
}

export function safePaymentError(value: unknown): string | null {
  if (!value) return null;
  const codes = ["inquiry_unverified", "provider_amount_mismatch", "provider_order_reference_mismatch", "terminal_state_requires_provider_inquiry",
    "provider_financial_evidence_unverified", "provider_receipt_identity_conflict", "checkout_purpose_requires_review"];
  return typeof value === "string" && codes.includes(value) ? value : "payment_attention_required";
}

export function safeProviderDescription(value: unknown) {
  const text = safeProviderStatus(value);
  return { text, truncated: false };
}

export function safeDiagnosticTime(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function safeProviderContext(value: any) {
  return {
    flow: ["rest", "hosted"].includes(value?.flow) ? String(value.flow) : null,
    lastSyncAt: safeDiagnosticTime(value?.lastSyncAt),
    lastProviderStatus: safeProviderStatus(value?.lastProviderStatus),
  };
}

export function safeProviderAnomaly(value: any) {
  if (!value || !["provider_amount_mismatch", "provider_order_reference_mismatch"].includes(value.reason)) return null;
  return {
    reason: String(value.reason),
    source: ["initiate", "inquiry", "ipn", "hosted_finalize"].includes(value.source) ? String(value.source) : null,
    expectedOrderRefNum: typeof value.expectedOrderRefNum === "string" ? value.expectedOrderRefNum : null,
    providerOrderRef: typeof value.providerOrderRef === "string" ? value.providerOrderRef : null,
    expectedAmount: safeDiagnosticTime(value.expectedAmount), providerAmount: safeDiagnosticTime(value.providerAmount),
    detectedAt: safeDiagnosticTime(value.detectedAt),
  };
}
