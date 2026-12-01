import { buildBookingReceiptHtml } from "../../src/utils/bookingReceipt";

const sample = {
  reference: "intent-123",
  createdDate: "2026-12-04",
  title: "FC26 competitive",
  gameAndFormat: "FC26 · 1v1",
  venueAndBranch: "Johar Esports · Gulshan",
  scheduled: "Fri, 4 Dec · 1:00 PM",
  duration: "1 hr",
  seats: 1,
  amount: "PKR 301",
  financialState: "Reserved in MatchHai Wallet",
};

describe("booking receipt content", () => {
  it("states that wallet holds are reserved rather than paid", () => {
    const html = buildBookingReceiptHtml(sample);
    expect(html).toContain("Reserved in MatchHai Wallet");
    expect(html).toContain("Reserved funds are not a completed payment");
    expect(html).toContain("MatchHai Wallet");
  });

  it("escapes visible booking values and includes only the provided safe reference", () => {
    const html = buildBookingReceiptHtml({ ...sample, title: "<script>bad()</script>", paymentReference: "SAFE-123" });
    expect(html).toContain("&lt;script&gt;bad()&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("SAFE-123");
    expect(html).not.toContain("providerSecret");
  });

  it("renders the branded, itemized document structure and synthetic data label", () => {
    const html = buildBookingReceiptHtml({
      ...sample,
      documentTitle: "Payment Receipt",
      logoUri: "file:///matchhai-logo.png",
      isTestDocument: true,
      disclosure: "Captured funds were applied to this booking.",
    });
    expect(html).toContain("file:///matchhai-logo.png");
    expect(html).toContain("Booking details");
    expect(html).toContain("Transaction summary");
    expect(html).toContain("Payment Receipt");
    expect(html).toContain("TEST DOCUMENT");
    expect(html).toContain("Captured funds were applied to this booking.");
  });
});
