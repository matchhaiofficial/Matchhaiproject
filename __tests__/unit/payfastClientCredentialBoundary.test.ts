import { readdirSync, readFileSync } from "fs";
import path from "path";

const CLIENT_SOURCE_ROOTS = [
  path.resolve(__dirname, "../../app"),
  path.resolve(__dirname, "../../src"),
];
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".json"]);
const PAYFAST_CREDENTIAL_REFERENCE = /\b(?:EXPO_PUBLIC_)?PAYFAST_(?=[A-Z0-9_]*(?:SECURED?_?KEY|SECRET|PRIVATE_?KEY|API_?KEY|PASSWORD|CREDENTIALS?)(?:_|\b))[A-Z0-9_]+\b/;

function sourceFilesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(entryPath);
    return entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name)) ? [entryPath] : [];
  });
}

describe("PayFast client credential boundary", () => {
  it("keeps merchant credential environment references out of app and source code", () => {
    const references = CLIENT_SOURCE_ROOTS.flatMap(sourceFilesUnder).flatMap((filePath) => {
      const source = readFileSync(filePath, "utf8");
      return PAYFAST_CREDENTIAL_REFERENCE.test(source) ? [path.relative(process.cwd(), filePath)] : [];
    });

    expect(references).toEqual([]);
  });

  it.each([
    "PAYFAST_SANDBOX_SECURED_KEY",
    "EXPO_PUBLIC_PAYFAST_SECRET_KEY",
    "PAYFAST_SECRET_KEY_PROD",
    "PAYFAST_PRIVATEKEY",
    "PAYFAST_APIKEY",
    "PAYFAST_PASSWORD",
    "PAYFAST_CREDENTIAL",
  ])("detects credential-like reference %s", (reference) => {
    expect(PAYFAST_CREDENTIAL_REFERENCE.test(reference)).toBe(true);
  });

  it("allows the non-secret development UI flag", () => {
    expect(PAYFAST_CREDENTIAL_REFERENCE.test("EXPO_PUBLIC_PAYFAST_SANDBOX_UI_ENABLED")).toBe(false);
  });
});
