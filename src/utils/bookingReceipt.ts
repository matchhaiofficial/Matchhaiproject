export type BookingReceiptData = {
  reference: string;
  createdDate: string;
  title: string;
  gameAndFormat: string;
  venueAndBranch: string;
  scheduled: string;
  duration: string;
  seats: number;
  amount: string;
  financialState: string;
  paymentReference?: string | null;
  documentTitle?: string;
  paymentMethod?: string;
  logoUri?: string | null;
  disclosure?: string;
  isTestDocument?: boolean;
  amountLabel?: string;
  totalLabel?: string;
  venueName?: string | null;
  branchName?: string | null;
  venueConfirmationStatus?: string | null;
  gameName?: string | null;
  formatName?: string | null;
  resourceCategory?: string | null;
  matchroomId?: string | null;
  matchCode?: string | null;
  matchroomQrDataUri?: string | null;
  matchroomAccessUnavailableReason?: string | null;
  fontFaceCss?: string;
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[character] || character));

export function buildBookingReceiptHtml(data: BookingReceiptData) {
  const row = (label: string, value: unknown) => `<div class="row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  const logo = data.logoUri
    ? `<img class="logo" src="${escapeHtml(data.logoUri)}" alt="Matchhai" />`
    : `<div class="wordmark">MATCHHAI</div>`;
  const paymentReference = data.paymentReference ? row("Payment reference", data.paymentReference) : "";
  const venueRows = [
    data.venueName ? row("Venue", data.venueName) : "",
    data.branchName ? row("Branch", data.branchName) : "",
    data.venueConfirmationStatus ? row("Venue confirmation", data.venueConfirmationStatus) : "",
  ].join("");
  const gameRows = [
    data.gameName ? row("Game", data.gameName) : "",
    data.formatName ? row("Format", data.formatName) : "",
    data.resourceCategory ? row("Resource category", data.resourceCategory) : "",
  ].join("");
  const access = data.matchroomId
    ? `<section class="access"><h2 class="sectionTitle">Matchroom access</h2><div class="accessBody">${data.matchroomQrDataUri
      ? `<img class="qr" src="${escapeHtml(data.matchroomQrDataUri)}" alt="Scannable Matchroom QR code" />`
      : `<div class="qrUnavailable">${escapeHtml(data.matchroomAccessUnavailableReason || "QR unavailable for this matchroom state.")}</div>`}<div class="accessInfo">${data.matchCode ? `<div class="codeLabel">Match code</div><strong class="matchCode">${escapeHtml(data.matchCode)}</strong>` : `<strong class="matchCode">Historical matchroom</strong>`}<p>${data.matchroomQrDataUri ? "Scan to open this lobby in MatchHai. Sign in and meet the app's normal matchroom access requirements." : "Historical reference only. This does not authorize participation. MatchHai sign-in and access checks still apply."}</p>${data.matchCode ? `<p>If scanning fails, open the app and enter the match code.</p>` : ""}<span class="accessRef">Reference: ${escapeHtml(data.matchroomId)}</span></div></div></section>`
    : "";
  const title = data.documentTitle || "Booking Confirmation";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} - Matchhai</title><style>${data.fontFaceCss || ""}
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#fff;color:#20242a;font-family:Inter,"Helvetica Neue",Arial,sans-serif;font-size:10px;line-height:1.4}
    .page{max-width:760px;margin:0 auto;padding:0 38px 25px}.header{margin:0 -38px 17px;padding:14px 38px 15px;background:#121212;color:#fdfdfd;border-bottom:4px solid #42A5F5;display:flex;align-items:center;justify-content:space-between;gap:18px}
    .brand{display:flex;align-items:center;gap:13px}.logo{width:110px;height:76px;object-fit:contain;object-position:center}.wordmark{font-weight:800;letter-spacing:2px;color:#fdfdfd;font-size:20px}.brand-note{color:#fff;font-family:Montserrat,"Helvetica Neue",Arial,sans-serif;font-size:13px;font-weight:700;line-height:1.25;max-width:240px}.doc-kind{text-align:right;color:#aaa;font-size:9px}.doc-kind strong{display:block;color:#fff;font-size:14px;margin-bottom:3px}
    .eyebrow{color:#55708b;text-transform:uppercase;letter-spacing:1px;font-size:8px;font-weight:700}.heading{font-family:Montserrat,"Helvetica Neue",Arial,sans-serif;font-size:20px;line-height:1.2;margin:3px 0;color:#15191e}.muted{color:#6d737b}.amountBox{margin:12px 0;padding:12px 16px;border:1px solid #dfe5eb;border-left:4px solid #42A5F5;border-radius:8px;background:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:16px}.amountLabel{color:#68727d;font-size:9px;text-transform:uppercase;letter-spacing:.7px}.amount{font-size:22px;font-weight:700;color:#15191e;margin-top:2px}.state{border:1px solid #c7d9eb;border-radius:999px;padding:6px 10px;color:#1769aa;background:#eef7ff;font-size:9px;font-weight:700;text-align:center}
    .sectionTitle{font-family:Montserrat,"Helvetica Neue",Arial,sans-serif;font-size:11px;margin:12px 0 5px;color:#20242a}.rows{border-top:1px solid #e4e8ec}.row{display:flex;justify-content:space-between;gap:18px;padding:5px 1px;border-bottom:1px solid #e4e8ec}.row span{color:#6d737b;flex:0 0 34%}.row strong{text-align:right;font-weight:600;white-space:normal;overflow-wrap:anywhere}.total{margin-top:7px;padding-top:7px;border-top:2px solid #20242a;display:flex;justify-content:space-between;font-size:12px;font-weight:700}.disclosure{margin-top:9px;padding:8px 10px;border-radius:6px;background:#f1f5f9;color:#4d5966;font-size:8px}.test{margin:8px 0;padding:6px;border:1px dashed #d29800;color:#805b00;background:#fff8df;text-align:center;font-weight:700;font-size:8px}.footer{margin-top:10px;padding-top:7px;border-top:1px solid #e4e8ec;display:flex;justify-content:space-between;color:#626a73;font-size:8px}.accent{color:#42A5F5;font-weight:700}.access{margin-top:10px;padding:0 9px 8px;border:1px solid #dfe5eb;border-radius:6px}.access .sectionTitle{margin-top:7px}.accessBody{display:flex;align-items:center;gap:14px}.qr{width:112px;height:112px;object-fit:contain;flex:0 0 112px}.qrUnavailable{width:112px;height:112px;flex:0 0 112px;display:flex;align-items:center;justify-content:center;text-align:center;color:#68727d;border:1px dashed #bcc6cf;padding:8px;font-size:8px}.accessInfo{flex:1}.codeLabel{font-size:8px;color:#68727d;text-transform:uppercase;letter-spacing:.5px}.matchCode{display:block;font-size:15px;letter-spacing:1px;margin-top:2px;overflow-wrap:anywhere}.accessInfo p{margin:4px 0;font-size:8px;color:#4d5966}.accessRef{font-size:7px;color:#68727d;overflow-wrap:anywhere}
    </style></head><body><main class="page"><header class="header"><div class="brand">${logo}<div class="brand-note">Pakistan's Gaming &amp; Esports Platform</div></div><div class="doc-kind"><strong>${escapeHtml(title)}</strong>Issued ${escapeHtml(data.createdDate)}</div></header>
    <div class="eyebrow">Booking document</div><h1 class="heading">${escapeHtml(data.title)}</h1><div class="muted">Reference ${escapeHtml(data.reference)}</div>
    <section class="amountBox"><div><div class="amountLabel">${escapeHtml(data.amountLabel || "Amount")}</div><div class="amount">${escapeHtml(data.amount)}</div></div><div class="state">${escapeHtml(data.financialState)}</div></section>
    ${data.isTestDocument ? `<div class="test">TEST DOCUMENT · Synthetic QA data · Not a real payment</div>` : ""}
    <h2 class="sectionTitle">Booking details</h2><div class="rows">${gameRows}${row("Matchroom", data.title)}${venueRows}${row("Session", data.scheduled)}${row("Duration", data.duration)}${row("Seats reserved", data.seats)}</div>
    <h2 class="sectionTitle">Transaction summary</h2><div class="rows">${row("Description", data.title)}${row("Quantity", data.seats)}${row("Amount", data.amount)}${row("Payment method", data.paymentMethod || "MatchHai Wallet")}${row("Financial status", data.financialState)}${paymentReference}</div><div class="total"><span>${escapeHtml(data.totalLabel || "Total")}</span><span>${escapeHtml(data.amount)}</span></div>
    ${access}<div class="disclosure">${escapeHtml(data.disclosure || "This document reflects the booking and financial state shown above at the time it was generated. Reserved funds are not a completed payment; they are held in the MatchHai Wallet until the booking reaches its next financial state.")}</div>
    <footer class="footer"><span>Matchhai — Khelo bina scene ke.</span><span>Keep this document for your records.</span></footer></main></body></html>`;
}
