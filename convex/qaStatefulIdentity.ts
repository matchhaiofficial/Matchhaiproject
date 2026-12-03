import { query } from "./_generated/server";
import { v } from "convex/values";

export const STATEFUL_QA_DEPLOYMENT_ID = "matchhai-stateful-e2e-2026-12-02";

export const getEnvironment = query({
  args: {},
  returns: v.object({
    deploymentId: v.literal(STATEFUL_QA_DEPLOYMENT_ID),
    environment: v.literal("disposable-local"),
    sitePort: v.literal(3221),
  }),
  handler: async () => {
    const deploymentId = String(process.env.MATCHHAI_QA_DEPLOYMENT_ID || "").trim();
    const environment = String(process.env.MATCHHAI_ENV || "").trim().toLowerCase();
    const siteUrl = String(process.env.CONVEX_SITE_URL || "").trim();
    let parsedSiteUrl: URL;
    try {
      parsedSiteUrl = new URL(siteUrl);
    } catch {
      throw new Error("Disposable QA identity is unavailable: local site URL is not configured.");
    }

    if (
      deploymentId !== STATEFUL_QA_DEPLOYMENT_ID
      || environment !== "local"
      || parsedSiteUrl.protocol !== "http:"
      || !["127.0.0.1", "localhost"].includes(parsedSiteUrl.hostname)
      || parsedSiteUrl.port !== "3221"
    ) {
      throw new Error("Stateful QA requires the isolated local deployment and its dedicated site port.");
    }

    return {
      deploymentId: STATEFUL_QA_DEPLOYMENT_ID as typeof STATEFUL_QA_DEPLOYMENT_ID,
      environment: "disposable-local" as const,
      sitePort: 3221 as const,
    };
  },
});
