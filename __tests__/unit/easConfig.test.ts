import fs from "node:fs";
import path from "node:path";

type AppConfig = {
  expo: {
    owner?: string;
    ios?: { bundleIdentifier?: string };
    android?: { package?: string; versionCode?: number; googleServicesFile?: string };
    extra?: { eas?: { projectId?: string } };
    updates?: unknown;
  };
};

type EasConfig = {
  build?: Record<string, {
    environment?: string;
    distribution?: string;
    developmentClient?: boolean;
    channel?: unknown;
    autoIncrement?: boolean;
    env?: Record<string, string>;
    android?: { buildType?: string };
  }>;
  submit?: Record<string, unknown>;
};

const readJson = <T>(fileName: string): T =>
  JSON.parse(fs.readFileSync(path.join(process.cwd(), fileName), "utf8")) as T;

describe("EAS project and release configuration", () => {
  const app = readJson<AppConfig>("app.json");
  const eas = readJson<EasConfig>("eas.json");

  it("links the app to the shared MatchHai EAS project and keeps store identifiers stable", () => {
    expect(app.expo.owner).toBe("matchhai");
    expect(app.expo.extra?.eas?.projectId).toBe("cc63aac8-7e68-4dbc-9e95-c59e145fb7b4");
    expect(app.expo.ios?.bundleIdentifier).toBe("com.ovaisto.matchhai");
    expect(app.expo.android?.package).toBe("com.ovaisto.matchhai");
  });

  it("keeps production isolated while remote QA uses an internal Android APK", () => {
    expect(Object.keys(eas.build || {})).toEqual(["preview", "qa", "founder-production-qa", "production"]);
    expect(eas.build?.preview?.environment).toBe("preview");
    expect(eas.build?.preview?.distribution).toBe("internal");
    expect(eas.build?.preview?.android?.buildType).toBe("apk");
    expect(eas.build?.preview?.env?.EXPO_PUBLIC_ENV).toBe("development");
    expect(eas.build?.production?.environment).toBe("production");
    expect(eas.build?.["founder-production-qa"]?.environment).toBe("production");
    expect(eas.build?.["founder-production-qa"]?.distribution).toBe("internal");
    expect(eas.build?.["founder-production-qa"]?.android?.buildType).toBe("apk");
    expect(eas.build?.["founder-production-qa"]?.env?.MATCHHAI_APP_VARIANT).toBe("qa-production");
    expect(eas.build?.["founder-production-qa"]?.developmentClient).toBe(false);
    expect(eas.build?.["founder-production-qa"]?.autoIncrement).toBe(true);
    expect(eas.build?.["founder-production-qa"]?.env?.EXPO_PUBLIC_ENV).toBe("production");
    expect(eas.build?.["founder-production-qa"]?.env?.EXPO_PUBLIC_CONVEX_URL).toBe("https://graceful-ant-859.convex.cloud");
    expect(eas.build?.["founder-production-qa"]?.env?.EXPO_PUBLIC_APP_SCHEME).toBe("matchhai-qa");
    expect(eas.build?.["founder-production-qa"]?.env).not.toHaveProperty("SENTRY_DISABLE_AUTO_UPLOAD");
    expect(eas.submit?.production).toEqual({});
  });

  it("keeps Founder QA on its own package and uses EAS remote version incrementing", () => {
    const qaEnv = eas.build?.["founder-production-qa"]?.env || {};
    const keys = [...new Set([...Object.keys(qaEnv), "CONVEX_DEPLOYMENT", "EXPO_PUBLIC_CONVEX_URL", "EXPO_PUBLIC_CONVEX_SITE_URL", "EXPO_PUBLIC_CONVEX_DEPLOYMENT_CLASS"])];
    const previous = new Map(keys.map((key) => [key, process.env[key]]));
    try {
      Object.assign(process.env, qaEnv);
      process.env.CONVEX_DEPLOYMENT = "prod:graceful-ant-859";
      process.env.EXPO_PUBLIC_CONVEX_URL = "https://graceful-ant-859.convex.cloud";
      process.env.EXPO_PUBLIC_CONVEX_SITE_URL = "https://graceful-ant-859.convex.site";
      process.env.EXPO_PUBLIC_CONVEX_DEPLOYMENT_CLASS = "production";
      const resolveConfig = require(path.join(process.cwd(), "app.config.js")) as (input: { config: AppConfig["expo"] }) => AppConfig["expo"];
      const resolved = resolveConfig({ config: app.expo });
      expect(resolved.android?.package).toBe("com.ovaisto.matchhai.founderqa");
      expect(resolved.android?.versionCode).toBeUndefined();
      expect(resolved.android?.googleServicesFile).toBeUndefined();
      expect(resolved.ios?.bundleIdentifier).toBe("com.ovaisto.matchhai.founderqa");
    } finally {
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("does not commit stale or placeholder Convex values to EAS", () => {
    const serialized = fs.readFileSync(path.join(process.cwd(), "eas.json"), "utf8");
    expect(serialized).not.toMatch(/acrobatic-bison-271|nautical-ibex-721|REPLACE_WITH_/);
    expect(eas.build?.production?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_URL");
    expect(eas.build?.production?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_SITE_URL");
    expect(eas.build?.production?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_DEPLOYMENT_CLASS");
    expect(eas.build?.production?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_ALLOWED_URLS");
    expect(eas.build?.preview?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_URL");
    expect(eas.build?.preview?.env).not.toHaveProperty("EXPO_PUBLIC_CONVEX_SITE_URL");
  });

  it("does not opt the app into Expo Updates or an update channel", () => {
    expect(app.expo.updates).toBeUndefined();
    expect(eas.build?.production?.channel).toBeUndefined();
  });
});
