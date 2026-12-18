export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || "admin@matchhai.com";

export const SUPPORT_RESPONSE_SLA = "Support usually responds within 24-48 hours.";

export const SUPPORT_AI_ENDPOINT = process.env.EXPO_PUBLIC_SUPPORT_AI_ENDPOINT || "https://matchhai-support-ai.matchhaiofficial.workers.dev/";

// Keep third-party support processing opt-in for each build environment.
export const SUPPORT_AI_ENABLED = process.env.EXPO_PUBLIC_SUPPORT_AI_ENABLED === "1";

