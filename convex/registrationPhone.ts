/**
 * Normalize and validate Pakistani mobile numbers for registration without a
 * third-party phone reputation service. OTP verification remains the check of
 * number ownership.
 */
export function normalizePakistaniMobilePhone(value: string): string {
  const raw = String(value || "").trim();
  const numeric = raw.replace(/\D/g, "");
  let digits = "";

  if (!numeric) return "";
  if (raw.startsWith("+")) {
    if (!numeric.startsWith("92")) return "";
    digits = numeric.slice(2);
  } else if (numeric.startsWith("0092")) {
    digits = numeric.slice(4);
  } else if (numeric.startsWith("92")) {
    digits = numeric.slice(2);
  } else if (numeric.startsWith("0")) {
    digits = numeric.slice(1);
  } else {
    digits = numeric;
  }

  return /^3\d{9}$/.test(digits) ? `+92${digits}` : "";
}
