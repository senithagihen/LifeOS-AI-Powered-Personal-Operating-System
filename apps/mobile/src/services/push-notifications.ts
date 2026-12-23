import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { MobileApiClient } from "./api-client";

export async function registerExpoPushDevice(api: MobileApiClient): Promise<{
  granted: boolean;
  registered: boolean;
}> {
  if (Platform.OS === "web" || !Device.isDevice) {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === "granted") {
      return { granted: true, registered: false };
    }
    const requested = await Notifications.requestPermissionsAsync();
    return { granted: requested.status === "granted", registered: false };
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== "granted") {
    return { granted: false, registered: false };
  }

  const tokenResult = await Notifications.getExpoPushTokenAsync();
  const platform = Platform.OS === "ios" ? "IOS" : "ANDROID";
  await api.post("/notifications/devices", {
    expoPushToken: tokenResult.data,
    platform,
  });

  return { granted: true, registered: true };
}
