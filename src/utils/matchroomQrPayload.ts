/** Authoritative public lobby deep-link payload shared by lobby and receipts. */
export function buildMatchroomQrPayload(matchroomId: string | null | undefined) {
  return matchroomId ? `matchhai://matchrooms/${matchroomId}` : "";
}
