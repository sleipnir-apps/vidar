import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { labels } from "@/i18n/labels.fr";

export const REST_CHANNEL_ID = "rest-timer";

let configured = false;
let scheduledId: string | null = null;

/**
 * Android needs a high-importance channel before the permission prompt, and
 * iOS needs the notification handler for a foreground banner.
 */
export async function configureRestNotifications(): Promise<boolean> {
  if (!configured) {
    configured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
        name: labels.session.restChannelName,
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
        vibrationPattern: [0, 250, 250, 250],
      });
    }
  }

  const existing = await Notifications.getPermissionsAsync();
  if (existing.status === "granted") return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.status === "granted";
}

/** Replaces the single active rest notification. */
export async function scheduleRestNotification(endsAtMs: number, body: string): Promise<void> {
  await cancelRestNotification();
  if (endsAtMs <= Date.now()) return;
  scheduledId = await Notifications.scheduleNotificationAsync({
    content: {
      title: labels.session.restDoneTitle,
      body,
      sound: "default",
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(endsAtMs),
      channelId: REST_CHANNEL_ID,
    },
  });
}

export async function cancelRestNotification(): Promise<void> {
  if (!scheduledId) return;
  const id = scheduledId;
  scheduledId = null;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}
