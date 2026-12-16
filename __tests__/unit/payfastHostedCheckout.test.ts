import { createHash } from "crypto";
import {
  buildPayFastHostedCheckoutHtml,
  getPayFastCheckoutBrowserReturn,
  getPayFastNavigationDiagnostic,
  isAllowedPayFastCheckoutNavigation,
  type PayFastNavigationPolicy,
} from "../../src/features/payments/payfastHostedCheckout";

const validInput = {
  environment: "uat" as const,
  callbackOrigin: "https://matchhai.example",
  token: "server-token",
  merchantId: "14833",
  merchantName: "Matchhai",
  processCode: "00" as const,
  signature: "matchhai-checkout",
  version: "MATCHHAI-CART-0.1",
  transactionDescription: "Wallet top-up",
  basketId: "wallet:intent-1",
  amount: "150.00",
  orderDate: "2026-12-09 12:30:00",
  successUrl: "https://matchhai.example/payments/payfast/success",
  failureUrl: "https://matchhai.example/payments/payfast/failure",
  ipnOrigin: "https://api.matchhai.example",
  ipnUrl: "https://api.matchhai.example/payments/payfast/ipn",
  customerMobile: "03001234567",
  customerEmail: "player@example.test",
};

const validNavigationPolicy: PayFastNavigationPolicy = {
  environment: "uat",
  callbackOrigin: "https://matchhai.example",
  successUrl: "https://matchhai.example/payments/payfast/success",
  failureUrl: "https://matchhai.example/payments/payfast/failure",
  approvedIssuerOrigins: [],
};

describe("PayFast Hosted Checkout form preparation", () => {
  it("renders the documented UAT POST endpoint and core parameters without network access", () => {
    const html = buildPayFastHostedCheckoutHtml(validInput);
    const autoSubmitScript = 'document.getElementById("payfast-checkout").submit();';
    const autoSubmitHash = createHash("sha256").update(autoSubmitScript, "utf8").digest("base64");

    expect(html).toContain('action="https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction"');
    expect(html).toContain(`content="default-src 'none'; script-src 'sha256-${autoSubmitHash}'; form-action https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction; base-uri 'none'; object-src 'none'"`);
    expect(html).not.toContain("unsafe-inline");
    expect(html).toContain(`<script>${autoSubmitScript}</script>`);
    expect(html).toContain('name="TOKEN" value="server-token"');
    expect(html).toContain('name="MERCHANT_ID" value="14833"');
    expect(html).toContain('name="PROCCODE" value="00"');
    expect(html).toContain('name="BASKET_ID" value="wallet:intent-1"');
    expect(html).toContain('name="TXNAMT" value="150.00"');
    expect(html).toContain('name="CURRENCY_CODE" value="PKR"');
    expect(html).toContain('name="SIGNATURE" value="matchhai-checkout"');
    expect(html).toContain('name="VERSION" value="MATCHHAI-CART-0.1"');
    expect(html).toContain('name="TXNDESC" value="Wallet top-up"');
    expect(html).toContain('name="CUSTOMER_MOBILE_NO" value="03001234567"');
    expect(html).toContain('name="CUSTOMER_EMAIL_ADDRESS" value="player@example.test"');
    expect(html).toContain('name="STORE_ID" value=""');
    expect(html).toContain('name="BILL_NUMBER" value=""');
    expect(html).toContain('name="CUSTOMER_ID" value=""');
    expect(html).toContain('name="ADDITIONAL_VALUE" value="2026-12-09 12:30:00"');
    expect(html).toContain('name="RECURRING_TXN" value=""');
    expect(html).toContain('name="CHECKOUT_URL" value="https://api.matchhai.example/payments/payfast/ipn"');
    expect(html).toContain('name="TRAN_TYPE" value="ECOMM_PURCHASE"');
    expect(html).toContain('name="SUCCESS_URL" value="https://matchhai.example/payments/payfast/success"');
    expect(html).toContain('name="FAILURE_URL" value="https://matchhai.example/payments/payfast/failure"');
    expect(html).not.toContain("SECURED_KEY");
  });

  it("refuses to build production checkout HTML before OPEN-011 authorization", () => {
    expect(() => buildPayFastHostedCheckoutHtml(
      { ...validInput, environment: "production" } as any,
    )).toThrow(/limited to UAT/i);
  });

  it("escapes every dynamic value before placing it in an HTML attribute", () => {
    const html = buildPayFastHostedCheckoutHtml({
      ...validInput,
      merchantName: `A&B "<team>'`,
      token: `x&y"<z>'`,
      signature: `a&b"<c>'`,
      transactionDescription: `Wallet & "top-up" <test>'`,
    });

    expect(html).toContain('name="MERCHANT_NAME" value="A&amp;B &quot;&lt;team&gt;&#39;"');
    expect(html).toContain('name="TOKEN" value="x&amp;y&quot;&lt;z&gt;&#39;"');
    expect(html).toContain('name="SIGNATURE" value="a&amp;b&quot;&lt;c&gt;&#39;"');
    expect(html).toContain('name="TXNDESC" value="Wallet &amp; &quot;top-up&quot; &lt;test&gt;&#39;"');
  });

  it("always includes the required customer contact fields", () => {
    const html = buildPayFastHostedCheckoutHtml(validInput);
    expect(html).toContain('name="CUSTOMER_MOBILE_NO" value="03001234567"');
    expect(html).toContain('name="CUSTOMER_EMAIL_ADDRESS" value="player@example.test"');
    expect(html).not.toContain("SECURED_KEY");
  });

  it.each([
    ["HTTP callback origin", { callbackOrigin: "http://matchhai.example" }],
    ["HTTP IPN origin", { ipnOrigin: "http://api.matchhai.example" }],
    ["IPN origin with a path", { ipnOrigin: "https://api.matchhai.example/payments" }],
    ["empty callback userinfo", { callbackOrigin: "https://@matchhai.example" }],
    ["nonstandard callback port", { callbackOrigin: "https://matchhai.example:8443" }],
    ["empty return URL userinfo", { successUrl: "https://@matchhai.example/payments/payfast/success" }],
    ["external success URL", { successUrl: "https://attacker.example/collect" }],
    ["external IPN URL", { ipnUrl: "https://attacker.example/ipn" }],
    ["IPN URL using browser return origin", { ipnUrl: "https://matchhai.example/payments/payfast/ipn" }],
    ["success URL using backend origin", { successUrl: "https://api.matchhai.example/payments/payfast/success" }],
    ["embedded callback credentials", { failureUrl: "https://user:pass@matchhai.example/return" }],
    ["zero amount", { amount: "0.00" }],
    ["missing customer mobile", { customerMobile: "" }],
    ["missing customer email", { customerEmail: "" }],
    ["unsupported process code", { processCode: "99" as "00" }],
    ["missing signature", { signature: "" }],
    ["missing version", { version: "" }],
    ["missing transaction description", { transactionDescription: "" }],
    ["excess precision", { amount: "1.001" }],
    ["surrounding whitespace", { basketId: " wallet:1" }],
    ["oversized token", { token: "x".repeat(4097) }],
    ["oversized basket ID", { basketId: "x".repeat(129) }],
    ["oversized amount", { amount: "1".repeat(21) }],
    ["oversized customer email", { customerEmail: `${"x".repeat(243)}@example.test` }],
  ])("rejects unsafe or ambiguous input: %s", (_label, override) => {
    expect(() => buildPayFastHostedCheckoutHtml({ ...validInput, ...override })).toThrow();
  });

  it("fails closed when the environment is missing or unsupported", () => {
    expect(() => buildPayFastHostedCheckoutHtml({ ...validInput, environment: "" as "uat" })).toThrow(
      /limited to UAT/i,
    );
  });
});

describe("PayFast Hosted Checkout navigation policy", () => {
  it("returns safe classification metadata without recording URL queries or dynamic paths", () => {
    const diagnostic = getPayFastNavigationDiagnostic(
      "https://unknown.example/session/1234567890?TOKEN=do-not-log&customer=private#fragment",
      validNavigationPolicy,
    );

    expect(diagnostic).toMatchObject({
      scheme: "https",
      hostname: "unknown.example",
      pathname: "/[redacted]/[redacted]",
      classification: "unapproved_https_origin",
      allowed: false,
      rejectionReason: "origin_not_in_uat_allowlist",
    });
    expect(JSON.stringify(diagnostic)).not.toMatch(/do-not-log|private|1234567890|fragment/);
  });

  it("classifies the documented initial POST endpoint separately from other PayFast pages", () => {
    expect(getPayFastNavigationDiagnostic(
      "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction?TOKEN=private",
      validNavigationPolicy,
    )).toMatchObject({ classification: "payfast_post_endpoint", allowed: true, rejectionReason: null });
    expect(getPayFastNavigationDiagnostic(
      "https://ipguat.apps.net.pk/checkout/card",
      validNavigationPolicy,
    )).toMatchObject({ classification: "payfast_checkout_origin", allowed: true, rejectionReason: null });
  });

  it("allows the observed exact PayFast UAT checkout host and rejects sibling hosts", () => {
    expect(getPayFastNavigationDiagnostic(
      "https://ipguat2.apps.net.pk/",
      validNavigationPolicy,
    )).toMatchObject({
      hostname: "ipguat2.apps.net.pk",
      pathname: "/",
      classification: "payfast_checkout_origin",
      allowed: true,
      rejectionReason: null,
    });
    expect(isAllowedPayFastCheckoutNavigation("https://ipguat2.apps.net.pk/checkout", validNavigationPolicy)).toBe(true);
    expect(isAllowedPayFastCheckoutNavigation("https://ipguat3.apps.net.pk/", validNavigationPolicy)).toBe(false);
    expect(isAllowedPayFastCheckoutNavigation("https://ipguat2.apps.net.pk.attacker.test/", validNavigationPolicy)).toBe(false);
  });

  it("fails closed when a runtime policy requests production", () => {
    const productionPolicy = {
      ...validNavigationPolicy,
      environment: "production",
    } as unknown as PayFastNavigationPolicy;

    expect(isAllowedPayFastCheckoutNavigation(
      "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
      productionPolicy,
    )).toBe(false);
    expect(getPayFastCheckoutBrowserReturn(validInput.successUrl, productionPolicy)).toBeNull();
  });

  it("allows only the selected environment's documented checkout origin and configured return paths", () => {
    expect(isAllowedPayFastCheckoutNavigation(
      "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
      validNavigationPolicy,
    )).toBe(true);
    expect(isAllowedPayFastCheckoutNavigation(
      "https://matchhai.example/payments/payfast/success?basket=PF123",
      validNavigationPolicy,
    )).toBe(true);
    expect(isAllowedPayFastCheckoutNavigation(
      "https://matchhai.example/profile",
      validNavigationPolicy,
    )).toBe(false);
    expect(isAllowedPayFastCheckoutNavigation(
      "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
      validNavigationPolicy,
    )).toBe(false);
  });

  it("classifies exact configured browser returns as UI signals only", () => {
    expect(getPayFastCheckoutBrowserReturn(
      "https://matchhai.example/payments/payfast/success?status=success",
      validNavigationPolicy,
    )).toEqual({ kind: "browser_return_signal", reportedOutcome: "success", paymentVerified: false });
    expect(getPayFastCheckoutBrowserReturn(
      "https://matchhai.example/payments/payfast/failure",
      validNavigationPolicy,
    )).toEqual({ kind: "browser_return_signal", reportedOutcome: "failure", paymentVerified: false });
    expect(getPayFastCheckoutBrowserReturn("https://matchhai.example/payments/payfast/ipn", validNavigationPolicy)).toBeNull();
    expect(getPayFastCheckoutBrowserReturn("https://matchhai.example.evil/payments/payfast/success", validNavigationPolicy)).toBeNull();
  });

  it("allows only explicitly configured exact HTTPS issuer origins", () => {
    const policy = { ...validNavigationPolicy, approvedIssuerOrigins: ["https://issuer.example"] };
    expect(isAllowedPayFastCheckoutNavigation("https://issuer.example/authorize?state=opaque", policy)).toBe(true);
    expect(isAllowedPayFastCheckoutNavigation("https://issuer.example.attacker.test/authorize", policy)).toBe(false);
    expect(isAllowedPayFastCheckoutNavigation("https://sub.issuer.example/authorize", policy)).toBe(false);
  });

  it.each([
    "http://issuer.example/authorize",
    "javascript:alert(1)",
    "intent://issuer.example/authorize",
    "https://user:pass@issuer.example/authorize",
    "https://@issuer.example/authorize",
    "https://issuer.example:8443/authorize",
    `https://issuer.example/${"x".repeat(4100)}`,
  ])("rejects unsafe or unapproved navigation %s", (url) => {
    expect(isAllowedPayFastCheckoutNavigation(url, validNavigationPolicy)).toBe(false);
  });
});
