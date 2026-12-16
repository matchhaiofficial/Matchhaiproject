export const FEATURE_READINESS = {
  payments: {
    wallet: {
      enabled: true,
      label: "MatchHai Wallet",
    },
    easypaisa: {
      enabled: false,
      label: "PayFast",
      description:
        "Pay through PayFast checkout when it is enabled for this environment.",
      unavailableMessage:
        "PayFast checkout is not enabled in this environment.",
    },
    card: {
      enabled: false,
      label: "Direct Card Entry",
      unavailableMessage:
        "Direct in-app card entry is not available. Use an enabled PayFast method instead.",
      statusText: "Use PayFast",
      rolloutNote:
        "MatchHai Wallet and enabled PayFast checkout methods are available.",
      walletOnlyInfo:
        "Use MatchHai Wallet for instant payments or an enabled PayFast checkout method.",
    },
  },
} as const;

export function getUnavailablePaymentMessage(method: "wallet" | "card") {
  if (method === "card") {
    return FEATURE_READINESS.payments.card.unavailableMessage;
  }

  return "This payment method is not available.";
}
