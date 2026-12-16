export function formatTeamChallengePricePerPlayer(
  pricePerPlayer: number | null | undefined,
  paymentMode?: string | null,
): string {
  const amount = Number(pricePerPlayer);
  if (Number.isFinite(amount) && amount > 0) return `PKR ${amount}`;
  if (String(paymentMode || "").trim().toLowerCase() === "free") return "Free";
  return "TBD";
}
