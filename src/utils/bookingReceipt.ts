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
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[character] || character));

export function buildBookingReceiptHtml(data: BookingReceiptData) {
  const row = (label: string, value: unknown) => `<div class="row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  const logo = data.logoUri
    ? `<img class="logo" src="${escapeHtml(data.logoUri)}" alt="MatchHai" />`
    : `<div class="wordmark">MATCHHAI</div>`;
  const paymentReference = data.paymentReference ? row("Payment reference", data.paymentReference) : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#fff;color:#20242a;font-family:Inter,"Montserrat",Arial,sans-serif;font-size:11px;line-height:1.45}
    .page{max-width:760px;margin:0 auto;padding:0 42px 34px}.header{margin:0 -42px 28px;padding:22px 42px 24px;background:#121212;color:#fdfdfd;border-bottom:5px solid #42A5F5;display:flex;align-items:center;justify-content:space-between;gap:20px}
    .brand{display:flex;align-items:center;gap:14px}.logo{width:82px;height:82px;object-fit:cover;object-position:center 38%}.wordmark{font-weight:800;letter-spacing:2px;color:#fdfdfd;font-size:20px}.brand-note{color:#aaa;font-size:9px;letter-spacing:1.2px;text-transform:uppercase;margin-top:2px}.doc-kind{text-align:right;color:#aaa;font-size:10px}.doc-kind strong{display:block;color:#fff;font-size:15px;margin-bottom:3px}
    .eyebrow{color:#55708b;text-transform:uppercase;letter-spacing:1.1px;font-size:9px;font-weight:700}.heading{font-family:Montserrat,Arial,sans-serif;font-size:23px;line-height:1.2;margin:5px 0 4px;color:#15191e}.muted{color:#6d737b}.amountBox{margin:22px 0 20px;padding:18px 20px;border:1px solid #dfe5eb;border-left:4px solid #42A5F5;border-radius:8px;background:#f8fafc;display:flex;justify-content:space-between;align-items:center;gap:16px}.amountLabel{color:#68727d;font-size:10px;text-transform:uppercase;letter-spacing:.8px}.amount{font-size:25px;font-weight:700;color:#15191e;margin-top:2px}.state{border:1px solid #c7d9eb;border-radius:999px;padding:7px 11px;color:#1769aa;background:#eef7ff;font-size:10px;font-weight:700;text-align:center}
    .sectionTitle{font-family:Montserrat,Arial,sans-serif;font-size:12px;margin:20px 0 7px;color:#20242a}.rows{border-top:1px solid #e4e8ec}.row{display:flex;justify-content:space-between;gap:22px;padding:9px 1px;border-bottom:1px solid #e4e8ec}.row span{color:#6d737b;flex:0 0 36%}.row strong{text-align:right;font-weight:600;white-space:normal;overflow-wrap:anywhere}.total{margin-top:12px;padding-top:12px;border-top:2px solid #20242a;display:flex;justify-content:space-between;font-size:14px;font-weight:700}.disclosure{margin-top:21px;padding:11px 13px;border-radius:6px;background:#f1f5f9;color:#4d5966;font-size:9px}.test{margin-top:12px;padding:8px;border:1px dashed #d29800;color:#805b00;background:#fff8df;text-align:center;font-weight:700;font-size:9px}.footer{margin-top:26px;padding-top:12px;border-top:1px solid #e4e8ec;display:flex;justify-content:space-between;color:#7a8189;font-size:9px}.accent{color:#258bd1;font-weight:700}
    </style></head><body><main class="page"><header class="header"><div class="brand">${logo}<div><div class="brand-note">Play together</div><div class="accent">MATCHHAI GAMING</div></div></div><div class="doc-kind"><strong>${escapeHtml(data.documentTitle || "Booking Confirmation")}</strong>Issued ${escapeHtml(data.createdDate)}</div></header>
    <div class="eyebrow">Booking document</div><h1 class="heading">${escapeHtml(data.title)}</h1><div class="muted">Reference ${escapeHtml(data.reference)}</div>
    <section class="amountBox"><div><div class="amountLabel">Total amount</div><div class="amount">${escapeHtml(data.amount)}</div></div><div class="state">${escapeHtml(data.financialState)}</div></section>
    ${data.isTestDocument ? `<div class="test">TEST DOCUMENT · Synthetic QA data · Not a real payment</div>` : ""}
    <h2 class="sectionTitle">Booking details</h2><div class="rows">${row("Game / format", data.gameAndFormat)}${row("Venue / branch", data.venueAndBranch)}${row("Session", data.scheduled)}${row("Duration", data.duration)}${row("Seats reserved", data.seats)}</div>
    <h2 class="sectionTitle">Transaction summary</h2><div class="rows">${row("Matchroom booking", data.title)}${row("Payment method", data.paymentMethod || "MatchHai Wallet")}${row("Financial status", data.financialState)}${paymentReference}</div><div class="total"><span>Total</span><span>${escapeHtml(data.amount)}</span></div>
    <div class="disclosure">${escapeHtml(data.disclosure || "This document reflects the booking and financial state shown above at the time it was generated. Reserved funds are not a completed payment; they are held in the MatchHai Wallet until the booking reaches its next financial state.")}</div>
    <footer class="footer"><span>MatchHai · Gaming, matched.</span><span>Keep this document for your records.</span></footer></main></body></html>`;
}
