#!/usr/bin/env bash
# Compile l'app iOS en Release sans signature et l'empaquette en .ipa
set -euo pipefail
cd "$(dirname "$0")/../mobile/ios"
export LANG=en_US.UTF-8
[ -d Pods ] || pod install

xcodebuild -workspace MesHeures.xcworkspace -scheme MesHeures \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath build/DerivedData \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build

APP=build/DerivedData/Build/Products/Release-iphoneos/MesHeures.app
rm -rf build/Payload build/MesHeures-unsigned.ipa
mkdir -p build/Payload
cp -R "$APP" build/Payload/
(cd build && zip -qry MesHeures-unsigned.ipa Payload)
rm -rf build/Payload
echo "IPA : $(pwd)/build/MesHeures-unsigned.ipa"
