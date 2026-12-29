# Working on blood-lid

Use Blood 0.0.25. Run commands at the repository root.

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood --version
blood check
blood lint
blood test
./build.sh
./test.sh
```

The full suite needs Bun, Node, Chrome, Rust's `wasm-ld` and a lid v1.1.0 checkout
at `../lid` or `LID_DIR`.
Keep test dependencies in `test/`, generated binaries in `build/` and all
production code in Blood. Leave pushes to Moose after review.

## Where to work

| Files | Responsibility |
| --- | --- |
| `dither.blood` | Public image and options, dispatch, transfer functions and ordered matrices |
| `diffusion.blood` | lid masks and per-neighbor rounding |
| `shuffle.blood` | Mulberry32, maximin initialization, traversal and online palette updates |
| `png.blood`, `scanlines.blood` | PNG framing, checksums, bounded inflation, filters and samples |
| `main.blood` | Argument handling, filesystem and console capabilities |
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
