#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Play upload signing credentials. The local upload keystore lives in the
# gitignored ./.signing/ dir (see AGENTS.md). CI/release builds instead inject
# ARK_ANDROID_KEYSTORE_BASE64 secrets via the android-release workflow, which
# sets the same ARK_ANDROID_* env vars consumed by build.gradle.
SIGNING_ENV=".signing/ark-upload.env"
if [[ -f "$SIGNING_ENV" ]]; then
  echo "Loading signing credentials from $SIGNING_ENV"
  set -a
  # shellcheck disable=SC1090
  source "$SIGNING_ENV"
  set +a
fi

if [[ -z "${ARK_ANDROID_KEYSTORE_PATH:-}" ]]; then
  echo "ERROR: no release keystore configured." >&2
  echo "Create one with scripts/create-upload-keystore.sh or set ARK_ANDROID_* env vars." >&2
  exit 1
fi

echo "Running Expo prebuild (no-clean)..."
bunx expo prebuild --platform android --no-install --no-clean

echo "Building standard release App Bundle (.aab)..."
cd android
NODE_ENV=production ./gradlew -ParkAbiSplits=false bundleStandardRelease

AAB="app/build/outputs/bundle/standardRelease/app-standard-release.aab"
if [[ ! -f "$AAB" ]]; then
  echo "ERROR: AAB was not created at $AAB" >&2
  exit 1
fi

echo "Play Store App Bundle ready:"
echo "  $(pwd)/$AAB"
shasum -a 256 "$AAB"
