# Signage for Android
Install Signage.apk on Android 6 or later with a current Android System WebView. Open Signage, select Pin display or Open player, and follow the player pairing instructions. Browser pairings are separate. Android Settings > Default apps > Home app lets you select Signage on devices that support a custom launcher.

## Kiosk operation
For an unmanaged display, turn on Android app pinning in Settings, set a device lock PIN, and enable the setting that requires the PIN when unpinning. Follow the Android confirmation. The system shows the device-specific gesture or key combination to unpin. To pin later, press Back in the unpinned player and choose Pin display. After a restart, ordinary screen pinning must be enabled again. Some TV firmware omits screen pinning or Home selection.

For a dedicated managed device, configure your EMM in device-owner mode. Allowlist uk.co.bonappetitcafe.signage for Lock Task and configure its Player activity as the persistent Home app or kiosk startup app. On resume the app requests Lock Task when allowlisted. Use the EMM to release the device from kiosk mode. Test switching apps, reboot, media playback, pairing and operator recovery on your hardware before customer use.

## Building an update
Requires Bash, zip, a JDK with jdk.compiler, Android SDK platform 35 and Android Build Tools 35.0.0. Increase android:versionCode in AndroidManifest.xml. Export BT, ANDROID_JAR, SIGNAGE_KEY and SIGNAGE_KEY_PASS as described in build.sh, then run ./build.sh. The private owner backup contains the release signing key and its password. Store this backup securely and only distribute the APK to devices.
