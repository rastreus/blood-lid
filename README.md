# blood-lid

Fifteen ways to draw a picture with black and white dots.

[Try it in the browser](https://rastreus.github.io/blood-lid/) · [Build the CLI](#build-and-run) · [Open the Mac app](#macos) · [Use the library](#library)

![Hokusai’s wave, dithered with Floyd–Steinberg in Blood Lid on macOS](captures/mac-main.png)

Norm’s [lid](https://github.com/77smith-norm/lid) in [Blood](https://blood-lang.org)
0.0.28 ([changelog](https://blood-lang.org/changelog)). The CLI, the browser and a native [BloodKit](https://github.com/rastreus/bloodkit)
app share one library. Each dot is either ink or paper. Pick an overlay and
the two take on colour. Switch it off and every dot is where you left it.

## Gallery

| The wave on macOS · Aurora | The wave on the web · Lagoon |
| --- | --- |
| ![BloodKit’s Aurora over the wave](captures/mac-aurora.png) | ![Lagoon on the light site](captures/desktop-light-wave-lagoon.png) |
| **Norm · Cosmic** | **Marble head of an athlete · Riso** |
| ![Norm in a space helmet](captures/desktop-dark-cosmic.png) | ![Marble in pink and blue](captures/desktop-dark-marble-riso.png) |

<details>
<summary>On a phone, and the full sets of algorithms and overlays</summary>

| Cosmic | Aurora | Overlays |
| --- | --- | --- |
| ![Norm in the light theme](captures/mobile-light-cosmic.png) | ![The wave in the dark theme](captures/mobile-dark-wave-aurora.png) | ![Overlay choices on a phone](captures/mobile-dark-overlays.png) |

[Light desktop](captures/desktop-light-cosmic.png) · [Fifteen algorithms](captures/desktop-light-algorithms.png) · [Nine overlays](captures/desktop-dark-overlays.png)

</details>

## macOS

On an Apple silicon Mac with macOS 15 or later, Xcode Command Line Tools
and Blood 0.0.28, run these commands from the repository root.

```sh
export PATH="$HOME/.blood/bin:$PATH"
(cd examples/viewer && blood pkg fetch)
sh examples/viewer/build.sh
open build/BloodLid.app
```

Start with Hokusai’s wave or choose **Open PNG…**. Pick either shuffled Bayer
algorithm to try palette sizes from 2 to 64. The palette guides the shuffle.
The picture still has two tones. Choose **None** under **Overlay** to see them.

The preview fits inside 540 × 540 dots. Use the CLI for a full-size PNG.
See [the viewer](examples/viewer/) for the pins, Metal pass, tests and frame times.

## Build and run

From the repository root, with Blood installed, run

```sh
./build.sh
./build/blood-lid input.png -o output.png -a floyd-steinberg
./build/blood-lid input.png -o shuffled.png -a shuffled-bayer-4 --palette-size 8 --seed 42
```

With `build/` on your PATH the command is `blood-lid input.png -o output.png -a <algorithm> [--palette-size N]`.

| Option | Behavior |
| --- | --- |
| `-o`, `--output FILE` | Defaults to `<input>-dithered.png` |
| `-a`, `--algorithm NAME` | Defaults to `floyd-steinberg`. Case and underscore variants are accepted |
| `--palette-size N` | Positive integer, default 16, used by shuffled Bayer |
| `--seed N` | Unsigned 32-bit Mulberry32 seed. Shuffled Bayer defaults to 42. Random uses the clock unless seeded |
| `--dry-run` | Decode and dither without writing |
| `--json` | Report paths, algorithm, dimensions, pixel count and elapsed milliseconds |
| `-h`, `--help` | Show usage and names |

## Algorithms

lid v1.1.0’s [enum and dispatcher](https://github.com/77smith-norm/lid/blob/de706967ac8fe9e0d810d5632b8c555c4c71d2ff/src/dither.ts)
ship **15 names**. Its README groups five ordered levels together and lists
threshold separately. The engine uses a strict `> 0.5` threshold internally.
The Blood library exposes `threshold` as a function. Neither CLI takes `-a threshold`.

| Family | Names |
| --- | --- |
| Uniform noise | `random` |
| Ordered, 2×2 through 32×32 | `bayer-0`, `bayer-1`, `bayer-2`, `bayer-3`, `bayer-4` |
| Shuffled traversal and online k-means | `shuffled-bayer-2`, `shuffled-bayer-4` |
| Error diffusion | `floyd-steinberg`, `atkinson`, `jarvis-judice-ninke`, `stucki`, `sierra-2row`, `sierra-3row`, `burkes` |

## Library

Start with the [agent skill](skills/blood-lid/SKILL.md) or copy
[examples/dots](examples/dots/) into a separate directory. Its manifest
pins a published Git commit and its lockfile records the content hash.
See [AGENTS.md](AGENTS.md#use-it-from-another-blood-project) for the dependency
entry, capabilities and complete API. To run it here with Blood 0.0.28

```sh
mkdir -p build
(cd examples/dots && blood pkg fetch && blood --frozen build dots.main -o ../../build/dots)
./build/dots docs/marble.png build/dots.png
```

Inside your own namespace, this function takes PNG bytes and needs no
file or console capabilities.

```blood
fn dots_png(data: [u8]) -> Vec<u8> fails { blood_lid.Invalid } {
    let img = blood_lid.decode_png(data)?
    blood_lid.dither(mut img, algorithm: "shuffled-bayer-2", palette_size: 4, seed: 42)?
    blood_lid.encode_png(img)?
}
```

You can also construct an `Image` with `width`, `height` and a row-major
`Vec<f32>` of linear luminance in [0, 1]. Dithering replaces that plane with
zeros and ones. Library `Options {}` defaults to Floyd–Steinberg, palette 16
and seed 42, including when selecting random in library code.

PNG input supports grayscale, indexed and truecolor, packed and 16-bit samples
where permitted, alpha and Adam7. The codec limits images to 67,108,864 pixels.
As in lid, each RGB channel is linearized before weighting by 0.2126, 0.7152
and 0.0722. Explicit alpha is ignored. Output is opaque 8-bit RGBA.

## Browser

`docs/` is the project's Pages site, in plain HTML, CSS and JavaScript. `docs/lid.js`
and `docs/lid.wasm` work on their own in any page.

```js
import { load } from "./lid.js";

const lid = await load();
lid.algorithms; // The 15 names, read from the library
lid.dither(imageData, { algorithm: "shuffled-bayer-4", paletteSize: 8, seed: 42 });
context.putImageData(imageData, 0, 0);
```

`dither` replaces the pixels of an `ImageData` and returns it. The options and their
defaults are the library's. `docs/worker.js` does the same off the main thread.

The colour is two CSS gradients over the canvas, defined in `docs/overlays.css`. One
multiplies into the white dots and one lightens the black ones. lid's own
`mix-blend-mode: color` keeps the brightness of what it covers, so it cannot tint
pure black or pure white.

`sh wasm/build.sh` rebuilds the module from `wasm/bridge.blood` and the library. It
needs Rust for its `wasm-ld`, or `BLOOD_WASM_LD`. To see the site, run
`python3 -m http.server -d docs` and open the address it prints.

## Verify

`blood test` runs without Bun or a lid checkout. A 9×7 test plane has a
distinct expected bit pattern for every algorithm.

Run `./test.sh` for checks, lint, native tests in both build modes, a CLI build
and pixel comparisons. It fetches the pinned Dots dependency and compares
its decoded RGBA output with the CLI. This requires Git, Bun, Node, Chrome (or `CHROME`), Rust's
`wasm-ld` and lid v1.1.0 at `../lid` (override with `LID_DIR`). The reference revision is `de706967ac8fe9e0d810d5632b8c555c4c71d2ff`.
The script installs the locked test-only pngjs package and stages lid’s source
in a temporary directory without changing the reference checkout.

The suite compares decoded RGBA pixels on the shared gradient, an odd-sized
color image and seven PNG format cases. Ten saved outputs match exactly.
For shuffled Bayer it uses lid’s seed option. For random it supplies Mulberry32
to lid’s `Math.random` for the duration of each call. These checks prove exact
output for the same draws. The historical `random.png` has no seed, so the suite
checks binary values and a white count within six standard deviations of the
sum of the input intensities.

The Wasm module must match a fresh build. It is held to the CLI's pixels on every
input above, and in Chrome on the shared gradient. `test/site.test.mjs` checks the
site at eleven sizes in both themes. `node test/smooth.mjs` measures what the overlays
cost and `node test/captures.mjs` retakes the pictures in `captures/`.

## Credits

Ported from Norm’s [77smith-norm/lid](https://github.com/77smith-norm/lid)
v1.1.0, inspired by [sloum’s Lid](https://tildegit.org/sloum/lid).
See [NOTICE](NOTICE) and the [MIT license](LICENSE).
