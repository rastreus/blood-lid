// Hold docs/lid.wasm, through the page's own bridge, to the native CLI on the
// oracle's inputs and to the pictures lid saved.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { PNG } from "pngjs";
import { load } from "../docs/lid.js";
import { formats } from "./formats";
import { noise } from "./inputs";

const exec = promisify(execFile);
const lid = resolve(process.env.LID_DIR ?? "../lid");
const dir = mkdtempSync(join(import.meta.dir, ".oracle-"));
const read = (path: string) => PNG.sync.read(readFileSync(path));

try {
  const wasm = readFileSync(process.argv[2] ?? "docs/lid.wasm");
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)), [], "The module imports nothing");
  const { algorithms, dither } = await load(wasm);
  assert.equal(algorithms.length, 15);

  let native = 0, saved = 0;
  async function compare(path: string, algorithm: string, seed = 42, paletteSize = 16) {
    const out = join(dir, `${native++}.png`);
    await exec("build/blood-lid", [path, "-o", out, "-a", algorithm, "--seed", `${seed}`, "--palette-size", `${paletteSize}`]);
    const expected = read(out);
    const actual = dither(read(path), { algorithm, seed, paletteSize });
    assert.deepEqual([actual.width, actual.height], [expected.width, expected.height]);
    assert(expected.data.equals(actual.data), `${algorithm} ${path} seed ${seed} palette ${paletteSize}`);
    return actual.data;
  }

  const gradient = join(lid, "test/gradient.png");
  const color = noise(dir);
  const extra = formats(dir);
  await Promise.all(algorithms.map(async (name: string) => {
    const pixels = await compare(gradient, name);
    const file = join(lid, "test", (name === "jarvis-judice-ninke" ? "jjn" : name) + ".png");
    if (name !== "random" && existsSync(file)) {
      assert(read(file).data.equals(pixels), `${name} against lid's saved PNG`);
      saved++;
    }
    for (const path of [color, ...extra]) await compare(path, name);
    if (name === "random" || name.startsWith("shuffled")) {
      const a = await compare(color, name, 0, 4);
      const b = await compare(color, name, 4294967295, 4);
      assert(!a.equals(b), name + " must respond to seed");
      if (name.startsWith("shuffled")) await compare(color, name, 7, 1);
    }
  }));
  assert.equal(saved, 10);

  // Refusals leave the pixels alone and the instance usable.
  const image = read(color);
  const before = Buffer.from(image.data);
  const refused = [
    [image, { algorithm: "threshold" }], [image, { paletteSize: 0 }], [image, { paletteSize: 2.5 }],
    [image, { seed: -1 }], [{ data: image.data, width: 82, height: 57 }, {}], [{ data: new Uint8Array(0), width: 0, height: 0 }, {}],
  ];
  for (const [input, options] of refused) assert.throws(() => dither(input, options), RangeError);
  assert(before.equals(image.data));
  await compare(color, "burkes");
  console.log(native, "Wasm pictures match the native CLI,", saved, "match lid's saved PNGs,", refused.length, "refusals passed");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
