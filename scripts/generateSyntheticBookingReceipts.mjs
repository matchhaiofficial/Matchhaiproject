import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildBookingReceiptHtml } from "../src/utils/bookingReceipt.ts";
import { buildMatchroomReceiptQrDataUri } from "../src/utils/matchroomReceiptQr.ts";
import { buildMatchroomQrPayload } from "../src/utils/matchroomQrPayload.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "docs/payments/samples");
const [logo, inter, montserrat] = await Promise.all([
  readFile(path.join(root, "assets/receipt-logo.png")),
  readFile(path.join(root, "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf")),
  readFile(path.join(root, "node_modules/@expo-google-fonts/montserrat/600SemiBold/Montserrat_600SemiBold.ttf")),
]);
const fontFaceCss = `@font-face{font-family:Inter;src:url(data:font/ttf;base64,${inter.toString("base64")}) format('truetype');font-weight:400}@font-face{font-family:Montserrat;src:url(data:font/ttf;base64,${montserrat.toString("base64")}) format('truetype');font-weight:600}`;
const logoUri = `data:image/png;base64,${logo.toString("base64")}`;
const states = [
  { key: "Reservation", title: "Booking Reservation", amountLabel: "Amount reserved", totalLabel: "Total reserved", state: "Reserved in MatchHai Wallet", disclosure: "Synthetic reservation only. Reserved funds are held in the MatchHai Wallet and are not a completed payment.", active: true },
  { key: "Payment", title: "Payment Receipt", amountLabel: "Amount paid", totalLabel: "Total paid", state: "Captured in MatchHai Wallet", disclosure: "Synthetic captured-payment state. This is not a real payment or transaction.", active: true },
  { key: "Release", title: "Reservation Release Confirmation", amountLabel: "Amount released", totalLabel: "Total released", state: "Released to MatchHai Wallet", disclosure: "Synthetic reservation release. It is not a cash refund.", active: false },
  { key: "Refund", title: "Refund Receipt", amountLabel: "Amount refunded", totalLabel: "Total refunded", state: "Refunded to MatchHai Wallet", disclosure: "Synthetic completed-refund state. This is not a real refund or transaction.", active: false },
];

for (let index = 0; index < states.length; index += 1) {
  const state = states[index];
  const suffix = String(index + 1).padStart(2, "0");
  const matchroomId = `SYNTHETIC-C04-ROOM-${suffix}`;
  const matchCode = state.active ? `SYNTHETIC-C04-${suffix}` : null;
  const qr = state.active ? buildMatchroomReceiptQrDataUri(buildMatchroomQrPayload(matchroomId)) : null;
  const html = buildBookingReceiptHtml({
    reference: `SYNTHETIC-C04-BOOKING-${suffix}`,
    createdDate: "1 Dec 2026",
    title: "FC26 Synthetic QA Matchroom",
    gameAndFormat: "EA SPORTS FC 26 · 1v1",
    venueAndBranch: "Synthetic QA Venue · Synthetic Branch",
    scheduled: "Mon, 21 Dec 2026 · 6:00 PM–7:00 PM",
    duration: "1 hr",
    seats: 1,
    amount: "PKR 301.00",
    financialState: state.state,
    amountLabel: state.amountLabel,
    totalLabel: state.totalLabel,
    documentTitle: state.title,
    venueName: "Synthetic QA Venue",
    branchName: "Synthetic Branch",
    venueConfirmationStatus: "Synthetic QA fixture",
    gameName: "EA SPORTS FC 26",
    formatName: "1v1",
    resourceCategory: "console · ps5 · 1v1",
    matchroomId,
    matchCode,
    matchroomQrDataUri: qr,
    matchroomAccessUnavailableReason: state.active ? null : "Synthetic closed matchroom. Historical access only; participation access is unavailable.",
    logoUri,
    fontFaceCss,
    isTestDocument: true,
    disclosure: state.disclosure,
  });
  await writeFile(path.join(output, `Matchhai-${state.key}-QA-SYNTHETIC.html`), html, "utf8");
}
console.log("Generated four explicitly synthetic state samples in docs/payments/samples.");
