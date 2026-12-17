// Phase 1 (profile/registration helpers) — Pakistani phone normalize/format/validate.
import {
  normalizePakistaniPhone,
  formatPakistaniPhone,
  isValidPakistaniPhone,
  isPakistaniMobileNetwork,
  PAKISTANI_MOBILE_NETWORK_OPTIONS,
} from "../../src/utils/phoneUtils";
import { normalizePakistaniMobilePhone } from "../../convex/registrationPhone";

describe("normalizePakistaniPhone", () => {
  it("normalizes the common input formats to E164 + digits", () => {
    for (const input of ["03001234567", "+92 300 1234567", "923001234567", "0092 300 1234567"]) {
      const { phoneE164, phoneDigits } = normalizePakistaniPhone(input);
      expect(phoneDigits).toBe("3001234567");
      expect(phoneE164).toBe("+923001234567");
    }
  });

  it("returns empty for invalid/short numbers", () => {
    expect(normalizePakistaniPhone("123").phoneE164).toBe("");
    expect(normalizePakistaniPhone("").phoneDigits).toBe("");
  });
});

describe("isValidPakistaniPhone", () => {
  it("accepts valid 03xx mobile numbers", () => {
    expect(isValidPakistaniPhone("03001234567")).toBe(true);
    expect(isValidPakistaniPhone("+923211234567")).toBe(true);
  });
  it("rejects non-mobile / malformed numbers", () => {
    expect(isValidPakistaniPhone("0211234567")).toBe(false); // does not start with 3
    expect(isValidPakistaniPhone("12345")).toBe(false);
  });
});

describe("formatPakistaniPhone", () => {
  it("formats local 03xx numbers with spacing", () => {
    expect(formatPakistaniPhone("03001234567")).toBe("0300 1234 567");
  });
  it("formats +92 numbers", () => {
    expect(formatPakistaniPhone("+923001234567")).toBe("+92 300 1234 567");
  });
});

describe("Pakistani mobile network routing", () => {
  it("requires an explicit VeevoTech PK route and omits automatic selection", () => {
    expect(PAKISTANI_MOBILE_NETWORK_OPTIONS).toEqual([
      { value: "Mobilink-PK", label: "Jazz / Mobilink" },
      { value: "Zong-PK", label: "Zong" },
      { value: "Telenor-PK", label: "Telenor" },
      { value: "Ufone-PK", label: "Ufone" },
    ]);
    expect(PAKISTANI_MOBILE_NETWORK_OPTIONS.map((option) => option.value)).not.toContain("");
    expect(isPakistaniMobileNetwork("Mobilink-PK")).toBe(true);
    expect(isPakistaniMobileNetwork("carrier.example")).toBe(false);
  });
});

describe("server registration phone normalization", () => {
  it.each([
    ["03001234567", "+923001234567"],
    ["+92 300 1234567", "+923001234567"],
    ["0092-300-1234567", "+923001234567"],
    ["92 300 1234567", "+923001234567"],
    ["3001234567", "+923001234567"],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizePakistaniMobilePhone(input)).toBe(expected);
  });

  it.each(["abc", "+1 202 555 0100", "0212345678", "030012345678", "0300123456"])(
    "rejects non-Pakistani or malformed mobile number %s",
    (input) => {
      expect(normalizePakistaniMobilePhone(input)).toBe("");
    },
  );
});
