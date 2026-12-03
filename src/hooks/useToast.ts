// src/hooks/useToast.ts
import { useCallback } from "react";
import Toast from "react-native-toast-message";
import { sanitizeToastMessage } from "../utils/userFacingErrors";

type ToastType = "success" | "error" | "info" | "warning" | "delete";

interface ShowToastOptions {
  type?: ToastType;
  title?: string;
  message: string;
  autoHide?: boolean;
  visibilityTime?: number;
}

export function useToast() {
  const showToast = useCallback(
    ({ type = "info", title, message, autoHide = true, visibilityTime = 3500 }: ShowToastOptions) => {
      let mappedType: string = type;

      // App types map directly to toastConfig keys.
      if (type === "warning") {
        mappedType = "warning"; // use dedicated warning variant
      }
      if (type === "delete") {
        mappedType = "delete";
      }

      Toast.show({
        type: mappedType, // "success" | "error" | "warning" | "delete"
        text1: title,
        text2: sanitizeToastMessage(message),
        visibilityTime,
        autoHide,
        position: "bottom",
      });
    },
    []
  );

  const hideToast = useCallback(() => {
    Toast.hide();
  }, []);

  return { showToast, hideToast };
}
