// blood-lid in the browser. The dithering is Blood, compiled to lid.wasm.
//
//   import { load } from "./lid.js";
//   const lid = await load();
//   lid.dither(imageData, { algorithm: "atkinson" });
//   context.putImageData(imageData, 0, 0);

const whole = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

/** Load the library from a URL, or from the bytes of lid.wasm. */
export async function load(source = new URL("lid.wasm", import.meta.url)) {
  let bytes = source;
  if (source instanceof URL || typeof source === "string") {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`lid.wasm: HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  }
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const wasm = instance.exports;
  wasm.__wasm_call_ctors();

  // Lend the library a buffer. Memory can grow during a call, so look again after it.
  function lend(size, use) {
    const at = wasm.blood_alloc(size, 16) >>> 0;
    if (!at) throw new RangeError("Not enough memory for this image");
    const result = use(at, () => new Uint8Array(wasm.memory.buffer, at, size));
    wasm.blood_free(at, size);
    return result;
  }

  const algorithms = lend(64, (at, view) => {
    const names = [];
    for (let length; (length = wasm.lid_algorithm(names.length, at, 64)); ) {
      names.push(new TextDecoder().decode(view().slice(0, length)));
    }
    return names;
  });

  /**
   * Replace an ImageData's pixels with opaque black and white, and return it.
   * Only shuffled Bayer reads paletteSize. Only shuffled Bayer and random read seed.
   */
  function dither(image, { algorithm = "floyd-steinberg", paletteSize = 16, seed = 42 } = {}) {
    const { data, width, height } = image;
    const index = algorithms.indexOf(algorithm);
    if (index < 0) throw new RangeError(`Unknown algorithm ${algorithm}`);
    if (!whole(paletteSize) || paletteSize === 0) throw new RangeError("paletteSize must be a positive integer");
    if (!whole(seed)) throw new RangeError("seed must be an unsigned 32-bit integer");
    if (!whole(width) || !whole(height) || !data.length || data.length !== width * height * 4) {
      throw new RangeError("Expected RGBA pixels");
    }
    return lend(data.length, (at, view) => {
      view().set(data);
      if (wasm.lid_dither(at, data.length, width, height, index, paletteSize, seed)) {
        throw new Error("The library refused this image");
      }
      data.set(view());
      return image;
    });
  }

  return { algorithms, dither };
}
