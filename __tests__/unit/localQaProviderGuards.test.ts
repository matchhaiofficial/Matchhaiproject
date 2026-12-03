jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "storeClient" },
  ExecutionEnvironment: { StoreClient: "storeClient" },
}));

jest.mock("@react-native-firebase/messaging", () => {
  throw new Error("Firebase messaging should not load in local QA");
});

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));

jest.mock("../../src/lib/convex", () => ({ convex: { mutation: jest.fn() } }));

jest.mock("posthog-react-native", () => ({
  __esModule: true,
  default: jest.fn(),
  PostHogProvider: jest.fn(),
}));

jest.mock("../../src/lib/monitoring/sentryAdapter", () => ({
  createSentryAdapter: jest.fn(() => null),
}));

import React from "react";

describe("local QA provider boundary", () => {
  const originalEnvironment = process.env.EXPO_PUBLIC_ENV;
  const originalPostHogToken = process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const originalSentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.EXPO_PUBLIC_ENV;
    } else {
      process.env.EXPO_PUBLIC_ENV = originalEnvironment;
    }
    if (originalPostHogToken === undefined) {
      delete process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN;
    } else {
      process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN = originalPostHogToken;
    }
    if (originalSentryDsn === undefined) {
      delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    } else {
      process.env.EXPO_PUBLIC_SENTRY_DSN = originalSentryDsn;
    }
    jest.restoreAllMocks();
    jest.resetModules();
  });

  it("recognizes the local environment and Expo Go runtime", () => {
    process.env.EXPO_PUBLIC_ENV = " LOCAL ";
    const { isLocalQaEnvironment, isExpoGoRuntime } = require("../../src/lib/runtime/localQa");

    expect(isLocalQaEnvironment()).toBe(true);
    expect(isExpoGoRuntime()).toBe(true);
  });

  it("does not load Firebase messaging in local QA", async () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    const { loadFirebaseMessaging } = require("../../src/services/firebaseMessaging");

    await expect(loadFirebaseMessaging()).resolves.toBeNull();
  });

  it("does not construct or send analytics to PostHog in local QA", () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN = "phc_validTestToken";
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const posthogModule = require("../../src/lib/analytics/posthog");
    const PostHog = require("posthog-react-native").default;

    expect(posthogModule.isPostHogConfigured).toBe(false);
    posthogModule.captureAnalyticsEvent("test_event");
    posthogModule.identifyAnalyticsUser("j57abc123def456ghi789");
    expect(PostHog).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("keeps the analytics provider out of the local QA tree even when configured", () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    const getPostHogClient = jest.fn(() => ({ capture: jest.fn() }));
    jest.doMock("../../src/lib/analytics/posthog", () => ({
      isPostHogConfigured: true,
      getPostHogClient,
    }));
    const AnalyticsProvider = require("../../src/providers/AnalyticsProvider").default;
    const children = React.createElement("span");

    expect(AnalyticsProvider({ children })).toBe(children);
    expect(getPostHogClient).not.toHaveBeenCalled();
    jest.dontMock("../../src/lib/analytics/posthog");
  });

  it("does not initialize Sentry in local QA even with a configured DSN", () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    process.env.EXPO_PUBLIC_SENTRY_DSN = "https://example.invalid/1";
    const { createSentryAdapter } = require("../../src/lib/monitoring/sentryAdapter");
    const monitoring = require("../../src/lib/monitoring");

    monitoring.initMonitoring();
    expect(createSentryAdapter).not.toHaveBeenCalled();
  });

  it("skips local push registration before storage or Convex access", async () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    const AsyncStorage = require("@react-native-async-storage/async-storage").default;
    const { convex } = require("../../src/lib/convex");
    const { syncPushRegistration } = require("../../src/services/pushRegistration");

    await expect(syncPushRegistration({ userId: "local-user" })).resolves.toMatchObject({
      ok: true,
      skipped: "disabled",
      retryable: false,
    });
    expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    expect(convex.mutation).not.toHaveBeenCalled();
  });
});
