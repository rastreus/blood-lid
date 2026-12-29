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

The full suite needs Bun and a lid v1.1.0 checkout at `../lid` or `LID_DIR`.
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
| `*_tests.blood` | Native unit and pixel regression tests |
| `test/oracle.ts`, `test/formats.ts` | Live comparisons with lid and PNG input generation |

Preserve Float32 stores with double-precision arithmetic between them. Keep
lid’s mask offsets and tie rules even when other implementations differ.
Add a named regression for each corrected mismatch. Compare decoded pixels
including alpha. Keep the library independent of host services. Browser work
belongs to a separate job.
