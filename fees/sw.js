// Keeps a copy of Navo Fees on the phone so it opens without internet.
// Online, the newest version is always tried first (for up to 4 seconds).
// If you add a file to fees/, add it to this list too.
const CACHE = "navo-fees";
const FILES = ["./", "css/fees.css", "js/ledger.js", "js/app.js", "manifest.webmanifest", "../css/styles.css", "../assets/favicon.svg"]
  .map((f) => new URL(f, self.location).href);

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = e.request.url.split(/[?#]/)[0].replace(/index\.html$/, "");
  if (e.request.method !== "GET" || !FILES.includes(url)) return;
  const fresh = fetch(e.request).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(url, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  const saved = () => caches.match(url);
  const slow = new Promise((done) => setTimeout(done, 4000)).then(saved);
  e.respondWith(Promise.race([fresh, slow.then((r) => r || fresh)]).catch(async () => (await saved()) || Response.error()));
});
