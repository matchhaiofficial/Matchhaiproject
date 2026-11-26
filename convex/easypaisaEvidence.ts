// Conservative evidence boundary for the legacy transport. This is not a
// PayFast parser or confirmation of an official merchant/environment contract.
// Unknown response shapes remain unresolved; expected/request/callback values
// must never fill gaps in the server inquiry response.
function uniqueResponseString(body: Record<string, unknown>, keys: string[]): string | null {
  const values = keys.filter((key) => body[key] != null).map((key) => body[key]);
  if (!values.length || values.some((value) => typeof value !== "string" || !value.trim())) return null;
  const normalized = values.map((value) => (value as string).trim());
  return new Set(normalized).size === 1 ? normalized[0] : null;
}

function responseAmount(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value))) return null;
  const amount = Number(value);
  const minor = Math.round(amount * 100);
  return Number.isFinite(amount) && amount > 0 && Number.isSafeInteger(minor) && amount === minor / 100 ? amount : null;
}

export function readLegacyInquiryFinancialFacts(source: string, rawPayload: any) {
  if (source !== "inquiry") return null;
  const inquiry = rawPayload?.rest?.inquiry;
  const status = inquiry?.httpStatus ?? inquiry?.status;
  if (typeof status !== "number" || !Number.isInteger(status) || status < 200 || status >= 300 || inquiry?.ok === false) return null;
  const body = inquiry?.response;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const finalStatus = uniqueResponseString(body, ["transactionStatus", "status"]);
  if (!finalStatus || !["PAID", "SUCCESS", "COMPLETED", "COMPLETE"].includes(finalStatus.toUpperCase())) return null;
  const orderRef = uniqueResponseString(body, ["orderRefNum", "orderRefNumber", "orderId", "orderID", "order_id", "merchantTxnRefNo"]);
  const receiptId = uniqueResponseString(body, ["transactionId", "txnId"]);
  const currency = uniqueResponseString(body, ["currency"]);
  const amounts = ["amount", "transactionAmount", "txnAmount", "paidAmount", "totalAmount", "grossAmount"]
    .filter((key) => body[key] != null).map((key) => responseAmount(body[key]));
  if (!orderRef || !receiptId || !currency || !amounts.length || amounts.some((amount) => amount === null)
    || new Set(amounts).size !== 1 || receiptId === orderRef) return null;
  return { orderRef, receiptId, currency: currency.toUpperCase(), amount: amounts[0]! };
}
