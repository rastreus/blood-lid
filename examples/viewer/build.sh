#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
app=../../build/BloodLid.app
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp Info.plist "$app/Contents/"
sips -s format png -Z 540 ../../docs/samples/wave.webp --out "$app/Contents/Resources/Wave.png" >/dev/null
blood --frozen build viewer.main -o "$app/Contents/MacOS/viewer"
codesign --force --sign - "$app"
