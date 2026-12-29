// Independent tiny PNG inputs. Nonzero filters operate on arbitrary residuals.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

function word(n: number) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(tag: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(tag), data]);
  return Buffer.concat([word(data.length), body, word(crc32(body))]);
}

export function formats(dir: string) {
  const paths: string[] = [];
  for (const [color, depth, channels] of [
    [0, 1, 1], [0, 4, 1], [3, 2, 1], [4, 8, 2], [2, 16, 3], [6, 16, 4], [2, 8, 3],
  ]) {
    const adam = color === 2 && depth === 8;
    const w = 13, h = 11;
    const header = Buffer.concat([word(w), word(h), Buffer.from([depth, color, 0, 0, +adam])]);
    const chunks = [Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header)];
    if (color === 3) {
      chunks.push(chunk("PLTE", Buffer.from("ff000000ff000000ffffffff", "hex")));
      chunks.push(chunk("tRNS", Buffer.from([0, 255, 255, 128])));
    }
    if (color === 0) chunks.push(chunk("tRNS", Buffer.from([0, (1 << depth) - 1])));
    const passes = adam ? [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]] : [[0,0,1,1]];
    const raw: number[] = [];
    for (const [x, y, dx, dy] of passes) {
      const bytes = Math.ceil(Math.ceil((w - x) / dx) * channels * depth / 8);
      for (let row = y; row < h; row += dy) {
        raw.push(row % 5);
        for (let i = 0; i < bytes; i++) raw.push((i * 173 + row * 47 + 134) & 255);
      }
    }
    const z = deflateSync(Buffer.from(raw));
    chunks.push(chunk("IDAT", z.subarray(0, 5)), chunk("IDAT", z.subarray(5)), chunk("IEND", Buffer.alloc(0)));
    const path = join(dir, `type-${color}-depth-${depth}.png`);
    writeFileSync(path, Buffer.concat(chunks));
    paths.push(path);
  }
  return paths;
}
