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
(
    cd examples/dots
    blood pkg fetch
    blood --frozen check dots.main
    blood --frozen lint main.blood
    BLOOD_NO_VERDICT_CACHE=1 blood --frozen test
    blood --frozen build dots.main -o ../../build/dots
)
bun test/oracle.ts
# The committed module must be what this source builds.
sh wasm/build.sh build/lid.wasm
cmp build/lid.wasm docs/lid.wasm
bun test/wasm.ts
node --test test/site.test.mjs
node test/smooth.mjs
