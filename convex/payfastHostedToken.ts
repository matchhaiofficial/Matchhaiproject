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

const SANDBOX_TOKEN_ENDPOINT = "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken";
const PRODUCTION_TOKEN_PATH = "/Ecommerce/api/Transaction/GetAccessToken";
const PRODUCTION_TOKEN_ENDPOINT = `https://ipg1.apps.net.pk${PRODUCTION_TOKEN_PATH}`;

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
  const decoder = new TextDecoder("utf-8", { fatal: true });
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
      try {
        text += decoder.decode(value, { stream: true });
      } catch {
        throw new Error("PayFast returned an invalid token response.");
      }
    }
    try {
      return text + decoder.decode();
    } catch {
      throw new Error("PayFast returned an invalid token response.");
    }
  } finally {
    reader.releaseLock();
  }
}

function hasDuplicateRootProperty(json: string, target: string): boolean {
  let index = 0;
  const skipWhitespace = () => {
    while (/[\t\n\r ]/.test(json[index] || "")) index += 1;
  };
  const readString = (): string => {
    const start = index;
    index += 1;
    let escaped = false;
    while (index < json.length) {
      const character = json[index++];
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') return JSON.parse(json.slice(start, index)) as string;
    }
    throw new Error("PayFast returned an invalid token response.");
  };
  const skipValue = () => {
    skipWhitespace();
    if (json[index] === '"') {
      readString();
      return;
    }
    if (json[index] !== "{" && json[index] !== "[") {
      while (index < json.length && !/[,\]}\t\n\r ]/.test(json[index])) index += 1;
      return;
    }

    const closers = [json[index] === "{" ? "}" : "]"];
    index += 1;
    let inString = false;
    let escaped = false;
    while (index < json.length && closers.length) {
      const character = json[index++];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
      } else if (character === '"') inString = true;
      else if (character === "{") closers.push("}");
      else if (character === "[") closers.push("]");
      else if (character === "}" || character === "]") closers.pop();
    }
  };

  skipWhitespace();
  if (json[index] !== "{") return false;
  index += 1;
  const seen = new Set<string>();
  while (index < json.length) {
    skipWhitespace();
    if (json[index] === "}") return false;
    const key = readString();
    if (key === target && seen.has(key)) return true;
    seen.add(key);
    skipWhitespace();
    index += 1; // JSON.parse has already validated the colon.
    skipValue();
    skipWhitespace();
    if (json[index] !== ",") return false;
    index += 1;
  }
  return false;
}

function parseAccessToken(responseBody: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseBody);
  } catch {
    throw new Error("PayFast returned an invalid token response.");
  }
  if (hasDuplicateRootProperty(responseBody, "ACCESS_TOKEN")) {
    throw new Error("PayFast returned an invalid token response.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("PayFast returned an invalid token response.");
  }
  const value = (parsed as Record<string, unknown>).ACCESS_TOKEN;
  if (typeof value !== "string") throw new Error("PayFast did not return an access token.");
  const token = value.trim();
  const validUnicode = new TextDecoder("utf-8", { fatal: true }).decode(new TextEncoder().encode(token)) === token;
  // Access tokens are opaque credentials: reject padding instead of silently
  // changing the provider's value before delivering it to the checkout caller.
  // Also reject lone surrogates that Convex string serialization cannot preserve.
  if (!token || token !== value || !validUnicode || token.length > 4096 || /[\u0000-\u001f\u007f]/.test(token)) {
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
  const env = process.env;
  if (input.environment === "production"
    && (env.PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED !== "1"
      || env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED !== "1"
      || env.PAYFAST_PRODUCTION_ENABLED !== "1"
      || env.PAYFAST_PRODUCTION_PILOT_ENABLED !== "1"
      || env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED !== "1"
      || env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1"
      || env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1"
      || env.PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED !== "0"
      || env.PAYFAST_ENV !== "production"
      || env.MATCHHAI_ENV !== "production"
      || env.CONVEX_CLOUD_URL !== "https://graceful-ant-859.convex.cloud"
      || env.CONVEX_SITE_URL !== "https://graceful-ant-859.convex.site")) {
    throw new Error("PayFast production token request requires separate OPEN-010 and OPEN-011 authorization.");
  }
  let endpoint = SANDBOX_TOKEN_ENDPOINT;
  if (input.environment === "production") {
    const productionMerchantId = String(env.PAYFAST_PRODUCTION_MERCHANT_ID || "");
    const productionSecuredKey = String(env.PAYFAST_PRODUCTION_SECURED_KEY || "");
    if (productionMerchantId !== "795495" || input.merchantId !== productionMerchantId
      || !productionSecuredKey || input.securedKey !== productionSecuredKey
      || productionSecuredKey === String(env.PAYFAST_SANDBOX_SECURED_KEY || "")) {
      throw new Error("PayFast production merchant credentials are unavailable or do not match this environment.");
    }
    const configuredEndpoint = String(env.PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL || PRODUCTION_TOKEN_ENDPOINT);
    try {
      const url = new URL(configuredEndpoint);
      if (configuredEndpoint !== configuredEndpoint.trim() || url.protocol !== "https:"
        || url.hostname !== "ipg1.apps.net.pk" || url.port || url.username || url.password
        || url.pathname !== PRODUCTION_TOKEN_PATH || url.search || url.hash || url.toString() !== configuredEndpoint) {
        throw new Error("invalid");
      }
      endpoint = url.toString();
    } catch {
      throw new Error("PayFast production token endpoint configuration is unavailable or invalid.");
    }
  }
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
      response = await fetchImpl(endpoint, {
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
