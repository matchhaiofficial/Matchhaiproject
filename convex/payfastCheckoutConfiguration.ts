/** Server-only first-party browser destination selection. Never accept a URL from a client or grant. */
export type PayFastCheckoutDeploymentEnvironment = "sandbox" | "production";

export type PayFastCheckoutConfiguration = {
  environment: PayFastCheckoutDeploymentEnvironment;
  callbackOrigin: string;
  postTransactionUrl: string;
};

export const PAYFAST_SANDBOX_POST_TRANSACTION_URL =
  "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction";
export const PAYFAST_PRODUCTION_POST_TRANSACTION_URL =
  "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction";

function validatedProductionPostTransactionUrl(value: string | undefined): string | null {
  if (!value || value !== value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== `https://${url.host}`
      || url.hostname !== "ipg1.apps.net.pk" || url.port || url.username || url.password
      || url.search || url.hash || url.pathname !== "/Ecommerce/api/Transaction/PostTransaction" || /[\u0000-\u0020\\]/.test(value)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function getPayFastCheckoutConfiguration(
  env: Record<string, string | undefined>,
): PayFastCheckoutConfiguration {
  const callbackOrigin = String(env.CONVEX_SITE_URL || "").trim();
  let callback: URL;
  try {
    callback = new URL(callbackOrigin);
  } catch {
    throw new Error("PayFast checkout callback origin is unavailable.");
  }
  if (callback.protocol !== "https:" || callback.origin !== callbackOrigin || callback.pathname !== "/"
    || callback.search || callback.hash || callback.username || callback.password
    || callbackOrigin.includes("ipguat.apps.net.pk") || callbackOrigin.includes("ipg1.apps.net.pk")) {
    throw new Error("PayFast checkout callback origin is invalid.");
  }

  if (env.PAYFAST_ENV === "production") {
    const productionDeployment = /^prod:[A-Za-z0-9_-]+$/i.test(String(env.CONVEX_DEPLOYMENT || "").trim());
    const productionRuntime = ["prod", "production"].includes(String(env.MATCHHAI_ENV || "").trim().toLowerCase());
    const gatesEnabled = env.PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED === "1"
      && env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED === "1"
      && env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED === "1"
      && env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED === "1";
    const configuredDestination = validatedProductionPostTransactionUrl(env.PAYFAST_PRODUCTION_POST_TRANSACTION_URL || PAYFAST_PRODUCTION_POST_TRANSACTION_URL);
    if (!productionDeployment || !productionRuntime || !gatesEnabled
      || callbackOrigin.includes("ardent-lynx-28")
      || !configuredDestination
      || !env.PAYFAST_PRODUCTION_MERCHANT_ID || !env.PAYFAST_PRODUCTION_SECURED_KEY
      || env.PAYFAST_SANDBOX_SECURED_KEY === env.PAYFAST_PRODUCTION_SECURED_KEY) {
      throw new Error("PayFast production checkout requires isolated production configuration and explicit authorization.");
    }
    return { environment: "production", callbackOrigin, postTransactionUrl: configuredDestination };
  }

  const developmentRuntime = ["dev", "development", "local", "test"].includes(String(env.MATCHHAI_ENV || "").trim().toLowerCase());
  if (!developmentRuntime || env.PAYFAST_ENV === "production"
    || callbackOrigin !== "https://ardent-lynx-28.convex.site"
    || env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED === "1") {
    throw new Error("PayFast sandbox checkout is restricted to the authorized staging deployment.");
  }
  return { environment: "sandbox", callbackOrigin, postTransactionUrl: PAYFAST_SANDBOX_POST_TRANSACTION_URL };
}
