import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";

const LAST_ATTEMPT_KEY = "matchhai.payfast.lastSandboxAttempt.v1";

export async function openPayFastLaunch(launchUrl: string, attemptId: string) {
  await SecureStore.setItemAsync(LAST_ATTEMPT_KEY, attemptId, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  return WebBrowser.openBrowserAsync(launchUrl, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN });
}

export async function getLastPayFastAttemptId() {
  return SecureStore.getItemAsync(LAST_ATTEMPT_KEY);
}
