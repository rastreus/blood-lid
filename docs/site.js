const $ = id => document.getElementById(id);

const OVERLAYS = {
  cosmic: "Cosmic", aurora: "Aurora", blood: "Blood", sodium: "Sodium", phosphor: "Phosphor",
  cyanotype: "Cyanotype", riso: "Riso", lagoon: "Lagoon", solaris: "Solaris", none: "None",
};
const FAMILIES = [
  ["Error diffusion", /^(?!random|bayer|shuffled)/],
  ["Ordered", /^bayer/],
  ["Shuffled", /^shuffled/],
  ["Noise", /^random/],
];
const TITLES = {
  random: "Random", "bayer-0": "Bayer 2×2", "bayer-1": "Bayer 4×4", "bayer-2": "Bayer 8×8", "bayer-3": "Bayer 16×16",
  "bayer-4": "Bayer 32×32", "shuffled-bayer-2": "Shuffled Bayer 2×2", "shuffled-bayer-4": "Shuffled Bayer 4×4",
  "floyd-steinberg": "Floyd–Steinberg", atkinson: "Atkinson", "jarvis-judice-ninke": "Jarvis, Judice & Ninke",
  stucki: "Stucki", "sierra-2row": "Sierra 2-row", "sierra-3row": "Sierra 3-row", burkes: "Burkes",
};
const ALT = {
  norm: $("still").alt,
  wave: "Hokusai’s great wave curls over three boats, with Mount Fuji far behind",
  athlete: "Marble head of a young athlete with thick curls",
  earthrise: "Earth, half in shadow, above the Moon’s horizon",
};

/* ---------- The library, in a worker ---------- */
const worker = new Worker(new URL("worker.js", import.meta.url), { type: "module" });
const waiting = new Map();
let calls = 0;
const ready = new Promise((resolve, reject) => {
  worker.onerror = () => reject(new Error("The worker did not start"));
  worker.onmessage = ({ data }) => {
    if (data.algorithms) return resolve(data.algorithms);
    if (!data.id) return reject(new Error(data.error));
    const { resolve: done, reject: fail } = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) fail(new Error(data.error));
    else done({ image: new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height), ms: data.ms });
  };
});
function dither({ data, width, height }, options) {
  const pixels = data.slice().buffer;
  return new Promise((resolve, reject) => {
    waiting.set(++calls, { resolve, reject });
    worker.postMessage({ id: calls, pixels, width, height, options }, [pixels]);
  });
}

/* ---------- The picture ---------- */
let source;
const sizes = new Map(); // The current picture at the sizes in use, before dithering

function scaled(width, height) {
  const key = `${width}x${height}`;
  if (!sizes.has(key)) {
    const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true });
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, width, height);
    if (sizes.size > 8) sizes.clear();
    sizes.set(key, context.getImageData(0, 0, width, height));
  }
  return sizes.get(key);
}

// A dot is a whole number of screen pixels, or the pattern would blur.
async function render(canvas, box, dot, options) {
  const width = Math.max(1, Math.ceil(box.width * devicePixelRatio / dot - .01));
  const height = Math.max(1, Math.ceil(box.height * devicePixelRatio / dot - .01));
  const { image, ms } = await dither(scaled(width, height), options);
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").putImageData(image, 0, 0);
  canvas.style.width = `${width * dot / devicePixelRatio}px`;
  canvas.style.height = `${height * dot / devicePixelRatio}px`;
  return { width, height, ms };
}

let drawing = false, stale = false;
async function draw() {
  stale = true;
  if (drawing || !source) return;
  drawing = true;
  try {
    while (stale) {
      stale = false;
      const { width, height, ms } = await render($("picture"), $("plate").getBoundingClientRect(), +$("dot").value,
        { algorithm: $("algorithm").value, paletteSize: +$("palette").value });
      $("status").textContent = `${width} × ${height} dots in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
      $("save").disabled = false;
    }
  } catch (error) {
    $("status").textContent = error.message;
  } finally {
    drawing = false;
  }
}

/* ---------- The contact sheet, drawn when it comes near ---------- */
let near = false, sheets = 0;
async function drawSheet() {
  if (!near || !source) return;
  const turn = ++sheets;
  for (const tile of $("sheet").children) {
    const canvas = tile.firstChild;
    const side = canvas.getBoundingClientRect().width;
    // Take the middle of a picture that is not square
    const ratio = source.naturalWidth / source.naturalHeight;
    const box = { width: side * Math.max(1, ratio), height: side * Math.max(1, 1 / ratio) };
    const scratch = document.createElement("canvas");
    const dot = Math.max(1, Math.round(devicePixelRatio));
    await render(scratch, box, dot, { algorithm: tile.value });
    if (turn !== sheets) return;
    const size = Math.min(scratch.width, scratch.height);
    canvas.width = canvas.height = size;
    canvas.getContext("2d").drawImage(scratch, (size - scratch.width) >> 1, (size - scratch.height) >> 1);
  }
}
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  near = true;
  observer.disconnect();
  drawSheet();
}, { rootMargin: "400px" }).observe($("sheet"));

/* ---------- Choosing ---------- */
let loads = 0;
async function show(url, alt) {
  const turn = ++loads;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    if (turn === loads) $("status").textContent = "That file is not a picture this browser can read";
    return false;
  }
  if (turn !== loads) return false;
  source = image;
  sizes.clear();
  $("still").alt = alt;
  $("plate").style.setProperty("--ratio", image.naturalWidth / image.naturalHeight);
  screen = measure();
  draw();
  drawSheet();
  return true;
}

async function open(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  if (await show(url, file.name)) {
    for (const radio of document.querySelectorAll("[name=picture]")) radio.checked = false;
  }
  URL.revokeObjectURL(url);
}

function choose(name) {
  $("algorithm").value = name;
  $("palette").disabled = !name.startsWith("shuffled");
  for (const tile of $("sheet").children) tile.ariaPressed = tile.value === name;
  label();
  draw();
}

function label() {
  $("dot-value").textContent = `${$("dot").value} px`;
  $("palette-value").textContent = $("palette").disabled ? "" : $("palette").value;
}

function rule(name) {
  for (const { cssRules } of document.styleSheets) {
    for (const { selectorText, style } of cssRules) if (selectorText === `[data-overlay="${name}"]`) return style;
  }
}
function css(name) {
  const style = rule(name);
  if (!style) return "/* No overlay. Two colours: black and white. */";
  const layer = (part, blend) => {
    const value = style.getPropertyValue(`--${part}`).trim();
    const lines = value.split(/, (?=linear|radial|conic)/).map(line => line.length < 56 ? line : line.replace(/, (?=#)/g, ",\n      "));
    return value && `.picture::${part === "paper" ? "before" : "after"} {\n  background:\n    ${lines.join(",\n    ")};\n  mix-blend-mode: ${blend};\n}`;
  };
  return [
    ".picture {\n  position: relative;\n  isolation: isolate;\n}",
    ".picture::before,\n.picture::after {\n  content: \"\";\n  position: absolute;\n  inset: 0;\n}",
    layer("paper", style.getPropertyValue("--blend").trim() || "multiply"),
    layer("ink", "lighten"),
  ].filter(Boolean).join("\n");
}
function wear(name) {
  const change = () => { $("plate").dataset.overlay = $("sheet").dataset.overlay = name; };
  const still = $("plate").dataset.overlay === name || matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || !document.startViewTransition) change();
  else document.startViewTransition(change).ready.catch(() => {}); // Resized or changed again. The overlay is on regardless.
  $("css").textContent = css(name);
  document.querySelector(`[name=overlay][value=${name}]`).checked = true;
  for (const copy of $("strip").children) copy.ariaPressed = copy.value === name;
}

for (const [value, title] of Object.entries(OVERLAYS)) {
  $("overlays").insertAdjacentHTML("beforeend",
    `<label><input type="radio" name="overlay" value="${value}"><span class="tile swatch" data-overlay="${value}"></span><span>${title}</span></label>`);
  if (value !== "none") $("strip").insertAdjacentHTML("beforeend",
    `<button type="button" value="${value}"><i data-overlay="${value}"></i>${title}</button>`);
}
wear("cosmic");
// Start near 480 dots across, whatever the screen.
$("dot").value = Math.round($("plate").offsetWidth * devicePixelRatio / 480);
label();

$("pictures").addEventListener("change", ({ target }) => {
  if (target.type === "file") open(target.files[0]).then(() => { target.value = ""; });
  else show(`samples/${target.value}.webp`, ALT[target.value]);
});
$("overlays").addEventListener("change", ({ target }) => wear(target.value));
$("strip").addEventListener("click", ({ target }) => {
  const copy = target.closest("button");
  if (copy) wear(copy.value);
});
$("algorithm").addEventListener("change", ({ target }) => choose(target.value));
for (const [id, step] of [["previous", -1], ["next", 1]]) {
  $(id).addEventListener("click", () => {
    const { options, selectedIndex } = $("algorithm");
    choose(options[(selectedIndex + step + options.length) % options.length].value);
  });
}
for (const id of ["dot", "palette"]) $(id).addEventListener("input", () => { label(); draw(); });
$("sheet").addEventListener("click", ({ target }) => {
  const tile = target.closest("button");
  if (!tile) return;
  choose(tile.value);
  $("plate").scrollIntoView({ block: "nearest" });
});
$("save").addEventListener("click", () => $("picture").toBlob(blob => {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `blood-lid-${$("algorithm").value}.png` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}));
$("copy").addEventListener("click", async ({ target }) => {
  try {
    await navigator.clipboard.writeText($("css").textContent);
    target.textContent = "Copied";
  } catch {
    getSelection().selectAllChildren($("css"));
    target.textContent = "Selected";
  }
  setTimeout(() => { target.textContent = "Copy CSS"; }, 1500);
});
$("controls").addEventListener("submit", event => event.preventDefault());
addEventListener("dragover", event => event.preventDefault());
addEventListener("drop", event => { event.preventDefault(); open(event.dataTransfer.files[0]); });

// The gradients lean toward the pointer. They move as layers, so nothing is painted again.
if (matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) {
  $("plate").addEventListener("pointermove", ({ clientX, clientY }) => {
    const box = $("plate").getBoundingClientRect();
    $("plate").style.setProperty("--x", `${(clientX - box.left - box.width / 2) * .16}px`);
    $("plate").style.setProperty("--y", `${(clientY - box.top - box.height / 2) * .16}px`);
  });
}

// Draw again for a new window size, but not for the plate's own change of shape.
let resizing, screen = "";
const measure = () => `${innerWidth} ${$("plate").offsetWidth} ${devicePixelRatio}`;
new ResizeObserver(() => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    if (measure() === screen) return;
    screen = measure();
    sizes.clear();
    draw();
    drawSheet();
  }, 120);
}).observe(document.body);

$("save").disabled = true;
try {
  const names = await ready;
  $("algorithm").replaceChildren(...FAMILIES.map(([title, test]) => {
    const group = Object.assign(document.createElement("optgroup"), { label: title });
    group.append(...names.filter(name => test.test(name)).map(name => new Option(TITLES[name] ?? name, name)));
    return group;
  }));
  $("sheet").innerHTML = [...$("algorithm").options].map(({ value, text }) =>
    `<button type="button" value="${value}"><canvas></canvas><span>${text.replace("&", "&amp;")}</span></button>`).join("");
  choose("floyd-steinberg");
  await show("samples/norm.webp", ALT.norm);
} catch (error) {
  $("status").textContent = `Wasm did not load. ${error.message}`;
}
