export type BookingCancellationQuote = {
  contribution: number;
  cancellationCharge: number;
  returnedAmount: number;
  currency?: string | null;
};

export function formatBookingCancellationQuote(quote: BookingCancellationQuote) {
  const currency = quote.currency || "PKR";
  const money = (amount: number) =>
    `${currency} ${Number(amount).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
  return [
    `Booking contribution: ${money(quote.contribution)}`,
    `Cancellation charge (10%): ${money(quote.cancellationCharge)}`,
    `Amount returned to your wallet: ${money(quote.returnedAmount)}`,
  ].join("\n");
}
