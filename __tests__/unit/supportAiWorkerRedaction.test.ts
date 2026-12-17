import { redactSupportText } from "../../workers/support-ai-worker";

describe("Support AI input redaction", () => {
  test.each(["+92 300 123 4567", "+923001234567", "03001234567", "300-123-4567"])(
    "redacts Pakistan mobile format %s",
    (phone) => {
      expect(redactSupportText(`Please call me at ${phone}`)).not.toContain(phone);
      expect(redactSupportText(`Please call me at ${phone}`)).toContain("[redacted-phone]");
    },
  );

  test("redacts email and explicit secret fields", () => {
    const safe = redactSupportText("email me at player@example.com; OTP: 123456; token=private-token");
    expect(safe).not.toMatch(/player@example\.com|123456|private-token/);
    expect(safe).toContain("[redacted-email]");
    expect(safe).toContain("[redacted-secret]");
  });
});
