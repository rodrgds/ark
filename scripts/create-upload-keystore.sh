#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

mkdir -p .signing
STOREPASS="${1:-$(openssl rand -hex 16)}"
KEYPASS="${2:-$STOREPASS}"
ALIAS="ark-upload"
KS=".signing/ark-upload.jks"

if [[ -f "$KS" ]]; then
  echo "Keystore already exists at $KS; refusing to overwrite. Back it up and re-register in Play Console if you lost its password." >&2
  exit 1
fi

keytool -genkeypair -v \
  -keystore "$KS" \
  -storepass "$STOREPASS" \
  -keypass "$KEYPASS" \
  -alias "$ALIAS" \
  -keyalg RSA -keysize 4096 -validity 10950 \
  -dname "CN=Ark, OU=Ark Mobile, O=Ark, L=Lisbon, ST=Lisbon, C=PT"

cat > .signing/ark-upload.env <<EOENV
ARK_ANDROID_KEYSTORE_PATH=$ROOT_DIR/.signing/ark-upload.jks
ARK_ANDROID_KEYSTORE_PASSWORD=$STOREPASS
ARK_ANDROID_KEY_ALIAS=$ALIAS
ARK_ANDROID_KEY_PASSWORD=$KEYPASS
EOENV
chmod 600 "$KS" .signing/ark-upload.env

echo "Created $KS"
echo "Upload key fingerprint (SHA-256):"
keytool -list -keystore "$KS" -storepass "$STOREPASS" | grep -A1 PrivateKeyEntry
echo
echo "IMPORTANT: back this keystore up in a secure place. If you lose it, you can still reset your upload key in Play Console by contacting support, but losing a production keystore is painful."
echo "You must upload this exact upload key's certificate to Play Console (Play App Signing → upload key → PEPK or download from keystore)."