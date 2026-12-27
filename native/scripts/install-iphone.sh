#!/bin/bash
# Build a signed Release of Vault on this Mac and install it on the iPhone (USB, or Wi-Fi once
# "Connect via network" is on in Xcode → Devices). Signing: automatic, team HKMDB8HRBX.
set -euo pipefail
cd "$(dirname "$0")/.."
DEVICE="${DEVICE:-00008150-0002092A0C01401C}"   # Mads sin iPhone; `xcrun devicectl list devices`

# ios/ is generated from app.json (gitignored); regenerate when native config or modules change.
[ -d ios ] || CI=1 bunx expo prebuild --platform ios --no-install
(cd ios && SSL_CERT_FILE=/etc/ssl/cert.pem pod install >/dev/null)

xcodebuild -workspace ios/Vault.xcworkspace -scheme Vault -configuration Release \
  -destination "generic/platform=iOS" -derivedDataPath ios/build -allowProvisioningUpdates \
  DEVELOPMENT_TEAM=HKMDB8HRBX CODE_SIGN_STYLE=Automatic build | grep -E "error:|BUILD (SUCCEEDED|FAILED)"

xcrun devicectl device install app --device "$DEVICE" ios/build/Build/Products/Release-iphoneos/Vault.app
xcrun devicectl device process launch --device "$DEVICE" no.madsnylund.vault
