const ALLOWED_QA_ANDROID_PACKAGES = new Set([
  "com.ovaisto.matchhai.qa",
  "com.ovaisto.matchhai.founderqa",
]);

export function resolveQaAndroidAssetLinks(packageNameInput: string, fingerprintInput: string) {
  const packageName = packageNameInput.trim();
  if (!ALLOWED_QA_ANDROID_PACKAGES.has(packageName)) return null;
  const fingerprint = fingerprintInput.trim().toUpperCase();
  if (!/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) return null;
  return [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: packageName,
      sha256_cert_fingerprints: [fingerprint],
    },
  }];
}
