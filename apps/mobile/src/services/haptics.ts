import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export async function triggerLightHaptic(reducedMotion = false): Promise<void> {
  if (Platform.OS === "web" || reducedMotion) return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Ignore on simulators or unsupported devices
  }
}

export async function triggerSuccessHaptic(reducedMotion = false): Promise<void> {
  if (Platform.OS === "web" || reducedMotion) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Ignore on simulators or unsupported devices
  }
}
