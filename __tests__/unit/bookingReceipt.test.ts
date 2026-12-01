import { buildBookingReceiptHtml } from "../../src/utils/bookingReceipt";
import { buildMatchroomQrPayload } from "../../src/utils/matchroomQrPayload";
import { buildMatchroomReceiptQrDataUri } from "../../src/utils/matchroomReceiptQr";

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

  it("uses approved Matchhai branding, separated venue data, and state-specific amount labels", () => {
    const html = buildBookingReceiptHtml({
      ...sample,
      documentTitle: "Reservation Release Confirmation",
      amountLabel: "Amount released",
      totalLabel: "Total released",
      amount: "PKR 301.00",
      venueName: "Johar Esports Lounge",
      branchName: "Johar Branch",
      venueConfirmationStatus: "Confirmed",
      gameName: "EA SPORTS FC 26",
      formatName: "1v1",
      resourceCategory: "console · ps5 · 1v1",
    });
    expect(html).toContain("Pakistan's Gaming &amp; Esports Platform");
    expect(html).toContain("Matchhai — Khelo bina scene ke.");
    expect(html).not.toContain("Play Together");
    expect(html).not.toContain("Gaming, matched");
    expect(html).toContain("Amount released");
    expect(html).toContain("Total released");
    expect(html).toContain("PKR 301.00");
    expect(html).toContain("Venue confirmation");
    expect(html).toContain("Resource category");
  });

  it("includes only the supported lobby deep link and available authoritative code", () => {
    const payload = buildMatchroomQrPayload("synthetic-room-01");
    expect(payload).toBe("matchhai://matchrooms/synthetic-room-01");
    expect(buildMatchroomQrPayload(undefined)).toBe("");
    const generatedQr = buildMatchroomReceiptQrDataUri(payload);
    expect(generatedQr).toContain("data:image/svg+xml;charset=utf-8,");
    expect(decodeURIComponent(generatedQr!.split(",", 2)[1])).toContain('viewBox="0 0 45 45"');
    const html = buildBookingReceiptHtml({
      ...sample,
      matchroomId: "synthetic-room-01",
      matchCode: "SYNTHETIC-42",
      matchroomQrDataUri: "data:image/svg+xml,%3Csvg%3Esynthetic%3C/svg%3E",
    });
    expect(html).toContain("Scannable Matchroom QR code");
    expect(html).toContain("SYNTHETIC-42");
    expect(html).toContain("Sign in and meet the app's normal matchroom access requirements");
    const terminal = buildBookingReceiptHtml({ ...sample, matchroomId: "synthetic-room-closed", matchroomAccessUnavailableReason: "Closed matchroom" });
    expect(terminal).toContain("Closed matchroom");
    expect(terminal).not.toContain("SYNTHETIC-42");
  });
});
