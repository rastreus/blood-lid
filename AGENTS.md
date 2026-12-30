# Working on blood-lid

One Blood library drives the CLI, Pages and a Mac viewer. Start with the
[blood-lid skill](skills/blood-lid/SKILL.md) for an independent consumer.
The [language skills](skills/README.md) retain older installer instructions.
Use **Blood 0.0.28** ([changelog](https://blood-lang.org/changelog)) here. Leave pushes to Moose after review.

## Start from an empty directory

Use Git and a native Blood installation. For unpublished work substitute a
local repository path. Skip clone and cd when already in the repo.

```sh
git clone https://github.com/rastreus/blood-lid.git blood-lid
cd blood-lid
export PATH="$HOME/.blood/bin:$PATH"
blood --version
blood toolchain list
```

If Blood is missing, follow the [installer steps](skills/blood-lid/SKILL.md#start-clean).
If the pin is missing run `blood toolchain install 0.0.28` and check
`blood --version` again. Run commands from the root unless shown otherwise.

```sh
blood check
blood lint
BLOOD_NO_VERDICT_CACHE=1 blood test
./build.sh
./build/blood-lid docs/marble.png -a random --seed 42 -o build/reference.png
```

The root needs no third-party packages. Expect 11 native tests and a 320 × 260
PNG. Use `./build/blood-lid --help` for flags and `--dry-run` to skip output.

## Use it from another Blood project

[Dots](examples/dots/) is a complete three-file package. To run it against
the image above, use the following from the root.

```sh
(
  set -e
  cd examples/dots
  blood pkg fetch
  blood --frozen check dots.main
  blood --frozen lint main.blood
  BLOOD_NO_VERDICT_CACHE=1 blood --frozen test
  blood --frozen build dots.main -o ../../build/dots
)
./build/dots docs/marble.png build/dots.png
cmp build/reference.png build/dots.png
```

Expect one test and identical files. For a new app keep your own entry point.
Merge this edge into `deps` in `package.blood`, set `toolchain: "0.0.28"`
and include `caps: [.Env, .Stdio, .Fs]` on the root too. The package contains
the CLI, which accounts for the grants. The image functions take no services.
No FFI, source copies or relative dependency paths are needed.

```blood
Dep {
    name: "blood_lid"
    source: .Git {
        url: "https://github.com/rastreus/blood-lid.git"
        rev: "3077242ec3425a66fd871091888a799f4f24398a"
    }
    caps: [.Env, .Stdio, .Fs]
}
```

Run `blood pkg lock` in the app. Verify the same full commit and
`blake3:b9857b76dc8ed6dc1ce50ab90c476bdd58352d879b7267700c36a84db4011a75`
in [package.lock](examples/dots/package.lock). This is the published library
revision used by both examples. Commit the manifest and generated lock.
To upgrade, change the full revision, lock again, review the new hash and
rerun the pixel checks. A frozen app ignores local edits to this checkout.

On a new machine or empty package cache run `blood pkg fetch` before
`--frozen` to obtain the provenance receipt. Target your own entry and
source files for check and lint. Bare checks in a consumer try to validate
the fetched CLI's `std.sys.Host` provider and fail with `service_wiring`.
Keep Host in your app's main as in [dots](examples/dots/main.blood).

## Library contract

Use the namespace `blood_lid` directly. This helper works in your namespace.

```blood
fn render(data: [u8]) -> Vec<u8> fails { blood_lid.Invalid } {
    let img = blood_lid.decode_png(data)?
    let options = blood_lid.Options { algorithm: "shuffled-bayer-2", palette_size: 4, seed: 42 }
    blood_lid.dither(mut img, options)?
    blood_lid.encode_png(img)?
}
```

| Public name | Contract |
| --- | --- |
| `Image` | Positive `width: u64`, `height: u64`, `pixels: Vec<f32>` of exactly width × height linear luminances in [0,1], row-major from top left |
| `Options` | `algorithm: str = "floyd-steinberg"`, `palette_size: u64 = 16`, `seed: u32 = 42` |
| `Invalid` | `why: str`. Propagate with `?` or catch `blood_lid.Invalid { why }` |
| `decode_png(data: [u8]) -> Image` | Fails with Invalid. Ignores alpha. Linearizes sRGB before weighting red, green and blue by 0.2126, 0.7152 and 0.0722 |
| `encode_png(img: Image) -> Vec<u8>` | Fails with Invalid. Opaque 8-bit RGBA, equal sRGB channels |
| `dither(mut img: Image, opts: Options)` | Fails with Invalid. Overwrites pixels with 0 or 1. Clone the plane before editing if you need the original |
| `algorithms() -> Vec<str>` | The 15 exact names below |
| `linear(c: f64) -> f64` | Normalized sRGB to linear |
| `srgb(c: f64) -> f64` | Linear to normalized sRGB |
| `threshold(c: f64) -> f32` | 1 only for c > 0.5. A helper outside the algorithm list |

Use lowercase hyphenated names in Blood. Only the CLI normalizes spelling.

- `random`
- `bayer-0`, `bayer-1`, `bayer-2`, `bayer-3`, `bayer-4`
- `shuffled-bayer-2`, `shuffled-bayer-4`
- `floyd-steinberg`, `atkinson`, `jarvis-judice-ninke`, `stucki`, `sierra-2row`, `sierra-3row`, `burkes`

Random and both shuffles restart Mulberry32 on every call. Zero is a valid
seed. Library random defaults to 42 just like the shuffles. CLI random alone
uses the clock if unseeded. Pass `--seed 42` for parity. Other algorithms
ignore the seed. All require positive palette size. Only shuffles use it,
and output remains binary. Both PNG operations reject more than **67,108,864
pixels**. This bounds decoded area, independently of compressed byte size.
The viewer scales after decoding, so its 540-dot preview cannot bypass the cap.

## Run all checks

Install Bun, Node, Chrome (or set `CHROME` to its executable) and Rust with
`wasm-ld` (or set `BLOOD_WASM_LD`). For a new reference checkout run

```sh
git clone https://github.com/77smith-norm/lid.git ../lid
git -C ../lid checkout --detach de706967ac8fe9e0d810d5632b8c555c4c71d2ff
```

For an existing lid v1.1.0 checkout use `../lid` or set `LID_DIR` to its
absolute path. Run the following before review.

```sh
./test.sh
git diff --check
git status --short
```

The suite runs both native modes, the pinned consumer, live lid and saved
pixels, Wasm rebuild and parity, Chrome layouts and overlay timings. Keep
test dependencies under `test/`, generated binaries under `build/` and all
production library code in Blood. For viewer changes on an unlocked Apple
silicon Mac with macOS 15+ and Xcode Command Line Tools, run
`(cd examples/viewer && blood pkg fetch)` then `sh examples/viewer/test.sh`.
See [local pin review](examples/viewer/README.md#review-an-unpublished-bloodkit-pin)
before BloodKit is pushed.

## Where to work

| Files | Responsibility |
| --- | --- |
| `dither.blood` | Public image and options, dispatch, transfer functions and ordered matrices |
| `diffusion.blood` | lid masks and per-neighbor rounding |
| `shuffle.blood` | Mulberry32, maximin initialization, traversal and online palette updates |
| `png.blood`, `scanlines.blood` | PNG framing, checksums, bounded inflation, filters and samples |
| `main.blood` | Argument handling, filesystem and console capabilities |
| `examples/dots/`, `examples/viewer/` | Independent Git consumers for PNG conversion and BloodKit display |
| `wasm/` | Wasm bridge package and its staged build. Rebuild and commit `docs/lid.wasm` after changing the library |
| `docs/` | Pages site without a build step. `lid.js` is the bridge, `worker.js` runs it, `overlays.css` holds all colour |
| `*_tests.blood` | Native unit and pixel regression tests |
| `test/oracle.ts`, `test/formats.ts`, `test/inputs.ts` | Live comparisons with lid and PNG input generation |
| `test/wasm.ts`, `test/site.test.mjs`, `test/smooth.mjs` | Wasm against the CLI, site checks in Chrome, overlay cost |
| `test/art.ts`, `test/captures.mjs` | Redraw the site's 1-bit art and retake `captures/` |

Preserve Float32 stores with double-precision arithmetic between them. Keep
lid’s mask offsets and tie rules even when other implementations differ.
Add a named regression for each corrected mismatch. Compare decoded pixels
including alpha. Keep the library independent of host services.

The site is black and white only, in both themes. Colour belongs to overlays, and an
overlay is CSS alone. A dot covers a whole number of screen pixels. Look at phone and
desktop widths in both themes after changing it.
