/**
 * Server-side PayFast Hosted Checkout token transport primitives.
 * Keep this module under convex/ so merchant credentials cannot enter the app bundle.
 * It performs no request until trusted Convex server code calls requestPayFastAccessToken.
 */

export type PayFastHostedEnvironment = "sandbox" | "production";

export type PayFastHostedTokenInput = {
  environment: PayFastHostedEnvironment;
  merchantId: string;
  securedKey: string;
  basketId: string;
  amountMinor: number;
  currency: "PKR";
};

export type PayFastHostedFetch = typeof fetch;

const TOKEN_ENDPOINTS: Record<PayFastHostedEnvironment, string> = {
  sandbox: "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
  production: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
};

const MAX_TOKEN_RESPONSE_BYTES = 16 * 1024;
const TOKEN_REQUEST_TIMEOUT_MS = 15_000;

function assertBoundedText(value: string, label: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized !== value || normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error(`Invalid PayFast ${label}.`);
  }
  return normalized;
}

function amountFromMinorUnits(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Invalid PayFast amount.");
  }
  const whole = Math.floor(amountMinor / 100);
  const fraction = String(amountMinor % 100).padStart(2, "0");
  return `${whole}.${fraction}`;
}

function validateTokenInput(input: PayFastHostedTokenInput) {
  if (input.environment !== "sandbox" && input.environment !== "production") {
    throw new Error("Invalid PayFast environment.");
  }
  if (input.currency !== "PKR") throw new Error("Invalid PayFast currency.");
  return {
    merchantId: assertBoundedText(input.merchantId, "merchant configuration", 128),
    securedKey: assertBoundedText(input.securedKey, "merchant configuration", 1024),
    basketId: assertBoundedText(input.basketId, "basket ID", 128),
    amount: amountFromMinorUnits(input.amountMinor),
  };
}

async function readBoundedResponse(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_TOKEN_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("PayFast token response is too large.");
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_TOKEN_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("PayFast token response is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function parseAccessToken(responseBody: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseBody);
  } catch {
    throw new Error("PayFast returned an invalid token response.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("PayFast returned an invalid token response.");
  }
  const value = (parsed as Record<string, unknown>).ACCESS_TOKEN;
  if (typeof value !== "string") throw new Error("PayFast did not return an access token.");
  const token = value.trim();
  if (!token || token.length > 4096 || /[\u0000-\u001f\u007f]/.test(token)) {
    throw new Error("PayFast returned an invalid access token.");
  }
  return token;
}

/**
 * Requests a Hosted Checkout access token. Call only from a trusted Convex action
 * after it has loaded and validated the owner's server-created payment intent.
 * Never log the input, request body, provider response, or returned token.
 */
export async function requestPayFastAccessToken(
  input: PayFastHostedTokenInput,
  fetchImpl: PayFastHostedFetch = fetch,
): Promise<string> {
  const checked = validateTokenInput(input);
  const body = new URLSearchParams({
    MERCHANT_ID: checked.merchantId,
    SECURED_KEY: checked.securedKey,
    BASKET_ID: checked.basketId,
    TXNAMT: checked.amount,
    CURRENCY_CODE: input.currency,
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOKEN_REQUEST_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetchImpl(TOKEN_ENDPOINTS[input.environment], {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "Matchhai-PayFast/1.0",
        },
        body: body.toString(),
        redirect: "error",
        signal: controller.signal,
      });
    } catch {
      throw new Error("PayFast token request could not be completed.");
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("PayFast token request was rejected.");
    }
    return parseAccessToken(await readBoundedResponse(response));
  } finally {
    clearTimeout(timeout);
  }
}
