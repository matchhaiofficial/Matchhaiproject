import { formatBookingCancellationQuote } from "../../src/utils/bookingCancellation";

describe("booking cancellation disclosure", () => {
  it("shows the contribution, exact 10% charge, and returned amount", () => {
    expect(formatBookingCancellationQuote({
      contribution: 500,
      cancellationCharge: 50,
      returnedAmount: 450,
      currency: "PKR",
    })).toBe([
      "Booking contribution: PKR 500",
      "Cancellation charge (10%): PKR 50",
      "Amount returned to your wallet: PKR 450",
    ].join("\n"));
  });
});
