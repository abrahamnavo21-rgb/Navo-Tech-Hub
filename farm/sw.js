/* Keeps the whole app on the phone so it opens without internet.
   Small files are refreshed when VERSION changes. The two big files are only
   downloaded again when they really change, to save the farmer's data.
   After changing anything in farm/, run:  npm run stamp-farm */
const VERSION = "5a0fe34c16";
const SMALL = ["./", "css/farm.css", "js/guide.js", "js/triage.js", "js/store.js", "js/vision.js", "js/app.js", "vendor/ort.wasm.min.js", "vendor/ort-wasm.mjs",
  "model/model.json", "model/validation.json", "manifest.webmanifest", "icon.svg", "icon-192.png"];
const APP = "navo-farm-" + VERSION, BIG = "navo-farm-big";
const bigFiles = async (cache) => ["vendor/ort-wasm.gz.bin?v=1.20.1", "model/leaf.onnx?v=" + (await (await cache.match("model/model.json")).json()).version];

self.addEventListener("install", (e) => e.waitUntil((async () => {
  const app = await caches.open(APP), big = await caches.open(BIG);
  await app.addAll(SMALL.map((u) => new Request(u, { cache: "reload" })));
  // One at a time, keeping what already arrived, so a weak signal can finish the job later.
  for (const u of await bigFiles(app)) if (!await big.match(u)) await big.add(u);
})()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("navo-farm-") && k !== APP && k !== BIG) await caches.delete(k);
  const big = await caches.open(BIG), keep = (await bigFiles(await caches.open(APP))).map((u) => new URL(u, self.registration.scope).href);
  for (const r of await big.keys()) if (!keep.includes(r.url)) await big.delete(r);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const app = await caches.open(APP);
    if (e.request.mode === "navigate") return await app.match("./") || fetch(e.request);
    return await app.match(e.request) || await (await caches.open(BIG)).match(e.request) || fetch(e.request);
  })());
});
