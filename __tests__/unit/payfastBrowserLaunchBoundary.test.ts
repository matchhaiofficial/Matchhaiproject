import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx|js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

test("PayFast uses system browser launch and no app WebView checkout surface", () => {
  const appRoot = join(process.cwd(), "app");
  const srcRoot = join(process.cwd(), "src");
  const production = [...sourceFiles(appRoot), ...sourceFiles(srcRoot)];
  const webViewCallers = production.filter((path) => {
    const source = readFileSync(path, "utf8");
    return source.includes("PayFastHostedCheckoutWebView") || source.includes("react-native-webview");
  });
  expect(webViewCallers).toEqual([]);
  const browserLaunch = readFileSync(join(srcRoot, "features", "payments", "payfastBrowserLaunch.ts"), "utf8");
  expect(browserLaunch).toContain("WebBrowser.openBrowserAsync(launchUrl");
  expect(browserLaunch).toContain("SecureStore.setItemAsync");
  const bookingAndChallenge = readFileSync(join(srcRoot, "features", "payments", "PayFastDomainCheckoutPanel.tsx"), "utf8");
  expect(bookingAndChallenge).toContain("api.payments.prepareMyPayFastBookingAttempt");
  expect(bookingAndChallenge).toContain("api.payments.prepareMyPayFastTeamChallengeAttempt");
});
