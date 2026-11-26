declare const process: {
  env: Record<string, string | undefined>;
};

export function getRuntimeEnv(name: string): string | undefined {
  return process.env[name];
}

export function isRuntimeFlagEnabled(name: string): boolean {
  return getRuntimeEnv(name) === "1";
}

export function assertSyntheticDataResetAllowed(target?: "dev" | "prod"): void {
  const environment = String(getRuntimeEnv("MATCHHAI_ENV") || "").trim().toLowerCase();
  const deployment = String(getRuntimeEnv("CONVEX_DEPLOYMENT") || "").trim();
  if (target === "prod" || ["prod", "production"].includes(environment) || /^prod:/i.test(deployment)) {
    throw new Error("Production financial history cannot be erased by reset tools.");
  }
  if (!["test", "local", "dev", "development"].includes(environment)
    || !/^dev:[A-Za-z0-9_-]+$/.test(deployment)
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
