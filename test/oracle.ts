// Run the actual lid v1.1.0 modules. Stage them next to the test-only pngjs
// dependency because lid's package.json omits it. Never modify the checkout.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { formats } from "./formats";

const lid = resolve(process.env.LID_DIR ?? "../lid");
const dir = mkdtempSync(join(import.meta.dir, ".oracle-"));
const bin = resolve("build/blood-lid");
const fixture = (name: string) => join(lid, "test", name + ".png");
const output = join(dir, "result.png");

function run(...args: string[]) {
  const proc = Bun.spawnSync([bin, ...args]);
  assert.equal(proc.exitCode, 0, proc.stderr.toString());
  return proc.stdout.toString();
}

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

try {
  for (const file of ["dither.ts", "io.ts", "png.ts"]) {
    copyFileSync(join(lid, "src", file), join(dir, file));
  }
  const { ALGORITHM_NAMES, dither } = await import(join(dir, "dither.ts"));
  const { loadImage } = await import(join(dir, "io.ts"));
  const { readPng } = await import(join(dir, "png.ts"));
  assert.equal(ALGORITHM_NAMES.length, 15);
  assert.deepEqual(run("--help").trim().split("Algorithms: ")[1].split(", "), ALGORITHM_NAMES);

  let live = 0, golden = 0;
  function compare(path: string, algorithm: string, seed = 42, paletteSize = 16, saved?: string) {
    const { pixels, width, height } = loadImage(path);
    const original = Math.random;
    let expected;
    try {
      if (algorithm === "random") Math.random = mulberry32(seed);
      expected = dither(pixels, width, height, algorithm, { seed, paletteSize });
    } finally {
      Math.random = original;
    }
    const flags = algorithm === "random" || seed !== 42 ? ["--seed", String(seed)] : [];
    if (paletteSize !== 16) flags.push("--palette-size", String(paletteSize));
    run(path, "-o", output, "-a", algorithm, ...flags);
    const actual = readPng(output);
    assert.deepEqual([actual.width, actual.height], [width, height]);
    for (let i = 0; i < expected.length; i++) {
      const v = expected[i] * 255;
      const p = actual.pixels;
      const j = i * 4;
      if (p[j] !== v || p[j+1] !== v || p[j+2] !== v || p[j+3] !== 255) {
        assert.fail(`${algorithm} ${path} seed ${seed} palette ${paletteSize} pixel ${i}: ${p[j]} vs ${v}`);
      }
    }
    live++;
    if (saved) {
      assert.deepEqual(actual, readPng(saved));
      golden++;
    }
    return actual.pixels;
  }

  const gradient = fixture("gradient");
  const color = join(dir, 'odd "RGBA".png');
  const png = new PNG({ width: 83, height: 57 });
  const draw = mulberry32(7005);
  for (let i = 0; i < png.data.length; i++) png.data[i] = Math.floor(draw() * 256);
  writeFileSync(color, PNG.sync.write(png));
  const extra = formats(dir);
  for (const name of ALGORITHM_NAMES) {
    const start = live;
    const saved = fixture(name === "jarvis-judice-ninke" ? "jjn" : name);
    const exact = existsSync(saved) && name !== "random";
    compare(gradient, name, 42, 16, exact ? saved : undefined);
    compare(color, name);
    for (const path of extra) compare(path, name);
    if (name === "random" || name.startsWith("shuffled")) {
      const a = compare(color, name, 0, 4);
      const b = compare(color, name, 4294967295, 4);
      assert(!Buffer.from(a).equals(Buffer.from(b)), name + " must respond to seed");
      if (name.startsWith("shuffled")) compare(color, name, 7, 1);
    }
    console.log(name, live - start, "live matches", exact ? "+ saved PNG" : "");
  }
  assert.equal(golden, 10);

  // The saved Math.random draw is unrecoverable. Its white count is a sum
  // of Bernoulli trials with the input's linear intensities as probabilities.
  const source = loadImage(gradient).pixels;
  const random = loadImage(fixture("random")).pixels;
  assert.equal(source.length, random.length);
  let mean = 0, variance = 0, whites = 0;
  for (let i = 0; i < source.length; i++) {
    assert(random[i] === 0 || random[i] === 1);
    whites += random[i];
    mean += source[i];
    variance += source[i] * (1 - source[i]);
  }
  assert(Math.abs(whites - mean) < 6 * Math.sqrt(variance));
  console.log("random.png white count", whites, "expected", mean.toFixed(1));
  const result = JSON.parse(run(color, "--dry-run", "--json"));
  assert.equal(result.input, color);
  assert.equal(result.output, color.slice(0, -4) + "-dithered.png");
  assert.equal(result.algorithm, "floyd-steinberg");
  assert.equal(result.pixelCount, 83 * 57);
  assert(!existsSync(result.output));
  for (const args of [[color, "-a", "fake"], [color, "--palette-size", "0"], [import.meta.path]]) {
    assert.equal(Bun.spawnSync([bin, ...args]).exitCode, 1);
  }
  console.log(live, "exact live comparisons,", golden, "exact fixtures, 1 statistical fixture, CLI checks passed");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
