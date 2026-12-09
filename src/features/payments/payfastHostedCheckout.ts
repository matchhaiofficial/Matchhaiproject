export type PayFastCheckoutEnvironment = "uat" | "production";

export interface PayFastHostedCheckoutForm {
  environment: PayFastCheckoutEnvironment;
  callbackOrigin: string;
  token: string;
  merchantId: string;
  merchantName: string;
  basketId: string;
  amount: string;
  orderDate: string;
  successUrl: string;
  failureUrl: string;
  checkoutUrl: string;
  customerMobile?: string;
  customerEmail?: string;
}

const CHECKOUT_URLS: Record<PayFastCheckoutEnvironment, string> = {
  uat: "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
  production: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction",
};

function parseHttpsOrigin(value: string, field: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${field} must be an absolute HTTPS URL.`);
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error(`${field} must use HTTPS without embedded credentials.`);
  }
  if (field === "callbackOrigin" && (parsed.pathname !== "/" || parsed.search || parsed.hash)) {
    throw new Error("callbackOrigin must be an origin without a path, query, or fragment.");
  }
  return parsed.origin;
}

function assertCallbackUrl(value: string, field: string, expectedOrigin: string): void {
  const origin = parseHttpsOrigin(value, field);
  if (origin !== expectedOrigin) {
    throw new Error(`${field} must use the configured callback origin.`);
  }
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function requireText(value: string, field: string): string {
  if (!value || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`${field} is required and must not contain surrounding whitespace or control characters.`);
  }
  return value;
}

/**
 * Builds the documented Hosted Checkout POST form without making a request.
 * Callers must provide a server-generated token and server-owned intent data.
 * Redirects from this form are navigation signals only, never payment proof.
 */
export function buildPayFastHostedCheckoutHtml(input: PayFastHostedCheckoutForm): string {
  if (input.environment !== "uat" && input.environment !== "production") {
    throw new Error("PayFast environment must be explicitly set to uat or production.");
  }

  const callbackOrigin = parseHttpsOrigin(input.callbackOrigin, "callbackOrigin");
  assertCallbackUrl(input.successUrl, "successUrl", callbackOrigin);
  assertCallbackUrl(input.failureUrl, "failureUrl", callbackOrigin);
  assertCallbackUrl(input.checkoutUrl, "checkoutUrl", callbackOrigin);

  const amount = requireText(input.amount, "amount");
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(amount)) {
    throw new Error("amount must be a positive PKR amount with at most two decimal places.");
  }
  const [whole, fraction = ""] = amount.split(".");
  const amountMinor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amountMinor <= 0n || amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("amount must be a positive PKR amount with at most two decimal places.");
  }

  const values: Array<[string, string]> = [
    ["TOKEN", requireText(input.token, "token")],
    ["MERCHANT_ID", requireText(input.merchantId, "merchantId")],
    ["MERCHANT_NAME", requireText(input.merchantName, "merchantName")],
    ["CURRENCY_CODE", "PKR"],
    ["TXNAMT", amount],
    ["BASKET_ID", requireText(input.basketId, "basketId")],
    ["ORDER_DATE", requireText(input.orderDate, "orderDate")],
    ["SUCCESS_URL", input.successUrl],
    ["FAILURE_URL", input.failureUrl],
    ["CHECKOUT_URL", input.checkoutUrl],
  ];

  if (input.customerMobile !== undefined) {
    values.push(["CUSTOMER_MOBILE_NO", requireText(input.customerMobile, "customerMobile")]);
  }
  if (input.customerEmail !== undefined) {
    values.push(["CUSTOMER_EMAIL_ADDRESS", requireText(input.customerEmail, "customerEmail")]);
  }

  const fields = values
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtmlAttribute(value)}">`)
    .join("\n");

  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body>
    <form id="payfast-checkout" method="post" action="${CHECKOUT_URLS[input.environment]}">
      ${fields}
    </form>
    <script>document.getElementById("payfast-checkout").submit();</script>
  </body>
</html>`;
}
