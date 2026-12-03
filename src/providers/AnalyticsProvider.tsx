import type { PropsWithChildren } from "react";

import { getPostHogClient, isPostHogConfigured } from "../lib/analytics/posthog";
import { isLocalQaEnvironment } from "../lib/runtime/localQa";

export default function AnalyticsProvider({ children }: PropsWithChildren) {
  if (isLocalQaEnvironment() || !isPostHogConfigured) return children;

  const PostHogProvider = require("posthog-react-native").PostHogProvider;
  const posthog = getPostHogClient();
  if (!posthog) return children;

  return (
    <PostHogProvider client={posthog} debug={__DEV__} autocapture={{ captureScreens: false, captureTouches: false }}>
      {children}
    </PostHogProvider>
  );
}
