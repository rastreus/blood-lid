# Blood Lid for macOS

Open a PNG and watch the dots change as you move from one algorithm to the next.
The first picture is Hokusai’s *Under the Wave off Kanagawa* from [The Met](https://www.metmuseum.org/art/collection/search/45434), CC0.

![The wave with Aurora](../../captures/mac-aurora.png)

## Build and run

Use Blood 0.0.30 ([changelog](https://blood-lang.org/changelog)) and Xcode Command Line Tools on an Apple silicon Mac running
macOS 15 or later. From the repository root, run

```sh
(cd examples/viewer && blood pkg fetch)
sh examples/viewer/build.sh
open build/BloodLid.app
```

The first build needs network access. The script makes a PNG of the site’s wave
with macOS’s `sips`, builds the executable and signs the bundle locally.
Escape or Command-Q closes the app.

## From PNG to screen

Like [Strata’s Surface](https://github.com/rastreus/strata/tree/main/ios/Surface),
the viewer is a separate Blood package. [package.blood](package.blood) pins
blood-lid at `63bc600` and BloodKit at `b63ff8e` by full Git revision.
[package.lock](package.lock) records their content hashes and the toolchain’s
`objc` package. A frozen build uses those sources even when you edit the library
in the parent directory. The capability lists cover the packages’ own programs.

1. [main.blood](main.blood) opens a window and gets the algorithm names from
   `blood_lid.algorithms()`. [controls.blood](controls.blood) calls AppKit from Blood.
2. [image.blood](image.blood) reads the file and calls `blood_lid.decode_png`.
   For larger pictures it samples the centre of each preview pixel in linear
   luminance. Each edit gives `blood_lid.dither` a fresh copy with seed 42.
3. [metal.blood](metal.blood) uploads the packed bits to a shared Metal buffer.
   BloodKit commit `e7c304b` extracts `fullscreen_pipeline` from its plain
   one-bit Picture path. The viewer previously repeated the shared prelude,
   Metal library compilation, error handling and vertex selection. Now it
   passes just TINT, the fragment name and BGRA8Unorm format and releases
   the returned state on close. The viewer still owns packing, centring,
   colour and pacing. Its bits continue across row boundaries, whereas
   Picture starts each row on a byte boundary.
4. [tint.blood](tint.blood) reads one bit per dot and picks ink or paper in
   a single fragment pass. The gradients follow [overlays.css](../../docs/overlays.css).
   Solaris uses the complement of its conic gradient for paper. Dots scale by
   whole screen pixels. An overlay change leaves the bit buffer alone.

## Review an unpublished BloodKit pin

Publish BloodKit first when releasing. Until then, use a disposable clone
with the matching commit in a sibling `../bloodkit` checkout. From the
blood-lid root on macOS run

```sh
review=$(mktemp -d)
kit=$(cd ../bloodkit && pwd)
git clone . "$review/blood-lid"
(
  set -e
  cd "$review/blood-lid/examples/viewer"
  sed -i '' "s|https://github.com/rastreus/bloodkit.git|file://$kit|" package.blood
  blood pkg lock
  git diff -- package.lock
  sh test.sh
)
```

Only the BloodKit URL should differ in the lock. Blood checks provenance
against the URL, so fetch again when switching back to GitHub. Keep the
committed manifests on HTTPS.

## Check and capture

Keep the desktop unlocked and the window visible. Run from the repository root.

```sh
sh examples/viewer/test.sh
sh examples/viewer/capture.sh
```

The first script checks `viewer.main`, lints the viewer files, runs two unit
tests and builds the app. Blood 0.0.30’s unscoped check and lint also inspect
unrelated entry points and unsafe helpers in fetched packages and reject their
service wiring. The smoke run loads a rectangular PNG and cycles through all
15 algorithms, six palette settings and all overlay choices over 90 frames.

The app normally redraws on changes. The capture script requests continuous
presentation at 60 fps, warms up for 30 frames and counts completed frames over
ten seconds. It saves [the plain window](../../captures/mac-main.png) and
[Aurora](../../captures/mac-aurora.png). On an Apple M3 Max at 1080 × 1080
screen pixels both runs completed 600 frames at 60.00 fps with zero GPU errors.
This measures presenting an existing dither. File decoding and fresh dithers
take place on the main thread.

To time another overlay, run the built executable directly.

```sh
build/BloodLid.app/Contents/MacOS/viewer --profile Solaris
```

The algorithms come from Norm’s [lid](https://github.com/77smith-norm/lid),
originally inspired by [sloum’s Lid](https://tildegit.org/sloum/lid).
