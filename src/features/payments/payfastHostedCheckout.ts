export type PayFastCheckoutEnvironment = "uat";

export interface PayFastHostedCheckoutForm {
  environment: PayFastCheckoutEnvironment;
  /** Origin of the browser return URLs. */
  callbackOrigin: string;
  token: string;
  merchantId: string;
  merchantName: string;
  processCode: "00" | "000";
  signature: string;
  version: string;
  transactionDescription: string;
  basketId: string;
  amount: string;
  orderDate: string;
  /** Browser redirect after a reported successful outcome; never payment proof. */
  successUrl: string;
  /** Browser redirect after a reported failed outcome; never payment proof. */
  failureUrl: string;
  /** Exact backend origin serving the provider's IPN endpoint. */
  ipnOrigin: string;
  /** Backend notification destination sent in the provider's CHECKOUT_URL field. */
  ipnUrl: string;
  customerMobile: string;
  customerEmail: string;
}

export interface PayFastNavigationPolicy {
  environment: PayFastCheckoutEnvironment;
  callbackOrigin: string;
  successUrl: string;
  failureUrl: string;
  /** Exact HTTPS origins verified for the selected merchant and checkout route. */
  approvedIssuerOrigins: readonly string[];
}

export interface PayFastBrowserReturnSignal {
  kind: "browser_return_signal";
  reportedOutcome: "success" | "failure";
  paymentVerified: false;
}

export type PayFastNavigationClassification =
  | "browser_return"
  | "payfast_post_endpoint"
  | "payfast_checkout_origin"
  | "approved_issuer_origin"
  | "callback_origin"
  | "unapproved_https_origin"
  | "invalid_or_non_https_url"
  | "unsupported_environment";

export interface PayFastNavigationDiagnostic {
  event: "navigation" | "popup";
  scheme: string | null;
  hostname: string | null;
  /** Only known static route segments are retained. All other segments are redacted. */
  pathname: string | null;
  isTopFrame: boolean;
  classification: PayFastNavigationClassification;
  allowed: boolean;
  rejectionReason: string | null;
}

export const PAYFAST_UAT_POST_TRANSACTION_URL =
  "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction";
const CHECKOUT_URLS: Record<PayFastCheckoutEnvironment, string> = {
  uat: PAYFAST_UAT_POST_TRANSACTION_URL,
};
// The live UAT form POST redirects to this exact PayFast-hosted checkout origin.
// Keep this exact host scoped to UAT; do not trust the parent domain or siblings.
const PAYFAST_UAT_CHECKOUT_PAGE_ORIGINS = new Set(["https://ipguat2.apps.net.pk"]);
const AUTO_SUBMIT_SCRIPT = 'document.getElementById("payfast-checkout").submit();';
const AUTO_SUBMIT_SCRIPT_CSP_HASH = "sha256-ljGebY3j8Z0E/zhDuEP6ZyXUdss2l6JIhKX/2a2tNkA=";

const MAX_CHECKOUT_URL_LENGTH = 2048;
const MAX_NAVIGATION_URL_LENGTH = 4096;

function parseHttpsOrigin(value: string, field: string): string {
  if (value.length > MAX_CHECKOUT_URL_LENGTH) throw new Error(`${field} is too long.`);
  const authority = value.match(/^https:\/\/([^/?#]*)/i)?.[1];
  if (!authority || authority.includes("@")) {
    throw new Error(`${field} must use HTTPS without embedded credentials.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${field} must be an absolute HTTPS URL.`);
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
    throw new Error(`${field} must use HTTPS without embedded credentials or a nonstandard port.`);
  }
  if ((field === "callbackOrigin" || field === "ipnOrigin")
    && (parsed.pathname !== "/" || parsed.search || parsed.hash)) {
    throw new Error(`${field} must be an origin without a path, query, or fragment.`);
  }
  return parsed.origin;
}

function parseStrictHttpsUrl(value: string): URL | null {
  if (value.length > MAX_NAVIGATION_URL_LENGTH) return null;
  try {
    const authority = value.match(/^https:\/\/([^/?#]*)/i)?.[1];
    if (!authority || authority.includes("@")) return null;
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isExactHttpsOrigin(value: string): boolean {
  const parsed = parseStrictHttpsUrl(value);
  return !!parsed && parsed.pathname === "/" && !parsed.search && !parsed.hash;
}

/**
 * Returns whether a top-level checkout navigation has an explicitly trusted destination.
 * Redirects remain UI navigation only and must never be treated as payment evidence.
 */
export function isAllowedPayFastCheckoutNavigation(url: string, policy: PayFastNavigationPolicy): boolean {
  if (policy.environment !== "uat") return false;
  const destination = parseStrictHttpsUrl(url);
  if (!destination) return false;
  if (getPayFastCheckoutBrowserReturn(url, policy)) return true;

  const checkoutOrigin = new URL(CHECKOUT_URLS[policy.environment]).origin;
  if (destination.origin === checkoutOrigin) return true;
  if (PAYFAST_UAT_CHECKOUT_PAGE_ORIGINS.has(destination.origin)) return true;

  return policy.approvedIssuerOrigins.some((origin) =>
    isExactHttpsOrigin(origin) && destination.origin === origin,
  );
}

const SAFE_PATH_SEGMENTS = new Set([
  "Ecommerce", "api", "Transaction", "PostTransaction", "GetAccessToken",
  "payments", "payfast", "success", "failure",
]);

function safeNavigationMetadata(url: string): Pick<PayFastNavigationDiagnostic, "scheme" | "hostname" | "pathname"> {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.split("/")
      .map((segment) => segment === "" ? "" : SAFE_PATH_SEGMENTS.has(segment) ? segment : "[redacted]")
      .join("/");
    return {
      scheme: parsed.protocol.slice(0, -1).toLowerCase(),
      hostname: parsed.hostname.toLowerCase(),
      pathname: pathname.slice(0, 256),
    };
  } catch {
    const scheme = url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase() ?? null;
    return { scheme, hostname: null, pathname: null };
  }
}

/** Classifies one WebView navigation without retaining query, fragment, or dynamic path data. */
export function getPayFastNavigationDiagnostic(
  url: string,
  policy: PayFastNavigationPolicy,
  event: PayFastNavigationDiagnostic["event"] = "navigation",
  isTopFrame = true,
): PayFastNavigationDiagnostic {
  const metadata = safeNavigationMetadata(url);
  const base = { ...metadata, event, isTopFrame };
  if (policy.environment !== "uat") {
    return { ...base, classification: "unsupported_environment", allowed: false, rejectionReason: "environment_not_uat" };
  }

  const destination = parseStrictHttpsUrl(url);
  if (!destination) {
    return { ...base, classification: "invalid_or_non_https_url", allowed: false, rejectionReason: "https_url_required" };
  }

  if (getPayFastCheckoutBrowserReturn(url, policy)) {
    return { ...base, classification: "browser_return", allowed: false, rejectionReason: "browser_return_intercepted" };
  }

  const checkoutUrl = new URL(CHECKOUT_URLS[policy.environment]);
  if (destination.origin === checkoutUrl.origin) {
    const isPostEndpoint = destination.pathname === checkoutUrl.pathname;
    return {
      ...base,
      classification: isPostEndpoint ? "payfast_post_endpoint" : "payfast_checkout_origin",
      allowed: true,
      rejectionReason: null,
    };
  }

  if (PAYFAST_UAT_CHECKOUT_PAGE_ORIGINS.has(destination.origin)) {
    return { ...base, classification: "payfast_checkout_origin", allowed: true, rejectionReason: null };
  }

  if (destination.origin === policy.callbackOrigin) {
    return { ...base, classification: "callback_origin", allowed: false, rejectionReason: "callback_origin_not_a_checkout_destination" };
  }

  const issuerAllowed = policy.approvedIssuerOrigins.some((origin) =>
    isExactHttpsOrigin(origin) && destination.origin === origin,
  );
  if (issuerAllowed) {
    return { ...base, classification: "approved_issuer_origin", allowed: true, rejectionReason: null };
  }

  return { ...base, classification: "unapproved_https_origin", allowed: false, rejectionReason: "origin_not_in_uat_allowlist" };
}

function assertCallbackUrl(value: string, field: string, expectedOrigin: string): void {
  const origin = parseHttpsOrigin(value, field);
  if (origin !== expectedOrigin) {
    throw new Error(`${field} must use the configured callback origin.`);
  }
}

/** Identify only configured browser return paths; this result is never payment evidence. */
export function getPayFastCheckoutBrowserReturn(
  url: string,
  policy: PayFastNavigationPolicy,
): PayFastBrowserReturnSignal | null {
  if (policy.environment !== "uat") return null;
  const destination = parseStrictHttpsUrl(url);
  if (!destination) return null;
  let callbackOrigin: string;
  try {
    callbackOrigin = parseHttpsOrigin(policy.callbackOrigin, "callbackOrigin");
  } catch {
    return null;
  }
  for (const [kind, value, field] of [
    ["success", policy.successUrl, "successUrl"],
    ["failure", policy.failureUrl, "failureUrl"],
  ] as const) {
    try {
      assertCallbackUrl(value, field, callbackOrigin);
      const returnUrl = new URL(value);
      if (destination.origin === returnUrl.origin && destination.pathname === returnUrl.pathname) {
        return { kind: "browser_return_signal", reportedOutcome: kind, paymentVerified: false };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function requireText(value: string, field: string, maxLength: number): string {
  if (!value || value.trim() !== value || value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`${field} is required and must not contain surrounding whitespace, control characters, or exceed its size limit.`);
  }
  return value;
}

/**
 * Builds the documented Hosted Checkout POST form without making a request.
 * Callers must provide a server-generated token and server-owned intent data.
 * Redirects from this form are navigation signals only, never payment proof.
 */
export function buildPayFastHostedCheckoutHtml(input: PayFastHostedCheckoutForm): string {
  if (input.environment !== "uat") {
    throw new Error("PayFast Hosted Checkout form generation is limited to UAT until production is separately authorized.");
  }
  const checkoutEndpoint = CHECKOUT_URLS[input.environment];
  const contentSecurityPolicy = [
    "default-src 'none'",
    `script-src '${AUTO_SUBMIT_SCRIPT_CSP_HASH}'`,
    `form-action ${checkoutEndpoint}`,
    "base-uri 'none'",
    "object-src 'none'",
  ].join("; ");

  const callbackOrigin = parseHttpsOrigin(input.callbackOrigin, "callbackOrigin");
  const ipnOrigin = parseHttpsOrigin(input.ipnOrigin, "ipnOrigin");
  assertCallbackUrl(input.successUrl, "successUrl", callbackOrigin);
  assertCallbackUrl(input.failureUrl, "failureUrl", callbackOrigin);
  assertCallbackUrl(input.ipnUrl, "ipnUrl", ipnOrigin);

  const amount = requireText(input.amount, "amount", 20);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amount)) {
    throw new Error("amount must be a positive PKR amount with at most two decimal places.");
  }
  const [whole, fraction = ""] = amount.split(".");
  const amountMinor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amountMinor <= 0n || amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("amount must be a positive PKR amount with at most two decimal places.");
  }
  if (input.processCode !== "00" && input.processCode !== "000") {
    throw new Error("processCode must be one of the documented PayFast codes.");
  }

  const values: Array<[string, string]> = [
    ["TOKEN", requireText(input.token, "token", 4096)],
    ["MERCHANT_ID", requireText(input.merchantId, "merchantId", 128)],
    ["MERCHANT_NAME", requireText(input.merchantName, "merchantName", 128)],
    ["PROCCODE", input.processCode],
    ["CURRENCY_CODE", "PKR"],
    ["TXNAMT", amount],
    ["BASKET_ID", requireText(input.basketId, "basketId", 128)],
    ["ORDER_DATE", requireText(input.orderDate, "orderDate", 64)],
    ["CUSTOMER_MOBILE_NO", requireText(input.customerMobile, "customerMobile", 32)],
    ["CUSTOMER_EMAIL_ADDRESS", requireText(input.customerEmail, "customerEmail", 254)],
    ["SIGNATURE", requireText(input.signature, "signature", 128)],
    ["VERSION", requireText(input.version, "version", 128)],
    ["TXNDESC", requireText(input.transactionDescription, "transactionDescription", 256)],
    // Keep the provider SDK's optional transaction metadata fields for wire
    // parity. The provider's PHP sample omits them, so empty optional values
    // remain acceptable; ADDITIONAL_VALUE follows the supplied RN SDK's date.
    ["STORE_ID", ""],
    ["BILL_NUMBER", ""],
    ["CUSTOMER_ID", ""],
    ["ADDITIONAL_VALUE", requireText(input.orderDate, "orderDate", 64)],
    ["RECURRING_TXN", ""],
    ["SUCCESS_URL", input.successUrl],
    ["FAILURE_URL", input.failureUrl],
    ["CHECKOUT_URL", input.ipnUrl],
    ["TRAN_TYPE", "ECOMM_PURCHASE"],
  ];

  const fields = values
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtmlAttribute(value)}">`)
    .join("\n");

  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}"></head>
  <body>
    <form id="payfast-checkout" method="post" action="${checkoutEndpoint}">
      ${fields}
    </form>
    <script>${AUTO_SUBMIT_SCRIPT}</script>
  </body>
</html>`;
}
