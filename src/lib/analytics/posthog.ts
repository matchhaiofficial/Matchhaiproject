import { AnalyticsProperties, isOpaqueAnalyticsUserId, sanitizeAnalyticsProperties } from "./privacy";
import { isLocalQaEnvironment } from "../runtime/localQa";

const PROJECT_TOKEN = (process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN || "").trim();
const HOST = (process.env.EXPO_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").trim();
const ENVIRONMENT = (process.env.EXPO_PUBLIC_ENV || (__DEV__ ? "development" : "production")).trim();

export const isPostHogConfigured = !isLocalQaEnvironment() && /^phc_[A-Za-z0-9]+$/.test(PROJECT_TOKEN);

type PostHogClient = {
  capture(event: string, properties: Record<string, unknown>): void;
  identify(userId: string, properties?: Record<string, unknown>): void;
  reset(): void;
  screen(route: string, properties: Record<string, unknown>): void;
};

let posthogClient: PostHogClient | null = null;

export function getPostHogClient(): PostHogClient | null {
  if (!isPostHogConfigured) return null;
  if (posthogClient) return posthogClient;

  try {
    const PostHog = require("posthog-react-native").default;
    posthogClient = new PostHog(PROJECT_TOKEN, {
      host: HOST,
      disabled: false,
      captureAppLifecycleEvents: true,
      disableGeoip: true,
      enableSessionReplay: false,
      preloadFeatureFlags: false,
      sendFeatureFlagEvent: false,
      disableRemoteFeatureFlags: true,
      flushAt: 20,
      flushInterval: 10_000,
      maxBatchSize: 100,
      maxQueueSize: 1_000,
      requestTimeout: 8_000,
      fetchRetryCount: 2,
      fetchRetryDelay: 1_000,
    });
    return posthogClient;
  } catch {
    return null;
  }
}

if (__DEV__ && !isPostHogConfigured && !isLocalQaEnvironment()) {
  console.warn(
    "EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
  );
}

export function captureAnalyticsEvent(event: string, properties?: AnalyticsProperties): void {
  if (!isPostHogConfigured) return;
  try {
    getPostHogClient()?.capture(event, {
      ...sanitizeAnalyticsProperties(properties),
      environment: ENVIRONMENT,
    });
  } catch {
    // Analytics must never affect a product flow.
  }
}

export function identifyAnalyticsUser(userId: unknown, properties?: AnalyticsProperties): void {
  if (!isPostHogConfigured || !isOpaqueAnalyticsUserId(userId)) return;
  try {
    getPostHogClient()?.identify(userId, sanitizeAnalyticsProperties(properties));
  } catch {
    // Identity telemetry is best-effort and must not affect authentication.
  }
}

export function resetAnalyticsIdentity(): void {
  if (!isPostHogConfigured) return;
  try {
    getPostHogClient()?.reset();
  } catch {
    // Logout must still complete if analytics storage is unavailable.
  }
}

export function captureAnalyticsScreen(route: string): void {
  if (!isPostHogConfigured) return;
  const safeRoute = route.replace(/[^A-Za-z0-9_/[\]().-]/g, "").slice(0, 120);
  if (!safeRoute) return;
  try {
    getPostHogClient()?.screen(safeRoute, { route: safeRoute, environment: ENVIRONMENT });
  } catch {
    // Navigation must never depend on analytics.
  }
}
