#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
blood --frozen check viewer.main
blood --frozen lint *.blood
BLOOD_NO_VERDICT_CACHE=1 blood --frozen test
sh build.sh
../../build/BloodLid.app/Contents/MacOS/viewer --smoke ../../docs/marble.png
