# Signage for Android
Install Signage.apk on Android 6 or later with a current Android System WebView. Open Signage, select Pin display or Open player, and follow the player pairing instructions. Browser pairings are separate. Android Settings > Default apps > Home app lets you select Signage on devices that support a custom launcher.

## Kiosk operation
For an unmanaged display, turn on Android app pinning in Settings, set a device lock PIN, and enable the setting that requires the PIN when unpinning. Follow the Android confirmation. The system shows the device-specific gesture or key combination to unpin. To pin later, press Back in the unpinned player and choose Pin display. After a restart, ordinary screen pinning must be enabled again. Some TV firmware omits screen pinning or Home selection.

For a dedicated managed device, configure your EMM in device-owner mode. Allowlist uk.co.bonappetitcafe.signage for Lock Task and configure its Player activity as the persistent Home app or kiosk startup app. On resume the app requests Lock Task when allowlisted. Use the EMM to release the device from kiosk mode. Test switching apps, reboot, media playback, pairing and operator recovery on your hardware before customer use.

## Building an update
Requires Bash, zip, a JDK with jdk.compiler, Android SDK platform 35 and Android Build Tools 35.0.0. Increase android:versionCode in AndroidManifest.xml. Export BT, ANDROID_JAR, SIGNAGE_KEY and SIGNAGE_KEY_PASS as described in build.sh, then run ./build.sh. The private owner backup contains the release signing key and its password. Store this backup securely and only distribute the APK to devices.

## Version 1.3 (4)

Install over 1.2 without clearing app data. The release uses the same package
and certificate. Keep Android System WebView current. For builds, install the
repository's Node dependencies with npm ci first. build.sh bundles the player
from the current checkout and removes the temporary assets on exit.

The app starts on signage.bonappetitcafe.co.uk to preserve installed pairings.
Back → Switch studio selects ligera-synergy-signage.vercel.app. Pair separately
on each origin. The built-in player starts without a network, even without a
controlling service worker. Connect once and wait for the save confirmation
before disconnecting. Storage eviction and clearing app data remove cached
media. Web pages need a network. A studio must support Wi-Fi transfer and
provide the business key before the in-player encrypted WebRTC flow can run.

### Direct import for a trusted private Wi-Fi network

This optional local override is independent of studio accounts. Anyone with
physical access to an unpinned display can operate it. Keep public displays
pinned or managed. Use Studio's encrypted WebRTC transfer for sensitive media.
Do not use the local HTTP page on public, shared or untrusted networks.

1. Unpin the display. Press Back, then Receive over Wi-Fi. Connect both devices
   to the same private Wi-Fi network with client isolation off.
2. Open the exact http:// address and port on the display in a browser. Enter
   the eight-digit code. Select up to 30 JPEG, PNG, WebP, MP4 or WebM files
   (250 MiB each, 512 MiB including headers). Keep both devices open.
3. Check the sender address and count on the display before choosing Replace
   and play. The listener closes after one upload, cancellation, leaving the
   app, 24 connections or five minutes. It cannot serve the saved files.
4. Images display for 10 seconds. Videos play muted to the end. Device codec
   support varies. The local override survives app restarts. Back → Return to
   studio restores the paired player. Back → Play local playlist recalls the
   import. Local files remain in app-private storage until replaced or app
   data is cleared. Never clear data unless you are ready to pair again.

### Verification

With a JDK, from signage-android run

    javac -d /tmp/signage-test src/LocalTransfer.java test/TransferTest.java
    java -ea -cp /tmp/signage-test uk.co.bonappetitcafe.signage.TransferTest

On the intended hardware check an in-place upgrade, a cold offline restart,
video play through a loop, a rejected and an interrupted upload, a successful
replacement and return to studio. Check revocation after reconnecting.
