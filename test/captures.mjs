// Retake the pictures in captures/. Run from anywhere: node test/captures.mjs
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./chrome.mjs";

const out = join(import.meta.dirname, "../captures");
mkdirSync(out, { recursive: true });
const desktop = { width: 1440, height: 900, scale: 2 };
const mobile = { width: 390, height: 844, scale: 3, touch: true };
const shots = [
  ["desktop-light-cosmic", { ...desktop }, {}],
  ["desktop-dark-cosmic", { ...desktop, dark: true }, {}],
  ["desktop-light-wave-lagoon", { ...desktop }, { picture: "wave", overlay: "lagoon" }],
  ["desktop-dark-marble-riso", { ...desktop, dark: true }, { picture: "athlete", overlay: "riso", algorithm: "atkinson" }],
  ["desktop-light-algorithms", { ...desktop }, { picture: "athlete", overlay: "sodium", at: "algorithms" }],
  ["desktop-dark-overlays", { ...desktop, dark: true }, { at: "colour" }],
  ["mobile-light-cosmic", { ...mobile }, {}],
  ["mobile-dark-wave-aurora", { ...mobile, dark: true }, { picture: "wave", overlay: "aurora" }],
  ["mobile-dark-overlays", { ...mobile, dark: true }, { at: "colour" }],
];
const chrome = await launch();
try {
  await Promise.all(shots.map(async ([name, size, { picture, overlay, algorithm, at }]) => {
    const page = await chrome.open("./", { ...size, still: true });
    await page.until('/dots in/.test(document.getElementById("status").textContent)');
    if (algorithm) await page.run(`document.querySelector('#sheet [value="${algorithm}"]').click()`);
    if (overlay) await page.run(`document.querySelector('[name=overlay][value=${overlay}]').click()`);
    if (picture) await page.run(`document.querySelector('[name=picture][value=${picture}]').click()`);
    await page.pause(600);
    await page.run(at ? `document.getElementById("${at}").scrollIntoView({ behavior: "instant" })` : 'scrollTo({ top: 0, behavior: "instant" })');
    await page.pause(1500);
    await page.shot(join(out, name + ".png"));
    if (page.errors.length) throw new Error(page.errors.join("\n"));
  }));
} finally {
  await chrome.close();
}
