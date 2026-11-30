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
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[character] || character));

export function buildBookingReceiptHtml(data: BookingReceiptData) {
  const row = (label: string, value: unknown) => `<div class="row"><span class="label">${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#222;padding:32px}h1{color:#1976d2;margin-bottom:4px}.muted{color:#666}.row{display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding:12px 0}.label{color:#666}.notice{margin-top:24px;padding:12px;background:#f3f7fb}</style></head><body><h1>MatchHai</h1><div class="muted">Booking receipt · ${escapeHtml(data.createdDate)}</div><h2>${escapeHtml(data.title)}</h2>${row("Booking reference", data.reference)}${row("Game / format", data.gameAndFormat)}${row("Venue / branch", data.venueAndBranch)}${row("Scheduled", data.scheduled)}${row("Duration", data.duration)}${row("Seats reserved", data.seats)}${row("Payment method", "MatchHai Wallet")}${row("Amount", data.amount)}${row("Financial state", data.financialState)}${data.paymentReference ? row("Related payment reference", data.paymentReference) : ""}<div class="notice">This receipt reflects the current booking and financial state at the time it was generated. Reserved funds are not a completed payment.</div></body></html>`;
}
