// Fork releases need their own signed APK channel. Keep automatic discovery off
// until that channel is published; never offer an upstream DS Bot replacement.
export const WORKBENCH_UPDATES_ENABLED = process.env.EXPO_PUBLIC_WORKBENCH_UPDATES === '1'
