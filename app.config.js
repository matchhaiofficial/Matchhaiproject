const QA_PACKAGE = "com.ovaisto.matchhai.qa";
const FOUNDER_PRODUCTION_QA_PACKAGE = "com.ovaisto.matchhai.founderqa";

module.exports = ({ config }) => {
  const appVariant = process.env.MATCHHAI_APP_VARIANT;
  if (appVariant !== "qa" && appVariant !== "qa-production") return config;

  const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL || "";
  const deployment = process.env.CONVEX_DEPLOYMENT || "";
  const convexSiteUrl = process.env.EXPO_PUBLIC_CONVEX_SITE_URL || "";
  const isDevelopmentDeployment = appVariant === "qa" && /^dev:[A-Za-z0-9_-]+$/.test(deployment);
  const isFounderProductionDeployment = appVariant === "qa-production" && deployment === "prod:graceful-ant-859";
  let cloudHost = "";
  let siteHost = "";
  try {
    cloudHost = new URL(convexUrl).hostname;
    siteHost = new URL(convexSiteUrl).hostname;
  } catch {
    throw new Error("The Matchhai QA app variant requires valid development Convex URLs.");
  }
  const isMatchingDevelopmentHost = cloudHost.endsWith(".convex.cloud")
    && siteHost.endsWith(".convex.site")
    && cloudHost.slice(0, -".convex.cloud".length) === siteHost.slice(0, -".convex.site".length);
  const isMatchingFounderProductionHost = cloudHost === "graceful-ant-859.convex.cloud"
    && siteHost === "graceful-ant-859.convex.site";
  if (!(isDevelopmentDeployment && isMatchingDevelopmentHost)
      && !(isFounderProductionDeployment && isMatchingFounderProductionHost)) {
    throw new Error("The Matchhai QA app variant requires its explicitly assigned Convex deployment.");
  }
  const requiredPublicEnvironment = appVariant === "qa-production" ? "production" : "development";
  if (process.env.EXPO_PUBLIC_ENV !== requiredPublicEnvironment) {
    throw new Error(`The Matchhai ${appVariant} app variant requires EXPO_PUBLIC_ENV=${requiredPublicEnvironment}.`);
  }
  if (
    process.env.EXPO_PUBLIC_PAYFAST_DOMAIN_CHECKOUT_ENABLED === "1" ||
    process.env.EXPO_PUBLIC_PAYFAST_SANDBOX_UI_ENABLED === "1"
  ) {
    throw new Error("PayFast checkout controls must remain disabled in the Matchhai QA app variant.");
  }

  const plugins = (config.plugins || []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== "@react-native-firebase/app" && name !== "@react-native-firebase/messaging";
  });

  return {
    ...config,
    name: appVariant === "qa-production" ? "Matchhai Founder QA" : "Matchhai QA",
    scheme: "matchhai-qa",
    android: {
      ...config.android,
      package: appVariant === "qa-production" ? FOUNDER_PRODUCTION_QA_PACKAGE : QA_PACKAGE,
      ...(appVariant === "qa-production" ? { versionCode: 2 } : {}),
      googleServicesFile: undefined,
      edgeToEdgeEnabled: true,
      intentFilters: [
        ...(config.android?.intentFilters || []),
        { action: "VIEW", autoVerify: true, data: [{ scheme: "https", host: siteHost, pathPrefix: "/payments/payfast-return" }], category: ["BROWSABLE", "DEFAULT"] },
      ],
    },
    ios: {
      ...config.ios,
      bundleIdentifier: appVariant === "qa-production" ? FOUNDER_PRODUCTION_QA_PACKAGE : QA_PACKAGE,
      googleServicesFile: undefined,
      associatedDomains: [...new Set([...(config.ios?.associatedDomains || []), `applinks:${siteHost}`])],
    },
    plugins,
    extra: {
      ...config.extra,
      appVariant,
    },
  };
};
