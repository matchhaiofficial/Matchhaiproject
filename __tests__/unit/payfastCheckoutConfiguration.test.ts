import {
  getPayFastCheckoutConfiguration,
  PAYFAST_SANDBOX_POST_TRANSACTION_URL,
} from "../../convex/payfastCheckoutConfiguration";

const staging = {
  MATCHHAI_ENV: "development",
  CONVEX_DEPLOYMENT: "dev:ardent-lynx-28",
  CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site",
  PAYFAST_ENV: "sandbox",
  PAYFAST_SANDBOX_MERCHANT_ID: "102",
};

const production = {
  MATCHHAI_ENV: "production",
  CONVEX_DEPLOYMENT: "prod:matchhai",
  CONVEX_SITE_URL: "https://matchhai.com",
  PAYFAST_ENV: "production",
  PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1",
  PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
  PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1",
  PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1",
  PAYFAST_SANDBOX_MERCHANT_ID: "102",
  PAYFAST_PRODUCTION_MERCHANT_ID: "795495",
  PAYFAST_SANDBOX_SECURED_KEY: "sandbox-only-secret",
  PAYFAST_PRODUCTION_SECURED_KEY: "production-only-secret",
  PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
};

describe("server-controlled PayFast Hosted Checkout destinations", () => {
  test("staging resolves only to UAT and its first-party callback origin", () => {
    expect(getPayFastCheckoutConfiguration(staging)).toEqual({
      environment: "sandbox",
      callbackOrigin: "https://ardent-lynx-28.convex.site",
      postTransactionUrl: PAYFAST_SANDBOX_POST_TRANSACTION_URL,
    });
  });

  test("production resolves only with explicit gates, isolated credentials and production callback", () => {
    expect(getPayFastCheckoutConfiguration(production)).toEqual({
      environment: "production",
      callbackOrigin: "https://matchhai.com",
      postTransactionUrl: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
    });
  });

  test.each([
    { ...production, PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "0" },
    { ...production, CONVEX_DEPLOYMENT: "dev:ardent-lynx-28" },
    { ...production, CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site" },
    { ...production, PAYFAST_PRODUCTION_SECURED_KEY: "sandbox-only-secret" },
    { ...production, PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://evil.example/checkout" },
    { ...production, PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://ipg1.apps.net.pk/checkout?redirect=https://evil.example" },
    { ...production, PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "http://ipg1.apps.net.pk/checkout" },
  ])("fails closed on mixed, incomplete, or unapproved production configuration", (env) => {
    expect(() => getPayFastCheckoutConfiguration(env)).toThrow();
  });

  test("staging cannot be switched to a production destination through environment drift", () => {
    expect(() => getPayFastCheckoutConfiguration({
      ...staging,
      PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1",
      PAYFAST_PRODUCTION_POST_TRANSACTION_URL: "https://ipg1.apps.net.pk/configured/checkout-action",
    })).toThrow(/staging deployment/i);
  });
});
