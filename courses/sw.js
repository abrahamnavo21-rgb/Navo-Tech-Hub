// Lets the app open without internet. Course files are not kept here:
// the app saves them on the device itself (see js/store.js).
const PREFIX = "navo-courses-";
const CACHE = PREFIX + "v1"; // change the number if files are added to or removed from FILES
const FILES = ["./", "index.html", "css/courses.css", "js/pack.js", "js/store.js", "js/app.js", "catalogue.json",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "../assets/favicon.svg"];
const URLS = new Set(FILES.map((f) => new URL(f, self.location).href));

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function refresh(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (res.ok) await (await caches.open(CACHE)).put(url, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const url = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== "GET" || !URLS.has(url)) return;
  const fresh = refresh(url);
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(url);
    if (!saved) return fresh;
    if (!url.endsWith("/catalogue.json")) return saved; // open at once; a newer copy is ready next time
    // The list of courses should be current, but must not keep a slow connection waiting.
    const wait = new Promise((r) => setTimeout(r, 4000));
    const res = await Promise.race([fresh.catch(() => null), wait]);
    return res && res.ok ? res : saved;
  })());
});
