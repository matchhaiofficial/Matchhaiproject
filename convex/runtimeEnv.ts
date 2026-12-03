declare const process: {
  env: Record<string, string | undefined>;
};

export function getRuntimeEnv(name: string): string | undefined {
  return process.env[name];
}

export function isRuntimeFlagEnabled(name: string): boolean {
  return getRuntimeEnv(name) === "1";
}

const STATEFUL_QA_DEPLOYMENT_ID = "matchhai-stateful-e2e-2026-12-02";
const STATEFUL_QA_CONVEX_DEPLOYMENT = "anonymous:anonymous-qa-stateful-disposable";

export function isIsolatedStatefulQaDeployment(env: Record<string, string | undefined>): boolean {
  if (
    String(env.MATCHHAI_QA_DEPLOYMENT_ID || "").trim() !== STATEFUL_QA_DEPLOYMENT_ID
    || String(env.MATCHHAI_ENV || "").trim().toLowerCase() !== "local"
    || String(env.CONVEX_DEPLOYMENT || "").trim() !== STATEFUL_QA_CONVEX_DEPLOYMENT
  ) {
    return false;
  }

  try {
    const siteUrl = new URL(String(env.CONVEX_SITE_URL || "").trim());
    return siteUrl.protocol === "http:"
      && (siteUrl.hostname === "127.0.0.1" || siteUrl.hostname === "localhost")
      && siteUrl.port === "3221"
      && !siteUrl.username
      && !siteUrl.password
      && !siteUrl.search
      && !siteUrl.hash
      && (siteUrl.pathname === "" || siteUrl.pathname === "/");
  } catch {
    return false;
  }
}

export function assertSyntheticDataResetAllowed(target?: "dev" | "prod"): void {
  const environment = String(getRuntimeEnv("MATCHHAI_ENV") || "").trim().toLowerCase();
  const deployment = String(getRuntimeEnv("CONVEX_DEPLOYMENT") || "").trim();
  const isIsolatedDevelopmentDeployment = /^dev:[A-Za-z0-9_-]+$/.test(deployment)
    || isIsolatedStatefulQaDeployment(process.env);
  if (target === "prod" || ["prod", "production"].includes(environment) || /^prod:/i.test(deployment)) {
    throw new Error("Production financial history cannot be erased by reset tools.");
  }
  if (!["test", "local", "dev", "development"].includes(environment)
    || !isIsolatedDevelopmentDeployment
    || !isRuntimeFlagEnabled("MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED")) {
    throw new Error("Destructive reset requires an explicit isolated synthetic development environment.");
  }
}

export function isMaintenanceJobEnabled(jobFlag: string): boolean {
  return (
    isRuntimeFlagEnabled("MATCHHAI_ENABLE_MAINTENANCE_CRONS") &&
    isRuntimeFlagEnabled(jobFlag)
  );
}
