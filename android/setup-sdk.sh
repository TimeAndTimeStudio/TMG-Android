#!/usr/bin/env bash
# Downloads the minimal Android SDK CLI packages directly from Google's
# official repository (no Android Studio, no Gradle).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/android.conf"

SDK_DIR="${ANDROID_SDK_DIR:-$SCRIPT_DIR/.sdk}"
REPO_URL="https://dl.google.com/android/repository/repository2-3.xml"

if [[ -n "${ANDROID_HOME:-}" && -x "$ANDROID_HOME/build-tools/$BUILD_TOOLS_VERSION/aapt2" && -f "$ANDROID_HOME/platforms/$PLATFORM_VERSION/android.jar" ]]; then
  echo "Using existing ANDROID_HOME at $ANDROID_HOME"
  exit 0
fi

if [[ -x "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION/aapt2" && -x "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION/apksigner" && -f "$SDK_DIR/platforms/$PLATFORM_VERSION/android.jar" ]]; then
  echo "Minimal Android SDK CLI already installed at $SDK_DIR"
  exit 0
fi

mkdir -p "$SDK_DIR/build-tools" "$SDK_DIR/platforms"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Fetching Google Android SDK repository index..."
curl -fsSL "$REPO_URL" -o "$TMP_DIR/repo.xml"

read -r BT_URL BT_SHA1 PL_URL PL_SHA1 < <(
  python3 - "$TMP_DIR/repo.xml" "$BUILD_TOOLS_VERSION" "$PLATFORM_VERSION" << 'PY'
import sys, xml.etree.ElementTree as ET

xml_path, bt_ver, pl_ver = sys.argv[1], sys.argv[2], sys.argv[3]
bt_parts = [int(x) for x in bt_ver.split('.')]
api_level = pl_ver.replace('android-', '')

tree = ET.parse(xml_path)
root = tree.getroot()

base_url = "https://dl.google.com/android/repository/"

def find_archive(pkg, host_os=None):
    for arch in pkg.findall('.//archive'):
        os_el = arch.find('host-os')
        if host_os is not None:
            if os_el is None or os_el.text != host_os:
                continue
        comp = arch.find('complete')
        if comp is not None:
            url = comp.findtext('url')
            sha1 = comp.findtext('checksum')
            if url:
                if not url.startswith('http'):
                    url = base_url + url
                return url, sha1 or ''
    return None

bt_res = None
pl_res = None

for pkg in root.findall('.//remotePackage'):
    path = pkg.attrib.get('path', '')
    if path == f'build-tools;{bt_ver}':
        res = find_archive(pkg, 'linux')
        if res:
            bt_res = res
    elif path == f'platforms;{pl_ver}':
        res = find_archive(pkg, None)
        if res:
            pl_res = res

if not bt_res or not pl_res:
    sys.stderr.write(f"Failed to locate packages in repo XML: bt={bt_res}, pl={pl_res}\n")
    sys.exit(1)

print(bt_res[0], bt_res[1], pl_res[0], pl_res[1])
PY
)

download_and_verify() {
  local url="$1"
  local expected_sha1="$2"
  local dest="$3"
  echo "Downloading $(basename "$url")..."
  curl -fL --progress-bar "$url" -o "$dest"
  if [[ -n "$expected_sha1" ]]; then
    local actual_sha1
    actual_sha1="$(sha1sum "$dest" | awk '{print $1}')"
    if [[ "$actual_sha1" != "$expected_sha1" ]]; then
      echo "Checksum mismatch for $dest: expected $expected_sha1, got $actual_sha1" >&2
      exit 1
    fi
    echo "Verified SHA-1: $actual_sha1"
  fi
}

download_and_verify "$BT_URL" "$BT_SHA1" "$TMP_DIR/build-tools.zip"
download_and_verify "$PL_URL" "$PL_SHA1" "$TMP_DIR/platform.zip"

echo "Extracting build-tools;$BUILD_TOOLS_VERSION..."
unzip -q "$TMP_DIR/build-tools.zip" -d "$TMP_DIR/bt_extract"
BT_SRC="$(find "$TMP_DIR/bt_extract" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
rm -rf "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION"
mv "$BT_SRC" "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION"
chmod +x "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION/"{aapt2,d8,zipalign,apksigner} 2>/dev/null || true

echo "Extracting platforms;$PLATFORM_VERSION (android.jar)..."
unzip -q "$TMP_DIR/platform.zip" -d "$TMP_DIR/pl_extract"
PL_SRC="$(find "$TMP_DIR/pl_extract" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
rm -rf "$SDK_DIR/platforms/$PLATFORM_VERSION"
mkdir -p "$SDK_DIR/platforms/$PLATFORM_VERSION"
cp "$PL_SRC/android.jar" "$SDK_DIR/platforms/$PLATFORM_VERSION/android.jar"

echo "Minimal Android SDK CLI installed successfully at: $SDK_DIR"
ls -la "$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION/"{aapt2,d8,zipalign,apksigner} "$SDK_DIR/platforms/$PLATFORM_VERSION/android.jar"
