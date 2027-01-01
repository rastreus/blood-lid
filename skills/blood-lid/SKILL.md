---
name: blood-lid
description: Install, build, test or consume blood-lid in Blood. Use for PNG to one-bit conversion, deterministic ordered, shuffled, noise or diffusion dithering, Git dependency pins, pixel regressions and the BloodKit viewer.
---

# blood-lid

Use the CLI for files or call the library on PNG bytes or a linear luminance
plane. A consumer needs only Blood 0.0.30 ([changelog](https://blood-lang.org/changelog)), Git and network access for the
first package fetch. The browser, reference implementation and Metal are
optional.

## Start clean

In an empty directory, clone the repository. For unpublished work replace
the URL with the absolute path of the local repository. Skip the clone and
cd if already at the root.

```sh
git clone https://github.com/rastreus/blood-lid.git blood-lid
cd blood-lid
export PATH="$HOME/.blood/bin:$PATH"
blood --version
```

If Blood is absent, download and inspect the installer on macOS or Linux
before running it. If just the pin is missing, run the last two commands.

```sh
installer=$(mktemp)
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/HEAD/tools/install/install.sh -o "$installer"
less "$installer"
sh "$installer"
blood toolchain install 0.0.30
blood --version
```

Run from the clone root. Expect a passing suite and a PNG in build/.

```sh
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
./build.sh
./build/blood-lid docs/marble.png -o build/reference.png -a random --seed 42
```

## Build an independent consumer

Copy only the three example files to a new sibling directory. The executable
takes input and output paths. Keep them distinct as the output is overwritten.

```sh
mkdir ../dots
cp examples/dots/main.blood examples/dots/package.blood examples/dots/package.lock ../dots/
(
  set -e
  cd ../dots
  blood pkg fetch
  blood --frozen check dots.main
  blood --frozen lint main.blood
  BLOOD_NO_VERDICT_CACHE=1 blood --frozen test
  mkdir -p build
  blood --frozen build dots.main -o build/dots
)
../dots/build/dots docs/marble.png build/dots.png
cmp build/reference.png build/dots.png
```

Run `blood pkg fetch` before frozen commands on each new machine or cache.
A lockfile alone leaves Blood without a package provenance receipt.
Expect one passing consumer test and silent cmp. Both commands use random
with seed 42 and the same PNG encoder. The test checks the decoded plane.
Run the check and lint with the targets shown. Untargeted checks can follow
the fetched CLI's host wiring.

## Add to an existing package

Copy just the Dep from [package.blood](../../examples/dots/package.blood)
into your deps. The Git repo is blood-lid and the package and namespace
are blood_lid. Allow Env, Stdio and Fs on the edge and in the root package
for the included CLI. No FFI is required. Run `blood pkg lock` in your project,
compare the commit and blake3 hash with [package.lock](../../examples/dots/package.lock)
and commit both files. Keep the package cache outside Git. To upgrade,
change rev to a reviewed full commit, lock again and review the hash and
pixel tests. Local edits in the clone cannot change the pinned implementation.

Copy this function into your namespace. Propagate errors with ? or catch
`blood_lid.Invalid { why }` at the boundary. See [main.blood](../../examples/dots/main.blood)
for file I/O under std.sys.Host.

```blood
fn dots_png(data: [u8]) -> Vec<u8> fails { blood_lid.Invalid } {
    let img = blood_lid.decode_png(data)?
    blood_lid.dither(mut img, algorithm: "shuffled-bayer-2", palette_size: 4, seed: 42)?
    blood_lid.encode_png(img)?
}
```

- For raw pixels use `blood_lid.Image { width, height, pixels }` with positive
  u64 dimensions and width × height row-major f32 values in [0,1]. Use
  `blood_lid.linear` on normalized sRGB channels before weighting. Save a
  fresh copy for each edit. The function replaces the plane with zeros and ones.
- Pass `blood_lid.Options {}` for Floyd–Steinberg or use exact names from
  `blood_lid.algorithms()`. Palette size defaults to 16 and must be positive.
  It guides only shuffled Bayer. Library random and both shuffles default
  to seed 42. Only CLI random chooses a clock seed when omitted.
- PNG decode and encode each cap images at 67,108,864 pixels. Decode ignores
  alpha and output is opaque. Compare all four decoded channels across encoders.

## Verify a change

Use the root commands above for the inner loop. Run `./test.sh` for native
debug and release, live lid comparison, Wasm parity and Chrome. See
[AGENTS.md](../../AGENTS.md) for prerequisites and the API. After library
changes rebuild with `sh wasm/build.sh` and commit docs/lid.wasm.
For the separate Mac viewer run `(cd examples/viewer && blood pkg fetch)`
then `sh examples/viewer/test.sh` on an unlocked
Apple silicon Mac with macOS 15+ and Xcode Command Line Tools. Its own
lockfile selects both libraries.
