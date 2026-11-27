// Pure monetary checks shared by wallet operations and reservation decisions.
export function checkedMinorUnits(amount: number, allowZero = false): number {
  const minor = Math.round(amount * 100);
  if (!Number.isFinite(amount) || !Number.isSafeInteger(minor)
    || amount !== minor / 100 || (allowZero ? amount < 0 : amount <= 0)) {
    throw new Error("Wallet amount must be finite, within safe range and use at most two decimal places.");
  }
  return minor;
}

export function walletSum(balance: number, delta: number): number {
  const deltaMinor = checkedMinorUnits(Math.abs(delta), true) * (delta < 0 ? -1 : 1);
  const result = checkedMinorUnits(balance, true) + deltaMinor;
  if (!Number.isSafeInteger(result) || result < 0) throw new Error("Invalid resulting wallet balance.");
  const nextBalance = result / 100;
  if (checkedMinorUnits(nextBalance, true) !== result) throw new Error("Resulting wallet balance cannot preserve exact cents.");
  return nextBalance;
}

// Historical summaries must reject incompatible rows rather than silently
// rounding them. Accumulate integer cents, and ensure the numeric result can
// represent those same cents before returning it to a client.
export function sumMoney(amounts: Iterable<number>): number {
  let totalMinor = 0;
  for (const amount of amounts) {
    totalMinor += checkedMinorUnits(amount, true);
    if (!Number.isSafeInteger(totalMinor)) throw new Error("Financial total exceeds the safe minor-unit range. Review required.");
  }
  const total = totalMinor / 100;
  if (checkedMinorUnits(total, true) !== totalMinor) throw new Error("Financial total cannot preserve exact cents. Review required.");
  return total;
}
