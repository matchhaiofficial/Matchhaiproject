export type BookingSupportEvidenceMimeType = "image/jpeg" | "image/png" | "image/webp";

export function inspectBookingSupportEvidence(bytes: Uint8Array): {
  mimeType: BookingSupportEvidenceMimeType;
  width: number;
  height: number;
} | null {
  const ascii = (start: number, value: string) => value.split("").every((char, index) => bytes[start + index] === char.charCodeAt(0));
  let mimeType: BookingSupportEvidenceMimeType | null = null;
  let width = 0;
  let height = 0;
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(1, "PNG\r\n\x1a\n")) {
    mimeType = "image/png";
    width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
  } else if (bytes.length >= 30 && ascii(0, "RIFF") && ascii(8, "WEBP")) {
    mimeType = "image/webp";
    if (ascii(12, "VP8X")) {
      width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
      height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    } else if (ascii(12, "VP8 ") && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    } else if (ascii(12, "VP8L") && bytes[20] === 0x2f) {
      width = 1 + bytes[21] + ((bytes[22] & 0x3f) << 8);
      height = 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10);
    }
  } else if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    mimeType = "image/jpeg";
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        break;
      }
      offset += segmentLength;
    }
  }
  if (!mimeType || width <= 0 || height <= 0 || width > 4096 || height > 4096 || width * height > 16_777_216) return null;
  return { mimeType, width, height };
}
