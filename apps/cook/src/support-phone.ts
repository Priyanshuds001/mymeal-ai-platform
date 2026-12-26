import { Linking } from "react-native";

/** The admin team's number, set when the app is built (EXPO_PUBLIC_SUPPORT_PHONE). Without one, no call button is shown. */
export const SUPPORT_PHONE = process.env.EXPO_PUBLIC_SUPPORT_PHONE?.trim() || null;

/** Opens the phone's dialler. False when this device cannot call. */
export const callSupport = () => Linking.openURL(`tel:${SUPPORT_PHONE?.replace(/[^+\d]/g, "")}`).then(() => true, () => false);
