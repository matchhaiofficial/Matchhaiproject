/**
 * PayFast IPN v1.2 hash checks only. A valid standard validation_hash binds
 * basket_id, merchant key, merchant_id and err_code; it does NOT authenticate
 * amount, currency, transaction_id or environment. Static QR has an additional
 * validation_data hash that binds transaction_id and the exact amount string.
 * These helpers never declare a payment paid or authorize a financial write.
 */

export type PayFastIpnHashFields = {
  basketId: string;
  merchantSecretKey: string;
  merchantId: string;
  errorCode: string;
  validationHash: string;
};

export type PayFastStaticQrValidationFields = PayFastIpnHashFields & {
  transactionId: string;
  transactionAmount: string;
  validationData: string;
};

function isBoundedText(value: unknown, maxLength: number): value is string {
  if (typeof value !== "string" || value.length < 1 || value.length > maxLength
    || /[\u0000-\u001f\u007f]/.test(value)) return false;
  // Reject lone surrogates instead of allowing TextEncoder to replace them and
  // calculate a digest over bytes different from the provider's original text.
  return new TextDecoder("utf-8", { fatal: true }).decode(new TextEncoder().encode(value)) === value;
}

function isSha256Hex(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function constantTimeHexEqual(expected: string, received: string): boolean {
  if (!isSha256Hex(expected) || !isSha256Hex(received)) return false;
  const normalizedExpected = expected.toLowerCase();
  const normalizedReceived = received.toLowerCase();
  let difference = 0;
  for (let index = 0; index < normalizedExpected.length; index += 1) {
    difference |= normalizedExpected.charCodeAt(index) ^ normalizedReceived.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validCommonFields(fields: PayFastIpnHashFields): boolean {
  return isBoundedText(fields.basketId, 128)
    && isBoundedText(fields.merchantSecretKey, 1024)
    && isBoundedText(fields.merchantId, 128)
    && isBoundedText(fields.errorCode, 32)
    && isSha256Hex(fields.validationHash);
}

/** Verify the provider's common IPN hash, without implying amount verification. */
export async function verifyPayFastIpnValidationHash(fields: PayFastIpnHashFields): Promise<boolean> {
  if (!validCommonFields(fields)) return false;
  const canonical = [fields.basketId, fields.merchantSecretKey, fields.merchantId, fields.errorCode].join("|");
  return constantTimeHexEqual(await sha256Hex(canonical), fields.validationHash);
}

/**
 * Verify the extra Static QR binding. `transactionAmount` must be the exact raw
 * decoded field value; callers must not normalize it to a decimal amount first.
 */
export async function verifyPayFastStaticQrValidationData(fields: PayFastStaticQrValidationFields): Promise<boolean> {
  if (!validCommonFields(fields) || !isBoundedText(fields.transactionId, 128)
    || !isBoundedText(fields.transactionAmount, 64) || !isSha256Hex(fields.validationData)) return false;
  const canonical = [fields.basketId, fields.merchantSecretKey, fields.merchantId, fields.errorCode,
    fields.transactionId, fields.transactionAmount].join("|");
  return constantTimeHexEqual(await sha256Hex(canonical), fields.validationData);
}
