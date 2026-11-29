import { Alert } from "react-native";

import { choose, confirm } from "../../../src/ui/confirm";

type ConfirmClearHistoryParams = {
  count: number;
  onConfirm: () => Promise<void> | void;
};

type ShowCounterOfferAcceptedParams = {
  locked?: boolean;
  matchroomId?: string;
  openMatchroom: (matchroomId?: string) => void;
};

export function getCounterOfferPendingNotice(acceptedCount: number, requiredCount: number) {
  if (requiredCount > 0 && acceptedCount >= requiredCount) {
    return {
      title: "Responses recorded",
      message: "The captains selected different proposed times. The schedule has not been approved.",
    };
  }
  const progress = requiredCount > 0 ? ` ${acceptedCount} of ${requiredCount} captains have accepted.` : "";
  return {
    title: "Response recorded",
    message: `Your response has been recorded. Waiting for the other captain to accept the proposed time.${progress}`,
  };
}

export function confirmClearHistory({
  count,
  onConfirm,
}: ConfirmClearHistoryParams) {
  void confirm({
    title: "Clear All History",
    message: `Are you sure you want to archive ${count} notification(s)?`,
    cancelText: "Cancel",
    confirmText: "Clear All",
  }).then((confirmed) => {
    if (confirmed) {
      void onConfirm();
    }
  });
}

export function showCounterOfferAccepted({
  locked,
  matchroomId,
  openMatchroom,
}: ShowCounterOfferAcceptedParams) {
  if (matchroomId) {
    void choose({
      title: "Counter-offer approved",
      message: locked
        ? "All required captains accepted the proposed time. The matchroom is now locked."
        : "All required captains accepted the proposed time. The booking is still awaiting its next venue step.",
      cancelText: "OK",
      choices: [{ key: "view_matchroom", text: "View Matchroom" }],
    }).then((action) => {
      if (action === "view_matchroom") {
        openMatchroom(matchroomId);
      }
    });
    return;
  }

  Alert.alert(
    "Counter-offer approved",
    locked
      ? "All required captains accepted the proposed time. The matchroom is now locked."
      : "All required captains accepted the proposed time. The booking is still awaiting its next venue step.",
    [{ text: "OK" }],
  );
}
