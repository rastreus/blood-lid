// Inputs shared by the native and Wasm comparisons.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An odd-sized RGBA image of noise, with a name that needs quoting. */
export function noise(dir: string) {
  const path = join(dir, 'odd "RGBA".png');
  const png = new PNG({ width: 83, height: 57 });
  const draw = mulberry32(7005);
  for (let i = 0; i < png.data.length; i++) png.data[i] = Math.floor(draw() * 256);
  writeFileSync(path, PNG.sync.write(png));
  return path;
}
