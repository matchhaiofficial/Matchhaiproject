import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AppButton, AppCard } from "../../components/AppPrimitives";
import { COLORS, FONTS } from "../../theme";

export type ChallengeRefundRepairResult = FunctionReturnType<typeof api.teamChallenges.repairRejectedRefundsForCaptain>;

// Mount with the owner as React key. Each press requests one bounded command;
// no automatic continuation loop or client-supplied refund amount/reference.
export default function ChallengeRefundRecovery({ actorUid, onResult, initialError = false }: {
  actorUid: Id<"users">;
  onResult: (result: ChallengeRefundRepairResult) => void;
  initialError?: boolean;
}) {
  const repair = useMutation(api.teamChallenges.repairRejectedRefundsForCaptain);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function recover() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await repair({ actorUid });
      if (mounted.current) onResult(result);
    } catch {
      if (mounted.current) setError(true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return <AppCard style={styles.card}>
    <Text style={styles.title}>Challenge refunds</Text>
    <Text style={styles.body}>Some rejected challenges still need a refund check.</Text>
    <AppButton accessibilityRole="button" disabled={busy} loading={busy} onPress={() => void recover()}>Check remaining refunds</AppButton>
    {(initialError || error) && <Text accessibilityRole="alert" style={styles.body}>{error ? "Could not confirm these refunds. Try again or contact support for a review." : "We could not confirm whether rejected challenge refunds finished."}</Text>}
  </AppCard>;
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  title: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 16 },
  body: { color: COLORS.textSecondary, fontFamily: FONTS.interRegular, fontSize: 14 },
});
