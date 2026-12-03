import Constants, { ExecutionEnvironment } from "expo-constants";

export function isLocalQaEnvironment(): boolean {
  return String(process.env.EXPO_PUBLIC_ENV || "").trim().toLowerCase() === "local";
}

export function isExpoGoRuntime(): boolean {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}
