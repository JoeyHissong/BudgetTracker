#!/usr/bin/env bash
# Archives BudgetTrail and uploads it to App Store Connect / TestFlight.
#
# RN 0.87's RCT_SYMBOLICATE_PREBUILT_FRAMEWORKS embeds React.framework.dSYM
# inside the framework so Xcode copies it into the archive's dSYMs folder.
# Xcode also copies it into the app bundle, which App Store validation
# rejects ("Invalid bundle structure"). This script strips that copy from
# the archived app before exporting, keeping the archive's dSYM for
# symbolication.
set -euo pipefail

cd "$(dirname "$0")/.."

ARCHIVE_PATH="${ARCHIVE_PATH:-/tmp/BudgetTrail.xcarchive}"
EXPORT_PATH="${EXPORT_PATH:-/tmp/BudgetTrailExport}"
EXPORT_OPTIONS="${EXPORT_OPTIONS:-ios/ExportOptions.plist}"

rm -rf "$ARCHIVE_PATH" "$EXPORT_PATH"

echo "==> Archiving"
xcodebuild \
  -workspace ios/BudgetTrail.xcworkspace \
  -scheme BudgetTrail \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$ARCHIVE_PATH" \
  -allowProvisioningUpdates \
  archive

APP_FRAMEWORK_DSYMS="$ARCHIVE_PATH/Products/Applications/BudgetTrail.app/Frameworks/React.framework/dSYMs"
if [ -d "$APP_FRAMEWORK_DSYMS" ]; then
  echo "==> Stripping embedded React dSYM from app bundle"
  rm -rf "$APP_FRAMEWORK_DSYMS"
fi

echo "==> Exporting and uploading"
xcodebuild \
  -exportArchive \
  -archivePath "$ARCHIVE_PATH" \
  -exportOptionsPlist "$EXPORT_OPTIONS" \
  -exportPath "$EXPORT_PATH" \
  -allowProvisioningUpdates