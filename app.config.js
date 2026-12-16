const QA_PACKAGE = "com.ovaisto.matchhai.qa";

module.exports = ({ config }) => {
  if (process.env.MATCHHAI_APP_VARIANT !== "qa") return config;

  const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL || "";
  const deployment = process.env.CONVEX_DEPLOYMENT || "";
  const convexSiteUrl = process.env.EXPO_PUBLIC_CONVEX_SITE_URL || "";
  const isDevelopmentDeployment = /^dev:[A-Za-z0-9_-]+$/.test(deployment);
  let cloudHost = "";
  let siteHost = "";
  try {
    cloudHost = new URL(convexUrl).hostname;
    siteHost = new URL(convexSiteUrl).hostname;
  } catch {
    throw new Error("The Matchhai QA app variant requires valid development Convex URLs.");
  }
  if (
    !isDevelopmentDeployment ||
    !cloudHost.endsWith(".convex.cloud") ||
    !siteHost.endsWith(".convex.site") ||
    cloudHost.slice(0, -".convex.cloud".length) !== siteHost.slice(0, -".convex.site".length)
  ) {
    throw new Error("The Matchhai QA app variant requires a matching Convex development deployment.");
  }
  if (process.env.EXPO_PUBLIC_ENV !== "development") {
    throw new Error("The Matchhai QA app variant requires EXPO_PUBLIC_ENV=development.");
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
    name: "Matchhai QA",
    scheme: "matchhai-qa",
    android: {
      ...config.android,
      package: QA_PACKAGE,
      googleServicesFile: undefined,
      edgeToEdgeEnabled: true,
      intentFilters: [
        ...(config.android?.intentFilters || []),
        { action: "VIEW", autoVerify: true, data: [{ scheme: "https", host: siteHost, pathPrefix: "/payments/payfast-return" }], category: ["BROWSABLE", "DEFAULT"] },
      ],
    },
    ios: {
      ...config.ios,
      bundleIdentifier: QA_PACKAGE,
      googleServicesFile: undefined,
      associatedDomains: [...new Set([...(config.ios?.associatedDomains || []), `applinks:${siteHost}`])],
    },
    plugins,
    extra: {
      ...config.extra,
      appVariant: "qa",
    },
  };
};
