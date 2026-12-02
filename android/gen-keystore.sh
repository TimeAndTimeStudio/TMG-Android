#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/android.conf"

MODE="release"
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --debug) MODE="debug" ;;
    --release) MODE="release" ;;
    --force) FORCE=1 ;;
    *) echo "Unknown argument: $arg" >&2; exit 1 ;;
  esac
done

KEYSTORE_DIR="$SCRIPT_DIR/keystore"
mkdir -p "$KEYSTORE_DIR"
chmod 700 "$KEYSTORE_DIR"

if [[ "$MODE" == "debug" ]]; then
  KS_FILE="$KEYSTORE_DIR/tmg-debug.p12"
  KS_ALIAS="tmg-debug"
  KS_PASS="android"
  if [[ -f "$KS_FILE" && "$FORCE" -eq 0 ]]; then
    echo "Debug keystore already exists: $KS_FILE"
    exit 0
  fi
  rm -f "$KS_FILE"
  keytool -genkeypair -v \
    -storetype PKCS12 \
    -keystore "$KS_FILE" \
    -alias "$KS_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -sigalg SHA256withRSA \
    -validity 10000 \
    -storepass "$KS_PASS" \
    -keypass "$KS_PASS" \
    -dname "CN=TMG Debug, O=Time And Time Studio, C=TH"
  chmod 600 "$KS_FILE"
  echo "Generated debug keystore: $KS_FILE"
  exit 0
fi

KS_FILE="${TMG_KEYSTORE:-$KEYSTORE_DIR/tmg-release.p12}"
KS_ALIAS="${TMG_KEY_ALIAS:-$KEYSTORE_ALIAS}"
PROPS_FILE="$KEYSTORE_DIR/keystore.properties"

if [[ -f "$KS_FILE" && "$FORCE" -eq 0 ]]; then
  echo "Release keystore already exists: $KS_FILE"
  exit 0
fi

STORE_PASS="${TMG_STORE_PASS:-}"
KEY_PASS="${TMG_KEY_PASS:-}"
if [[ -z "$STORE_PASS" ]]; then
  STORE_PASS="$(python3 -c 'import secrets; print(secrets.token_urlsafe(24))')"
fi
if [[ -z "$KEY_PASS" ]]; then
  KEY_PASS="$STORE_PASS"
fi

rm -f "$KS_FILE"
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$KS_FILE" \
  -alias "$KS_ALIAS" \
  -keyalg RSA \
  -keysize 4096 \
  -sigalg SHA256withRSA \
  -validity 10000 \
  -storepass "$STORE_PASS" \
  -keypass "$KEY_PASS" \
  -dname "$KEYSTORE_DNAME"

chmod 600 "$KS_FILE"

cat > "$PROPS_FILE" << EOF
storeFile=$KS_FILE
keyAlias=$KS_ALIAS
storePassword=$STORE_PASS
keyPassword=$KEY_PASS
EOF
chmod 600 "$PROPS_FILE"

echo "Generated release keystore: $KS_FILE"
echo "Saved keystore properties (gitignored): $PROPS_FILE"
