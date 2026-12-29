// Checks docs/ in headless Chrome, served under /blood-lid/ as GitHub Pages does.
//   node --test test/site.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, normalize, dirname, resolve } from "node:path";
import { after, before, describe, test } from "node:test";
import { launch } from "./chrome.mjs";

const { PNG } = createRequire(import.meta.url)("pngjs");
const docs = join(import.meta.dirname, "../docs");
const lid = resolve(process.env.LID_DIR ?? join(import.meta.dirname, "../../lid"));
const hash = data => createHash("sha256").update(data).digest("hex");
const SHEET = '[...document.querySelectorAll("#sheet canvas")].every(c => c.width === c.height && c.width !== 300 && c.width > 50)';
const READY = '/dots in/.test(document.getElementById("status").textContent)';
const PIXELS = `(async () => {
  const c = document.getElementById("picture");
  const { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return { width: c.width, height: c.height, hash: [...new Uint8Array(digest)].join(),
    pure: data.every((v, i) => i % 4 === 3 ? v === 255 : v === data[i - i % 4] && (v === 0 || v === 255)),
    white: data.reduce((n, v, i) => n + (i % 4 === 0 && v === 255), 0) };
})()`;

describe("docs/", { concurrency: 6 }, () => {

let chrome;
const scratch = mkdtempSync(join(tmpdir(), "lid-site-"));
before(async () => {
  chrome = await launch({ files: { "gradient.png": join(lid, "test/gradient.png") } });
});
after(async () => {
  await chrome?.close();
  rmSync(scratch, { recursive: true, force: true });
});

const VIEWPORTS = [
  [320, 568, 2], [360, 740, 3], [390, 844, 3], [600, 960, 2], [768, 1024, 2], [844, 390, 3],
  [1024, 768, 1], [1280, 720, 1], [1440, 900, 2], [1920, 1080, 1], [2560, 1440, 1],
];
for (const [width, height, scale] of VIEWPORTS) for (const dark of [false, true]) {
  test(`${width}×${height} ${dark ? "dark" : "light"}`, async () => {
    const page = await chrome.open("./", { width, height, scale, dark, touch: width < 900 });
    await page.until(READY);
    const seen = await page.run(wide => {
      const box = id => document.getElementById(id).getBoundingClientRect().toJSON();
      const small = [...document.querySelectorAll("button, select, input, nav a")].filter(e => {
        const { width, height } = e.getBoundingClientRect();
        return getComputedStyle(e).display !== "none" && width && (width < 24 || height < 20);
      }).map(e => e.outerHTML);
      const spill = [...document.querySelectorAll("main *, footer *")].filter(e => {
        if (e.closest("pre, .plate") || e.closest("h1")) return false;
        const { right, left, width } = e.getBoundingClientRect();
        return width && (right > wide + 1 || left < -1);
      }).map(e => e.outerHTML.slice(0, 120));
      return { over: Math.max(innerWidth, document.documentElement.scrollWidth) - wide, small, spill, plate: box("plate"),
        page: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color };
    }, width);
    assert.equal(seen.over, 0, "The page scrolls sideways");
    assert.deepEqual(seen.spill, []);
    assert.deepEqual(seen.small, []);
    assert(seen.plate.top < height * .3 && seen.plate.width > Math.min(width, height) * .6, "The picture leads");
    const [black, white] = ["rgb(0, 0, 0)", "rgb(255, 255, 255)"];
    assert.deepEqual([seen.page, seen.ink], dark ? [black, white] : [white, black]);
    const pixels = await page.run(PIXELS);
    assert(pixels.pure && pixels.white > 100 && pixels.white < pixels.width * pixels.height);
    // No label is cut off or runs into the next.
    assert.deepEqual(await page.run(() => [...document.querySelectorAll(".choices label > span:last-child, .sheet span, .strip button")].filter(e =>
      e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" || e.scrollHeight > e.clientHeight + 1 && e.closest(".sheet")
      || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 4).map(e => e.textContent)), []);
    // Draw the lazy sheet too, then look at everything the page asked for and said.
    await page.run('document.getElementById("sheet").scrollIntoView({ behavior: "instant" })');
    await page.until(SHEET);
    assert.deepEqual(page.requests.filter(url => !/^(data|blob):/.test(url) && !url.startsWith(page.site)), []);
    assert.deepEqual(page.errors, []);
    if (process.env.SHOTS) await page.shot(join(process.env.SHOTS, `${width}-${dark ? "dark" : "light"}.png`), true);
  });
}

test("every link, asset and anchor resolves", () => {
  const html = readFileSync(join(docs, "index.html"), "utf8");
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const local = [];
  for (const [, to] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (to.startsWith("#")) assert(ids.has(to.slice(1)), to);
    else if (/^https?:/.test(to)) assert(to.startsWith("https:"), to);
    else local.push(to);
  }
  for (const file of ["index.html", "site.css", "overlays.css"]) {
    for (const [, to] of readFileSync(join(docs, file), "utf8").matchAll(/url\(([^"')]+)\)/g)) local.push(to);
  }
  const js = readFileSync(join(docs, "site.js"), "utf8");
  for (const [, name] of html.matchAll(/name="picture" value="([^"]+)"/g)) local.push(`samples/${name}.webp`);
  for (const [, to] of js.matchAll(/new URL\("([^"]+)"/g)) local.push(to);
  for (const [, id] of js.matchAll(/\$\("([^"]+)"\)/g)) assert(ids.has(id), `#${id}`);
  assert(local.length >= 20);
  for (const to of local) {
    assert(!to.startsWith("/") && existsSync(join(docs, to)), to);
  }
  // Nothing is shipped that nothing uses.
  const used = new Set([...local.map(to => normalize(to)), "index.html", ".nojekyll", "lid.wasm", "lid.js"]);
  const files = readdirSync(docs, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
    .map(e => join(e.parentPath, e.name).slice(docs.length + 1));
  assert.deepEqual(files.filter(name => !used.has(name)), []);
  assert(readFileSync(join(docs, "lid.wasm")).length < 40000 && html.includes("34&nbsp;KB"));
});

test("Chrome's own decoder, canvas and Wasm give the native CLI's pixels", async () => {
  const page = await chrome.open("./");
  const seen = await page.run(async () => {
    const { load } = await import(new URL("lid.js", location.href));
    const lid = await load();
    const image = new Image();
    image.src = "gradient.png";
    await image.decode();
    const context = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d", { willReadFrequently: true });
    const result = {};
    for (const algorithm of lid.algorithms) {
      context.drawImage(image, 0, 0);
      const pixels = lid.dither(context.getImageData(0, 0, image.width, image.height), { algorithm });
      context.putImageData(pixels, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      result[algorithm] = [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map(b => b.toString(16).padStart(2, "0")).join("");
    }
    return result;
  });
  assert.equal(Object.keys(seen).length, 15);
  let saved = 0;
  for (const [name, digest] of Object.entries(seen)) {
    const out = join(scratch, name + ".png");
    execFileSync(join(docs, "../build/blood-lid"), [join(lid, "test/gradient.png"), "-o", out, "-a", name, "--seed", "42"]);
    assert.equal(digest, hash(PNG.sync.read(readFileSync(out)).data), name);
    const golden = join(lid, "test", (name === "jarvis-judice-ninke" ? "jjn" : name) + ".png");
    if (name === "random" || !existsSync(golden)) continue;
    assert.equal(digest, hash(PNG.sync.read(readFileSync(golden)).data), name);
    saved++;
  }
  assert.equal(saved, 10);
});

for (const scale of [1, 1.5, 2, 3]) test(`dots are whole screen pixels at ${scale}×`, async () => {
  const page = await chrome.open("./", { width: 1100, height: 700, scale, still: true });
  await page.until(READY);
  await page.run('document.querySelector("[name=overlay][value=none]").click(); const d = document.getElementById("dot"); d.value = 3; d.dispatchEvent(new Event("input"))');
  await page.until(`document.getElementById("picture").width === ${Math.ceil(620 * scale / 3 - .01)}`);
  await page.pause(100);
  const { width, data } = PNG.sync.read(await page.shot());
  const side = Math.floor(620 * scale / 3) * 3;
  let soft = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const at = (y * width + x) * 4;
    const dot = ((y - y % 3) * width + x - x % 3) * 4;
    if ((data[at] !== 0 && data[at] !== 255) || data[at] !== data[dot]) soft++;
  }
  assert.equal(soft, 0, "Blurred or uneven dots");
});

test("nine overlays recolour black and white without touching the picture", async () => {
  const page = await chrome.open("./", { width: 1100, height: 700, still: true });
  await page.until(READY);
  await page.run('document.getElementById("sheet").scrollIntoView({ behavior: "instant" })');
  await page.until(SHEET);
  await page.run('scrollTo({ top: 0, behavior: "instant" })');
  // Count every way a picture could be drawn again.
  await page.run(`window.draws = 0;
    for (const [on, name] of [[CanvasRenderingContext2D.prototype, "putImageData"], [CanvasRenderingContext2D.prototype, "drawImage"], [Worker.prototype, "postMessage"]]) {
      const real = on[name]; on[name] = function () { draws++; return real.apply(this, arguments); };
    }`);
  const before = await page.run(PIXELS);
  const names = await page.run('[...document.querySelectorAll("[name=overlay]")].map(e => e.value)');
  assert.equal(names.length, 10);
  const dots = await page.run(`(() => { const c = document.getElementById("picture"), { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    const dot = +document.getElementById("dot").value, out = [];
    for (let i = 0; i < c.width * c.height; i += 97) out.push([i % c.width * dot, Math.floor(i / c.width) * dot, data[i * 4]]);
    return out.filter(([x, y]) => x < 619 && y < 619); })()`);
  const looks = new Set();
  for (const name of names) {
    await page.run(`document.querySelector("[name=overlay][value=${name}]").click()`);
    await page.pause(60);
    const { width, data } = PNG.sync.read(await page.shot());
    // Black and white must stay easy to tell apart in every part of the picture.
    const cells = Array.from({ length: 9 }, () => ({ 0: [], 255: [] }));
    for (const [x, y, tone] of dots) {
      const at = (y * width + x) * 4;
      const [r, g, b] = [0, 1, 2].map(k => { const v = data[at + k] / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
      cells[Math.floor(y / 207) * 3 + Math.floor(x / 207)][tone].push(.2126 * r + .7152 * g + .0722 * b);
    }
    for (const cell of cells) {
      const low = Math.max(...cell[0]), high = Math.min(...cell[255]);
      assert((high + .05) / (low + .05) >= 2, `${name} contrast ${((high + .05) / (low + .05)).toFixed(2)}`);
    }
    looks.add(hash(data));
    const css = await page.run('document.getElementById("css").textContent');
    assert(name === "none" ? css.startsWith("/*") : /mix-blend-mode: (multiply|difference)/.test(css), css);
    assert.equal(await page.run('document.getElementById("sheet").dataset.overlay'), name);
  }
  assert.equal(looks.size, 10);
  assert.deepEqual(await page.run(PIXELS), before);
  assert.equal(await page.run("draws"), 0);
  // The CSS on offer draws what the page draws.
  const same = await page.run(() => {
    const made = document.head.appendChild(document.createElement("style"));
    const probe = document.body.appendChild(Object.assign(document.createElement("div"), { className: "picture" }));
    const wrong = [];
    for (const radio of document.querySelectorAll("[name=overlay]:not([value=none])")) {
      radio.click();
      made.textContent = document.getElementById("css").textContent;
      for (const part of ["::before", "::after"]) for (const key of ["backgroundImage", "mixBlendMode"]) {
        const want = getComputedStyle(document.getElementById("sheet"), part);
        if (want.backgroundImage !== "none" && getComputedStyle(probe, part)[key] !== want[key]) wrong.push([radio.value, part, key]);
      }
    }
    return wrong;
  });
  assert.deepEqual(same, []);
});

test("the controls drive the library", async () => {
  const page = await chrome.open("./", { still: true });
  await page.until(READY);
  const first = await page.run(PIXELS);
  assert.equal(await page.run('document.querySelectorAll("#algorithm option").length'), 15);
  assert(await page.run('document.getElementById("palette").disabled'));
  const change = async code => {
    const old = (await page.run(PIXELS)).hash;
    await page.run(code);
    await page.until(`(async () => (await ${PIXELS}).hash !== "${old}")()`);
    return page.run(PIXELS);
  };
  await change('document.getElementById("next").click()');
  await change('document.getElementById("previous").click()');
  assert.equal((await page.run(PIXELS)).hash, first.hash);
  await change('document.querySelector("#sheet [value=shuffled-bayer-4]").click()');
  assert.equal(await page.run('document.getElementById("algorithm").value'), "shuffled-bayer-4");
  assert(!await page.run('document.getElementById("palette").disabled'));
  await change('const p = document.getElementById("palette"); p.value = 3; p.dispatchEvent(new Event("input"))');
  await change('document.querySelector("[name=picture][value=wave]").click()');
  const coarse = await change('const d = document.getElementById("dot"); d.value = 8; d.dispatchEvent(new Event("input"))');
  assert.deepEqual([coarse.width, coarse.height], [113, 113]);
  await page.run('document.querySelector("#strip [value=riso]").click()');
  assert.equal(await page.run('document.querySelector("[name=overlay]:checked").value + document.getElementById("plate").dataset.overlay'), "risoriso");
  assert.deepEqual(page.errors, []);
});

test("a visitor's picture keeps its shape, and a bad file changes nothing", async () => {
  const page = await chrome.open("./", { still: true });
  await page.until(READY);
  const choose = async file => {
    const { root } = await page.tell("DOM.getDocument");
    const { nodeId } = await page.tell("DOM.querySelector", { nodeId: root.nodeId, selector: "#file" });
    await page.tell("DOM.setFileInputFiles", { nodeId, files: [file] });
  };
  const png = new PNG({ width: 300, height: 120 });
  for (let i = 0; i < 36000; i++) png.data.set([i % 300 * 255 / 299, 90, 160, 255], i * 4);
  writeFileSync(join(scratch, "mine.png"), PNG.sync.write(png));
  await choose(join(scratch, "mine.png"));
  await page.until('document.getElementById("still").alt === "mine.png" && document.getElementById("picture").width > 2 * document.getElementById("picture").height');
  assert(!await page.run('!!document.querySelector("[name=picture]:checked")'));
  const mine = await page.run(PIXELS);
  assert(mine.pure);
  writeFileSync(join(scratch, "bad.png"), "not a picture");
  await choose(join(scratch, "bad.png"));
  await page.until('/not a picture/.test(document.getElementById("status").textContent)');
  assert.deepEqual(await page.run(PIXELS), mine);
  assert.deepEqual(page.errors, []);
});

test("without Wasm the page still shows a picture and says why", async () => {
  const broken = await launch({ files: { "lid.wasm": "/nonexistent" } });
  try {
    const page = await broken.open("./");
    await page.until('/did not load/.test(document.getElementById("status").textContent)');
    assert(await page.run('document.getElementById("still").naturalWidth === 450'));
  } finally {
    await broken.close();
  }
});

});
