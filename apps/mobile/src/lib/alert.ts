import { Alert, Platform } from "react-native";

export interface AlertButton {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
}

/**
 * `Alert.alert` is a no-op on react-native-web. This wrapper maps a one-button
 * alert to `window.alert` and a confirmation to `window.confirm`, so the same
 * call sites work on native and web.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }

  const text = message ? `${title}\n\n${message}` : title;
  const confirmButton = buttons?.find((button) => button.style !== "cancel");
  const cancelButton = buttons?.find((button) => button.style === "cancel");

  if (buttons && buttons.length > 1 && confirmButton) {
    if (globalThis.confirm?.(text)) {
      confirmButton.onPress?.();
    } else {
      cancelButton?.onPress?.();
    }
    return;
  }

  globalThis.alert?.(text);
  confirmButton?.onPress?.();
}
