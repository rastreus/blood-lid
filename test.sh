#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
BLOOD_NO_VERDICT_CACHE=1 blood test --release
./build.sh
(cd test && bun install --frozen-lockfile)
bun test/oracle.ts
# The committed module must be what this source builds.
sh wasm/build.sh build/lid.wasm
cmp build/lid.wasm docs/lid.wasm
bun test/wasm.ts
node --test test/site.test.mjs
node test/smooth.mjs
