#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
node bundle.mjs
trap 'rm -f assets/android-player.{html,js}' EXIT
: "${BT:?Set BT to Android SDK build-tools/35.0.0}"
: "${ANDROID_JAR:?Set ANDROID_JAR to platforms/android-35/android.jar}"
: "${SIGNAGE_KEY:?Set SIGNAGE_KEY to the absolute path of your signing keystore}"
: "${SIGNAGE_KEY_PASS:?Set the signing password}"
out=$(mktemp -d)
trap 'rm -rf "$out"; rm -f assets/android-player.{html,js}' EXIT
mkdir -p "$out/classes" "$out/dex"
"$BT/aapt2" compile --dir res -o "$out/res.zip"
"$BT/aapt2" link -A assets -o "$out/base.apk" -I "$ANDROID_JAR" --manifest AndroidManifest.xml "$out/res.zip"
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -bootclasspath "$ANDROID_JAR:$BT/core-lambda-stubs.jar" -d "$out/classes" src/*.java
(cd "$out/classes" && zip -qr "$out/classes.jar" .)
"$BT/d8" --min-api 23 --lib "$ANDROID_JAR" --output "$out/dex" "$out/classes.jar"
(cd "$out/dex" && zip -0q "$out/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
"$BT/apksigner" sign --ks "$SIGNAGE_KEY" --ks-pass env:SIGNAGE_KEY_PASS --out Signage.apk "$out/aligned.apk"
"$BT/apksigner" verify --verbose Signage.apk
