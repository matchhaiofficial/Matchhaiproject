jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "storeClient" },
  ExecutionEnvironment: { StoreClient: "storeClient" },
}));

jest.mock("@react-native-firebase/messaging", () => {
  throw new Error("Firebase messaging should not load in local QA");
});

describe("local QA provider boundary", () => {
  const originalEnvironment = process.env.EXPO_PUBLIC_ENV;

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.EXPO_PUBLIC_ENV;
    } else {
      process.env.EXPO_PUBLIC_ENV = originalEnvironment;
    }
    jest.resetModules();
  });

  it("recognizes the local environment and Expo Go runtime", () => {
    process.env.EXPO_PUBLIC_ENV = " LOCAL ";
    const { isLocalQaEnvironment, isExpoGoRuntime } = require("../../src/lib/runtime/localQa");

    expect(isLocalQaEnvironment()).toBe(true);
    expect(isExpoGoRuntime()).toBe(true);
  });

  it("does not load Firebase messaging in local QA", async () => {
    process.env.EXPO_PUBLIC_ENV = "local";
    const { loadFirebaseMessaging } = require("../../src/services/firebaseMessaging");

    await expect(loadFirebaseMessaging()).resolves.toBeNull();
  });
});
