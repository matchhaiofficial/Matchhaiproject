import { Platform } from "react-native";
import { isExpoGoRuntime, isLocalQaEnvironment } from "../lib/runtime/localQa";

type FirebaseMessagingModule = typeof import("@react-native-firebase/messaging");

let firebaseMessagingModulePromise: Promise<FirebaseMessagingModule | null> | null = null;

export async function loadFirebaseMessaging() {
  if (
    Platform.OS === "web"
    || isLocalQaEnvironment()
    || isExpoGoRuntime()
  ) {
    return null;
  }

  if (!firebaseMessagingModulePromise) {
    firebaseMessagingModulePromise = import("@react-native-firebase/messaging")
      .then((module) => module)
      .catch(() => null);
  }

  return firebaseMessagingModulePromise;
}
