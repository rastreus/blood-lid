// Dither off the main thread, so the page never waits for a picture.
import { load } from "./lid.js";

let lid = load();
lid.then(({ algorithms }) => postMessage({ algorithms }), error => postMessage({ error: error.message }));

onmessage = async ({ data: { id, pixels, width, height, options } }) => {
  try {
    const { dither } = await lid;
    const start = performance.now();
    const data = new Uint8ClampedArray(pixels);
    dither({ data, width, height }, options);
    postMessage({ id, pixels, width, height, ms: performance.now() - start }, [pixels]);
  } catch (error) {
    // A trap leaves the instance in an unknown state. Start again with a new one.
    if (error instanceof WebAssembly.RuntimeError) lid = load();
    postMessage({ id, error: error.message });
  }
};
