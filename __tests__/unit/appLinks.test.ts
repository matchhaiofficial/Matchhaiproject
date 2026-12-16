import { resolveQaAndroidAssetLinks } from "../../convex/appLinks";

const fingerprint = "96:72:9A:2C:C9:C9:F9:33:AF:50:8E:4A:70:79:C7:07:45:05:D5:79:A6:02:47:76:F4:2E:C5:B7:C0:F4:DD:D1";

describe("QA Android App Links", () => {
  it("associates only the configured Founder QA package with a valid signing fingerprint", () => {
    expect(resolveQaAndroidAssetLinks("com.ovaisto.matchhai.founderqa", fingerprint)).toEqual([{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.ovaisto.matchhai.founderqa",
        sha256_cert_fingerprints: [fingerprint],
      },
    }]);
  });

  it("continues to support the existing QA package", () => {
    expect(resolveQaAndroidAssetLinks("com.ovaisto.matchhai.qa", fingerprint)?.[0].target.package_name)
      .toBe("com.ovaisto.matchhai.qa");
  });

  it("rejects unknown packages and malformed signing fingerprints", () => {
    expect(resolveQaAndroidAssetLinks("com.example.app", fingerprint)).toBeNull();
    expect(resolveQaAndroidAssetLinks("com.ovaisto.matchhai.founderqa", "not-a-fingerprint")).toBeNull();
  });

  it("normalizes surrounding whitespace from deployment environment values", () => {
    expect(resolveQaAndroidAssetLinks(" com.ovaisto.matchhai.founderqa\r\n", ` ${fingerprint}\n`))
      .toEqual(resolveQaAndroidAssetLinks("com.ovaisto.matchhai.founderqa", fingerprint));
  });
});
