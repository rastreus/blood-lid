// What an overlay costs, from a Chrome trace. The gradients follow the pointer for three
// seconds over the largest sample, at one screen pixel per dot on a 2× display, then the
// overlay changes every half second. Smaller pictures and an empty page are the controls.
//   node test/smooth.mjs
// Frame rate itself is not reported. A headless browser's display clock is not a display.
import assert from "node:assert/strict";
import { launch } from "./chrome.mjs";

const chrome = await launch();
try {
  const page = await chrome.open("./", { width: 1440, height: 900, scale: 2 });
  let events, finished;
  page.listen(({ method, params }) => {
    if (method === "Tracing.dataCollected") events.push(...params.value);
    if (method === "Tracing.tracingComplete") finished();
  });
  const status = 'document.getElementById("status").textContent';
  async function measure(name, act) {
    events = [];
    const complete = new Promise(resolve => { finished = resolve; });
    await page.tell("Tracing.start", { transferMode: "ReportEvents", categories: "devtools.timeline,disabled-by-default-devtools.timeline,toplevel,gpu,blink.user_timing" });
    const { frames, late } = await page.run(`(async () => {
      const plate = document.getElementById("plate"), names = [...document.querySelectorAll("[name=overlay]")], act = ${act};
      let frames = 0, turn = 0, late = 0;
      performance.mark("begin");
      await new Promise(done => { const begin = performance.now(); requestAnimationFrame(function tick() {
        const t = performance.now() - begin, now = performance.now();
        act(t, half => half > turn && (turn = half, true));
        late = Math.max(late, performance.now() - now); frames++;
        t < 3000 ? requestAnimationFrame(tick) : done(); }); });
      return { frames, late };
    })()`);
    await page.tell("Tracing.end");
    await complete;
    const { pid, tid } = events.find(e => e.name === "begin");
    const sum = (test) => events.filter(e => e.dur && test(e)).reduce((n, e) => n + e.dur / 1000, 0);
    const main = events.filter(e => e.pid === pid && e.tid === tid && /RunTask$/.test(e.name) && e.dur);
    const longest = Math.max(...main.map(e => e.dur / 1000));
    const count = test => events.filter(e => e.pid === pid && test.test(e.name) && e.ph !== "E").length;
    const result = { frames, main: sum(e => main.includes(e)) / frames, longest, gpu: sum(e => e.name === "GPUTask") / frames,
      paints: count(/^Paint$/), rasters: count(/^RasterTask$/) };
    console.log(`${name.padEnd(34)} ${frames} frames, per frame: main thread ${result.main.toFixed(2)} ms, GPU process ${result.gpu.toFixed(2)} ms. ` +
      `Longest task ${longest.toFixed(1)} ms, paints ${result.paints}, raster tasks ${result.rasters}`);
    return result;
  }
  const move = `(t) => plate.dispatchEvent(new PointerEvent("pointermove", { clientX: 450 + 400 * Math.sin(t / 300), clientY: 450 + 400 * Math.cos(t / 370) }))`;
  const swap = `(t, once) => { if (once(Math.floor(t / 500))) names[Math.floor(t / 500) % names.length].click(); }`;
  await page.until(`/dots in/.test(${status})`);
  await page.pause(700);
  await measure("450 × 450, gradients moving", move);
  await page.run('document.querySelector("[name=picture][value=wave]").click(); const d = document.getElementById("dot"); d.value = 1; d.dispatchEvent(new Event("input"))');
  await page.until(`/^1800 × 1800/.test(${status})`);
  await page.pause(700);
  const moving = await measure("1800 × 1800, gradients moving", move);
  const changing = await measure("1800 × 1800, overlay every 0.5 s", swap);
  await page.run('for (const e of document.querySelectorAll("[data-overlay]")) e.dataset.overlay = "none"; document.body.append(Object.assign(document.createElement("i"), { id: "speck", style: "position:fixed;top:0;right:0;width:2px;height:2px;will-change:transform;background:red" }))');
  await measure("1800 × 1800, no overlay, control", '(t) => { document.getElementById("speck").style.transform = `translateY(${t % 9}px)`; }');
  assert.equal(moving.rasters, 0, "Moving a gradient must not draw anything again");
  assert(moving.main < 8, "Moving a gradient takes over half a frame");
  for (const { longest } of [moving, changing]) assert(longest < 50, "The page stalled");
} finally {
  await chrome.close();
}
