// Redraw the site's own 1-bit art with the native CLI. The page never runs this.
// Needs build/blood-lid and dwebp. Run it after changing a sample or the wordmark.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";

const dir = mkdtempSync(join(tmpdir(), "lid-art-"));
const site = join(import.meta.dir, "../docs");

function dither(input: string, output: string, algorithm: string) {
  const out = join(dir, "out.png");
  execFileSync("build/blood-lid", [input, "-o", out, "-a", algorithm]);
  const png = PNG.sync.read(readFileSync(out));
  writeFileSync(join(site, output), PNG.sync.write(png, { colorType: 0, deflateLevel: 9 }));
}

function ramp(width: number, height: number, tone: (x: number, y: number) => number) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    png.data.fill(Math.round(tone(i % width / (width - 1), Math.floor(i / width) / (height - 1)) * 255), i * 4, i * 4 + 3);
    png.data[i * 4 + 3] = 255;
  }
  const path = join(dir, "ramp.png");
  writeFileSync(path, PNG.sync.write(png));
  return path;
}

// Letters with two-dot strokes. Each dot becomes a 4×4 Bayer cell that thins toward the foot.
const letters: Record<string, string> = {
  b: "##.... ##.... ##.... #####. ##..## ##..## ##..## ##..## #####.",
  l: "## ## ## ## ## ## ## ## ##",
  o: "...... ...... ...... .####. ##..## ##..## ##..## ##..## .####.",
  d: "....## ....## ....## .##### ##..## ##..## ##..## ##..## .#####",
  i: "## ## .. ## ## ## ## ## ##",
  "-": ".... .... .... .... .... #### #### .... ....",
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function wordmark(text: string) {
  const rows = Array.from({ length: 9 }, (_, y) => [...text].map(c => letters[c].split(" ")[y]).join("."));
  const width = rows[0].length * 4;
  let path = "";
  for (let y = 0; y < 36; y++) {
    const keep = Math.min(16, 16 - (y - 16) * 0.5);
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && rows[y >> 2][x >> 2] === "#" && BAYER[(y & 3) * 4 + (x & 3)] < keep;
      if (on && start < 0) start = x;
      if (!on && start >= 0) { path += `M${start} ${y}h${x - start}v1h-${x - start}z`; start = -1; }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 36" shape-rendering="crispEdges"><path d="${path}"/></svg>\n`;
}

try {
  for (const [name, side, output, top, height] of [
    ["norm", 96, "samples/norm.png", 32, 60], ["wave", 96, "samples/wave.png", 8, 60],
    ["earthrise", 96, "samples/earthrise.png", 19, 60], ["athlete", 96, "samples/athlete.png", 16, 60],
    ["norm", 450, "still.png", 0, 450], ["athlete", 320, "marble.png", 30, 260],
  ] as const) {
    const png = join(dir, "sample.png");
    execFileSync("dwebp", ["-quiet", "-resize", `${side}`, `${side}`, join(site, `samples/${name}.webp`), "-o", png]);
    const whole = PNG.sync.read(readFileSync(png));
    const part = new PNG({ width: side, height });
    PNG.bitblt(whole, part, 0, top, side, height, 0, 0);
    writeFileSync(png, PNG.sync.write(part));
    dither(png, output, "floyd-steinberg");
  }
  dither(ramp(96, 48, x => x ** 1.6), "swatch.png", "floyd-steinberg");
  dither(ramp(64, 48, (_, y) => (1 - y) ** (1 / 2.2)), "fade.png", "bayer-2");
  writeFileSync(join(site, "wordmark.svg"), wordmark("blood-lid"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
