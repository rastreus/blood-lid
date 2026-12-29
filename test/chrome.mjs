// Headless Chrome over its DevTools protocol, for the site checks. Node only, after
// Strata's tests/chrome.js. Set CHROME if it is not in the usual macOS place.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, sep } from "node:path";

const ROOT = join(import.meta.dirname, "../docs");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".wasm": "application/wasm",
};
const PREFIX = "/blood-lid/"; // As on GitHub Pages
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function launch({ flags = [], files = {} } = {}) {
  const server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
    const path = name.slice(PREFIX.length);
    const file = files[path] ?? join(ROOT, path);
    if (!name.startsWith(PREFIX) || (!files[path] && !file.startsWith(ROOT + sep)) || !existsSync(file) || !statSync(file).isFile()) {
      return res.writeHead(404).end();
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "text/plain" }).end(readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const site = `http://127.0.0.1:${server.address().port}${PREFIX}`;
  const profile = mkdtempSync(join(tmpdir(), "lid-chrome-"));
  const chrome = spawn(CHROME, [
    "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile, "--no-first-run",
    "--no-default-browser-check", "--disable-extensions", "--force-color-profile=srgb", "--hide-scrollbars",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", ...flags, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((resolve, reject) => {
    let said = "";
    chrome.stderr.on("data", chunk => {
      said += chunk;
      const found = said.match(/DevTools listening on (ws:\S+)/);
      if (found) resolve(found[1]);
    });
    chrome.on("error", reject);
    chrome.on("exit", () => reject(new Error("Chrome stopped: " + said)));
  });
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });

  let last = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach(hear => hear(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++last, { resolve, reject });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });

  // Each page is a visitor of its own. `errors` is what its console would show in red.
  async function open(url, { width = 1440, height = 900, scale = 1, touch = false, dark = false, still = false } = {}) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const tell = (method, params) => send(method, params, sessionId);
    const errors = [];
    const requests = [];
    listeners.add(({ sessionId: from, method, params }) => {
      if (from !== sessionId) return;
      if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
      if (method === "Runtime.consoleAPICalled" && params.type === "error") errors.push(params.args.map(a => a.value || a.description).join(" "));
      if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(`${params.entry.text} ${params.entry.url ?? ""}`);
      if (method === "Network.requestWillBeSent") requests.push(params.request.url);
    });
    await Promise.all(["Page", "Runtime", "Log", "Network", "DOM"].map(domain => tell(domain + ".enable")));
    await tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: touch });
    await tell("Emulation.setFocusEmulationEnabled", { enabled: true });
    if (touch) await tell("Emulation.setTouchEmulationEnabled", { enabled: true });
    await tell("Emulation.setEmulatedMedia", { features: [
      { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: still ? "reduce" : "no-preference" },
    ] });
    // Runs in the page. Give it source, or a function and its arguments.
    async function run(code, ...args) {
      const expression = typeof code === "function" ? `(${code})(...${JSON.stringify(args)})` : code;
      const { result, exceptionDetails } = await tell("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    }
    async function until(code, ...args) {
      for (let tries = 0; tries < 400; tries++) {
        if (await run(code, ...args).catch(() => false)) return;
        await pause(25);
      }
      throw new Error("Never came true: " + code);
    }
    async function shot(file, whole = false) {
      const { data } = await tell("Page.captureScreenshot", { format: "png", captureBeyondViewport: whole });
      const png = Buffer.from(data, "base64");
      if (file) writeFileSync(file, png);
      return png;
    }
    await tell("Page.navigate", { url: new URL(url, site).href });
    await until('document.readyState === "complete" && location.href !== "about:blank"');
    return { site, errors, requests, run, until, shot, pause, tell, listen: hear => listeners.add(m => m.sessionId === sessionId && hear(m)) };
  }

  async function close() {
    socket.close();
    server.close();
    chrome.removeAllListeners("exit");
    const gone = new Promise(resolve => chrome.once("exit", resolve));
    chrome.kill();
    await gone;
    chrome.stderr.destroy();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { open, close, site };
}
