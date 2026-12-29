#!/bin/sh
# Build docs/lid.wasm. A Wasm library exports everything in its package, so the
# bridge is a package of its own. It is staged beside the library's three pure
# files, without the PNG codec or CLI, and without any host capability.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH:$HOME/.cargo/bin"
if [ -z "${BLOOD_WASM_LD:-}" ]; then
  host=$(rustc -vV | sed -n 's/^host: //p')
  BLOOD_WASM_LD=$(command -v wasm-ld || echo "$(rustc --print sysroot)/lib/rustlib/$host/bin/gcc-ld/wasm-ld")
fi
export WASM_LD="$BLOOD_WASM_LD"
out=${1:-docs/lid.wasm}
mkdir -p build "$(dirname "$out")"
out="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"
work=$(mktemp -d "$PWD/build/wasm.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/lib" "$work/wasm"
cp dither.blood diffusion.blood shuffle.blood "$work/lib/"
sed '/toolchain:/d; /entry:/d; /caps:/d; /unloaded:/d' package.blood > "$work/lib/package.blood"
cp wasm/package.blood wasm/bridge.blood wasm/link.sh "$work/wasm/"
echo "Workspace { $(grep toolchain: package.blood), members: [\"lib\", \"wasm\"] }" > "$work/workspace.blood"
cd "$work"
blood check
blood lint
BLOOD_WASM_LD="$work/wasm/link.sh" blood build wasm --target wasm32-unknown-unknown --release --opt "${OPT:-3}" --emit cdylib -o "$out"
ls -l "$out"
