import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useToast } from "./useToast";

export function usePlayerBlockAction(options: { onBlocked?: (targetUid: string) => void } = {}) {
  const blockUser = useMutation(api.social.blockUser);
  const { showToast, hideToast } = useToast();
  const flowRef = useRef<{ targetUid: string; phase: "confirming" | "working" } | null>(null);

  const confirmBlock = useCallback((targetUid: string, targetName = "this player") => {
    if (!targetUid || flowRef.current) return;
    flowRef.current = { targetUid, phase: "confirming" };
    Alert.alert(
      "Block this player?",
      `Block ${targetName}? Neither of you will appear in the other's ordinary player discovery or hosted matchrooms, and neither can newly join a matchroom containing the other. Existing confirmed bookings and financial obligations are not automatically cancelled. You can unblock this player from Profile Settings.`,
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => {
            if (flowRef.current?.targetUid === targetUid && flowRef.current.phase === "confirming") {
              flowRef.current = null;
            }
          },
        },
        {
          text: "Block player",
          style: "destructive",
          onPress: async () => {
            if (flowRef.current?.targetUid !== targetUid || flowRef.current.phase !== "confirming") return;
            flowRef.current = { targetUid, phase: "working" };
            showToast({ type: "info", title: "Blocking player", message: "Applying your privacy settings…", autoHide: false });
            try {
              await blockUser({ blockedUserId: targetUid as Id<"users"> });
              options.onBlocked?.(targetUid);
              hideToast();
              showToast({ type: "success", title: "Player blocked", message: "You can manage blocked players from Profile Settings." });
            } catch {
              hideToast();
              showToast({ type: "error", title: "Could not block player", message: "Please try again." });
            } finally {
              if (flowRef.current?.targetUid === targetUid) flowRef.current = null;
            }
          },
        },
      ],
      { cancelable: false },
    );
  }, [blockUser, hideToast, options.onBlocked, showToast]);

  return { confirmBlock };
}
