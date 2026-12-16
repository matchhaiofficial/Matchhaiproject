import {
  verifyPayFastIpnValidationHash,
  verifyPayFastStaticQrValidationData,
} from "../../convex/payfastIpnVerifier";

// Published SHA-256 examples from PayFast IPN Integration Guide v1.2, §§6.1-6.2.
const common = {
  basketId: "BAS-01",
  merchantSecretKey: "jdnkaabcks",
  merchantId: "102",
  errorCode: "000",
  validationHash: "e8192a7554dd699975adf39619c703a492392edf5e416a61e183866ecdf6a2a2",
};

const staticQr = {
  basketId: "BAS-01",
  merchantSecretKey: "jdnkaabcks",
  merchantId: "102",
  errorCode: "000",
  validationHash: common.validationHash,
  transactionId: "ea5fb1f7-7bcd-4d6a-a091-df1960cb6673",
  transactionAmount: "5",
  validationData: "bc007b11afba73ce39e514f4a6f49b7a567957941fbe7f3a5ebb2aee7070cc22",
};

describe("PayFast IPN hash verification primitives", () => {
  test("matches the published standard validation_hash vector", async () => {
    await expect(verifyPayFastIpnValidationHash(common)).resolves.toBe(true);
  });

  test("accepts uppercase hex encoding of the same digest", async () => {
    await expect(verifyPayFastIpnValidationHash({
      ...common,
      validationHash: common.validationHash.toUpperCase(),
    })).resolves.toBe(true);
  });

  test.each([
    ["basket ID", { basketId: "BAS-02" }],
    ["merchant key", { merchantSecretKey: "wrong-key" }],
    ["merchant ID", { merchantId: "103" }],
    ["error code", { errorCode: "001" }],
  ])("rejects a modified %s", async (_label, changed) => {
    await expect(verifyPayFastIpnValidationHash({ ...common, ...changed })).resolves.toBe(false);
  });

  test.each(["", "not-a-hash", "e819a7554dd699975adf39619c703a492392edf5e416a61e183866ecdf6a2a2", "0".repeat(64)])(
    "rejects malformed or incorrect validation_hash %s",
    async (validationHash) => {
      await expect(verifyPayFastIpnValidationHash({ ...common, validationHash })).resolves.toBe(false);
    },
  );

  test("matches the published Static QR validation_data vector", async () => {
    await expect(verifyPayFastStaticQrValidationData(staticQr)).resolves.toBe(true);
  });

  test.each([
    ["transaction ID", { transactionId: "another-transaction" }],
    ["exact amount string", { transactionAmount: "5.00" }],
    ["merchant key", { merchantSecretKey: "wrong-key" }],
  ])("rejects a modified Static QR %s", async (_label, changed) => {
    await expect(verifyPayFastStaticQrValidationData({ ...staticQr, ...changed })).resolves.toBe(false);
  });

  test("rejects unbounded/control-character inputs before hashing", async () => {
    await expect(verifyPayFastIpnValidationHash({ ...common, basketId: "basket\nforged" })).resolves.toBe(false);
    await expect(verifyPayFastStaticQrValidationData({ ...staticQr, transactionAmount: "x".repeat(65) })).resolves.toBe(false);
  });
});
