/* Runs the leaf model on the phone. Photos never leave the phone. */
(function () {
  const RUNTIME = "vendor/ort-wasm.gz.bin?v=1.20.1";
  let ready = null;

  const modelUrl = (info) => "model/leaf.onnx?v=" + info.version;

  async function load(info) {
    if (!("DecompressionStream" in window) || !("WebAssembly" in window)) throw new Error("old-browser");
    const [runtime, model] = await Promise.all([RUNTIME, modelUrl(info)].map(async (u) => {
      const r = await fetch(u);
      if (!r.ok) throw new Error("missing " + u);
      return r;
    }));
    const wasm = await new Response(runtime.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmBinary = wasm;
    ort.env.wasm.wasmPaths = { mjs: new URL("vendor/ort-wasm.mjs", document.baseURI).href };
    return ort.InferenceSession.create(new Uint8Array(await model.arrayBuffer()), { executionProviders: ["wasm"] });
  }

  function start(info) {
    ready = ready || load(info).catch((e) => { ready = null; throw e; });
    return ready;
  }

  // Cut the middle square and shrink it in halves, so a big photo does not turn grainy.
  function square(source) {
    const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
    let side = Math.min(w, h), from = source, x = (w - side) / 2, y = (h - side) / 2;
    while (true) {
      const next = Math.max(256, Math.ceil(side / 2)), c = document.createElement("canvas");
      c.width = c.height = next;
      const g = c.getContext("2d", { willReadFrequently: next === 256 });
      g.imageSmoothingQuality = "high";
      g.drawImage(from, x, y, side, side, 0, 0, next, next);
      if (next === 256) return c;
      from = c; side = next; x = y = 0;
    }
  }

  function pixels(c, x, y, side) {
    const o = document.createElement("canvas");
    o.width = o.height = 224;
    const g = o.getContext("2d", { willReadFrequently: true });
    g.drawImage(c, x, y, side, side, 0, 0, 224, 224);
    return g.getImageData(0, 0, 224, 224).data;
  }

  // The same three looks as training/evaluate.py: normal, mirrored, closer.
  async function look(source, info) {
    const c = square(source), normal = pixels(c, 16, 16, 224), near = pixels(c, 40, 40, 176);
    const size = 224 * 224, data = new Uint8Array(3 * size * 3);
    for (let i = 0; i < size; i++) {
      const row = i - (i % 224), m = row + 223 - (i % 224);
      for (let k = 0; k < 3; k++) {
        data[i * 3 + k] = normal[i * 4 + k];
        data[(size + m) * 3 + k] = normal[i * 4 + k];
        data[(2 * size + i) * 3 + k] = near[i * 4 + k];
      }
    }
    const session = await start(info);
    const out = (await session.run({ picture: new ort.Tensor("uint8", data, [3, 224, 224, 3]) })).scores;
    const n = out.dims[1];
    return { looks: [0, 1, 2].map((v) => Array.from(out.data.slice(v * n, v * n + n))), quality: FarmTriage.quality(normal, 224) };
  }

  window.FarmVision = { start, look, modelUrl, RUNTIME };
})();
