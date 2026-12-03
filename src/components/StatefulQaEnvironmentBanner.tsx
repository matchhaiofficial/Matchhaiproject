import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

const EXPECTED_DEPLOYMENT_ID = String(
  process.env.EXPO_PUBLIC_QA_DEPLOYMENT_ID || "",
).trim();

export default function StatefulQaEnvironmentBanner() {
  const identity = useQuery(
    api.qaStatefulIdentity.getEnvironment,
    EXPECTED_DEPLOYMENT_ID ? {} : "skip",
  );

  if (
    !__DEV__
    || !EXPECTED_DEPLOYMENT_ID
    || identity?.deploymentId !== EXPECTED_DEPLOYMENT_ID
    || identity.environment !== "disposable-local"
    || identity.sitePort !== 3221
  ) {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.container}>
      <Text accessibilityLabel={`Stateful QA deployment ${EXPECTED_DEPLOYMENT_ID}`} style={styles.label}>
        DISPOSABLE LOCAL QA · {EXPECTED_DEPLOYMENT_ID}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 48,
    left: 8,
    right: 8,
    zIndex: 9999,
    elevation: 9999,
    alignItems: "center",
  },
  label: {
    overflow: "hidden",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    color: "#102014",
    backgroundColor: "#8df0a8",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
});
