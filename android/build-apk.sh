#!/usr/bin/env bash
# Manual CLI Android APK builder & signer for TMG Studio.
# Uses aapt2 -> javac -> d8 -> zip -> zipalign -> apksigner (no Android Studio, no Gradle).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
source "$SCRIPT_DIR/android.conf"

MODE="debug"
for arg in "$@"; do
  case "$arg" in
    --debug) MODE="debug" ;;
    --release) MODE="release" ;;
    *) echo "Usage: $0 [--debug|--release]" >&2; exit 1 ;;
  esac
done

# Locate minimal SDK CLI tools
SDK_DIR="${ANDROID_HOME:-$SCRIPT_DIR/.sdk}"
if [[ ! -d "$SDK_DIR" ]]; then
  SDK_DIR="$HOME/.local/share/android-sdk-minimal"
fi

BT_DIR="$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION"
ANDROID_JAR="$SDK_DIR/platforms/$PLATFORM_VERSION/android.jar"

AAPT2="$BT_DIR/aapt2"
D8="$BT_DIR/d8"
ZIPALIGN="$BT_DIR/zipalign"
APKSIGNER="$BT_DIR/apksigner"

for tool in "$AAPT2" "$D8" "$ZIPALIGN" "$APKSIGNER"; do
  if [[ ! -x "$tool" ]]; then
    echo "Missing Android build tool: $tool" >&2
    echo "Run ./android/setup-sdk.sh first." >&2
    exit 1
  fi
done
if [[ ! -f "$ANDROID_JAR" ]]; then
  echo "Missing android.jar: $ANDROID_JAR" >&2
  exit 1
fi

VERSION_NAME="$(tr -d '[:space:]' < "$ROOT_DIR/APP_VERSION")"
IFS='.' read -r V_MAJ V_MIN V_PAT <<< "$VERSION_NAME"
VERSION_CODE=$(( 10#${V_MAJ:-1} * 10000 + 10#${V_MIN:-0} * 100 + 10#${V_PAT:-0} ))

BUILD_DIR="$SCRIPT_DIR/build"
ASSETS_STAGE="$BUILD_DIR/assets/tmg"
GEN_DIR="$BUILD_DIR/gen"
CLASSES_DIR="$BUILD_DIR/classes"
DEX_DIR="$BUILD_DIR/dex"
OUT_DIR="$ROOT_DIR/dist/android"

rm -rf "$BUILD_DIR"
mkdir -p "$ASSETS_STAGE" "$GEN_DIR" "$CLASSES_DIR" "$DEX_DIR" "$OUT_DIR"

echo "==> [1/8] Staging TMG web & engine assets (v$VERSION_NAME / code $VERSION_CODE)..."
copy_filtered() {
  local src="$1"
  local dst="$2"
  mkdir -p "$dst"
  python3 - "$src" "$dst" << 'PY'
import os, shutil, sys
src, dst = sys.argv[1], sys.argv[2]
skip_dirs = {'.git', 'node_modules', 'website', 'tests'}
for root, dirs, files in os.walk(src):
    dirs[:] = [d for d in dirs if d not in skip_dirs]
    rel = os.path.relpath(root, src)
    target_dir = dst if rel == '.' else os.path.join(dst, rel)
    os.makedirs(target_dir, exist_ok=True)
    for f in files:
        dest_name = 'DOT_' + f[1:] if f.startswith('.') else f
        shutil.copy2(os.path.join(root, f), os.path.join(target_dir, dest_name))
PY
}

copy_filtered "$ROOT_DIR/public" "$ASSETS_STAGE/public"
copy_filtered "$ROOT_DIR/tool" "$ASSETS_STAGE/tool"
copy_filtered "$ROOT_DIR/TME" "$ASSETS_STAGE/TME"
copy_filtered "$ROOT_DIR/TSL" "$ASSETS_STAGE/TSL"
cp "$ROOT_DIR/api.json" "$ASSETS_STAGE/api.json"
cp "$ROOT_DIR/tsl-api.json" "$ASSETS_STAGE/tsl-api.json"
cp "$ROOT_DIR/APP_VERSION" "$ASSETS_STAGE/APP_VERSION"
cp "$SCRIPT_DIR/js-bridge/engine-host.html" "$ASSETS_STAGE/engine-host.html"
cp "$SCRIPT_DIR/assets-extra/android.css" "$ASSETS_STAGE/android.css"
cp "$SCRIPT_DIR/assets-extra/android-tool.css" "$ASSETS_STAGE/android-tool.css"
cp "$SCRIPT_DIR/assets-extra/android-tool.js" "$ASSETS_STAGE/android-tool.js"
cp "$SCRIPT_DIR/assets-extra/android-ui.js" "$ASSETS_STAGE/android-ui.js"
cp "$SCRIPT_DIR/assets-extra/android-update.js" "$ASSETS_STAGE/android-update.js"
printf '%s-%s\n' "$VERSION_NAME" "$(date -u +%Y%m%dT%H%M%SZ)" > "$ASSETS_STAGE/android_build_id.txt"

echo "==> [2/8] Compiling Android resources with aapt2..."
"$AAPT2" compile --dir "$SCRIPT_DIR/res" -o "$BUILD_DIR/res.zip"

echo "==> [3/8] Linking resources, manifest, and assets with aapt2..."
"$AAPT2" link \
  -o "$BUILD_DIR/app-unaligned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$SCRIPT_DIR/AndroidManifest.xml" \
  --java "$GEN_DIR" \
  -A "$BUILD_DIR/assets" \
  --min-sdk-version "$MIN_SDK" \
  --target-sdk-version "$TARGET_SDK" \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  "$BUILD_DIR/res.zip"

echo "==> [4/8] Compiling Java sources with javac (--release 11)..."
JAVA_SRCS=()
while IFS= read -r -d '' f; do
  JAVA_SRCS+=("$f")
done < <(find "$GEN_DIR" "$SCRIPT_DIR/src" -name '*.java' -print0)

javac --release 11 \
  -Xlint:unchecked \
  -classpath "$ANDROID_JAR" \
  -d "$CLASSES_DIR" \
  "${JAVA_SRCS[@]}"

echo "==> [5/8] Converting .class files to Dalvik bytecode (classes.dex) with d8..."
CLASS_FILES=()
while IFS= read -r -d '' f; do
  CLASS_FILES+=("$f")
done < <(find "$CLASSES_DIR" -name '*.class' -print0)

"$D8" \
  --min-api "$MIN_SDK" \
  --lib "$ANDROID_JAR" \
  --output "$DEX_DIR" \
  "${CLASS_FILES[@]}"

echo "==> [6/8] Packaging classes.dex into APK..."
(cd "$DEX_DIR" && zip -q -u "$BUILD_DIR/app-unaligned.apk" classes*.dex)

echo "==> [7/8] Aligning APK with zipalign..."
"$ZIPALIGN" -p -f 4 "$BUILD_DIR/app-unaligned.apk" "$BUILD_DIR/app-aligned.apk"

echo "==> [8/8] Signing & verifying APK with apksigner..."
if [[ "$MODE" == "debug" ]]; then
  "$SCRIPT_DIR/gen-keystore.sh" --debug >/dev/null
  KS_FILE="$SCRIPT_DIR/keystore/tmg-debug.p12"
  KS_ALIAS="tmg-debug"
  STORE_PASS="android"
  KEY_PASS="android"
  OUT_APK="$OUT_DIR/tmg-${VERSION_NAME}-debug.apk"
else
  PROPS_FILE="$SCRIPT_DIR/keystore/keystore.properties"
  if [[ -n "${TMG_KEYSTORE:-}" && -n "${TMG_STORE_PASS:-}" ]]; then
    KS_FILE="$TMG_KEYSTORE"
    KS_ALIAS="${TMG_KEY_ALIAS:-$KEYSTORE_ALIAS}"
    STORE_PASS="$TMG_STORE_PASS"
    KEY_PASS="${TMG_KEY_PASS:-$TMG_STORE_PASS}"
  else
    if [[ ! -f "$PROPS_FILE" ]]; then
      "$SCRIPT_DIR/gen-keystore.sh" --release
    fi
    source <(sed -E 's/^([^=]+)=(.*)$/\1="\2"/' "$PROPS_FILE")
    if [[ "$storeFile" = /* ]]; then
      KS_FILE="$storeFile"
    else
      KS_FILE="$ROOT_DIR/$storeFile"
    fi
    KS_ALIAS="$keyAlias"
    STORE_PASS="$storePassword"
    KEY_PASS="$keyPassword"
  fi
  OUT_APK="$OUT_DIR/tmg-${VERSION_NAME}-release.apk"
fi

export TMG_SIGN_STORE_PASS="$STORE_PASS"
export TMG_SIGN_KEY_PASS="$KEY_PASS"

"$APKSIGNER" sign \
  --ks "$KS_FILE" \
  --ks-key-alias "$KS_ALIAS" \
  --ks-pass env:TMG_SIGN_STORE_PASS \
  --key-pass env:TMG_SIGN_KEY_PASS \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/app-aligned.apk"

unset TMG_SIGN_STORE_PASS TMG_SIGN_KEY_PASS

echo "==> Verifying alignment and APK signature..."
"$ZIPALIGN" -c 4 "$OUT_APK"
"$APKSIGNER" verify --verbose --print-certs "$OUT_APK"

echo "==> Build succeeded: $OUT_APK ($(du -h "$OUT_APK" | awk '{print $1}'))"
