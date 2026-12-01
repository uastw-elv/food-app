/* Service Worker der Rezept-App, erzeugt von pipeline/pwa_build.py. Version: e46bfc7861da
   Alle App-Dateien werden beim Installieren geladen (offline nutzbar). Jede Datei hat einen Inhalts-Hash,
   bei Updates werden nur geänderte Dateien neu geladen. */
const FILES = {
 "apple-touch-icon.png": "54757c14fb64",
 "bilder.json": "7ccf40346529",
 "bilder_0.json": "be2f1f0188ca",
 "fonts/BricolageGrotesque-latin-ext.woff2": "1d04719f1325",
 "fonts/BricolageGrotesque-latin.woff2": "85f55a58a31e",
 "fonts/Inter-latin-ext.woff2": "a28eb6d3ccb5",
 "fonts/Inter-latin.woff2": "c940764593d0",
 "fonts.css": "43c466c59ee0",
 "icon-192.png": "82db16beb002",
 "icon-512.png": "5d58c1be9a93",
 "icon-maskable-512.png": "531d81c336ed",
 "igliste.json": "8c82bcdc3b05",
 "index.html": "ca056fcda779",
 "ki_B00.json": "36aa39f9f842",
 "ki_B01.json": "f586083b95ee",
 "ki_B02.json": "61b04d85b882",
 "ki_B03.json": "e562b5092ff5",
 "ki_B04.json": "2b0ca44fc470",
 "ki_B05.json": "717368674d67",
 "ki_B06.json": "1bfada742c37",
 "ki_B07.json": "6abbb6ac3c40",
 "ki_B08.json": "ce5585b469f6",
 "ki_B09.json": "718e26f2fb90",
 "ki_B10.json": "bc7143bd8b12",
 "ki_F00.json": "81321801f952",
 "ki_F01.json": "31c516d10451",
 "ki_F02.json": "25dd2dff060d",
 "ki_F03.json": "e3a0ffacaf22",
 "kuehlschrank.js": "dc3de5c32a34",
 "manifest.webmanifest": "803ed8643b3c",
 "pwa-sync.js": "9ac5c5854ef9",
 "pwa.css": "6bbefd3e0b2b",
 "pwa.js": "21269b5b7975",
 "rezepte.json": "a25b19e6791d",
 "saison.js": "463bb4d8d782",
 "saison.json": "ae61580f7ac0",
 "wochenplan.js": "29172e52cff8"
};
const APP = "rk-app", FONTS = "rk-fonts";
const scope = () => self.registration.scope;
const keyOf = (p, h) => new URL(p, scope()).href + "?v=" + h;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    for (const [p, h] of Object.entries(FILES)) {
      const k = keyOf(p, h);
      if (await c.match(k)) continue;
      const r = await fetch(k, { cache: "no-store" });
      if (!r.ok) throw new Error("Laden fehlgeschlagen: " + p);
      await c.put(k, r);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keep = new Set(Object.entries(FILES).map(([p, h]) => keyOf(p, h)));
    const c = await caches.open(APP);
    for (const req of await c.keys()) if (!keep.has(req.url)) await c.delete(req);
    for (const n of await caches.keys()) if (n !== APP && n !== FONTS) await caches.delete(n);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    let p = url.href.startsWith(scope()) ? url.pathname.slice(new URL(scope()).pathname.length) : null;
    if (p === null) return;
    if (p === "" || req.mode === "navigate") p = "index.html";
    const h = FILES[p];
    if (!h) return;
    e.respondWith((async () => (await caches.match(keyOf(p, h))) || fetch(req))());
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith((async () => {
      const c = await caches.open(FONTS), hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }
      catch (err) { return new Response("", { status: 504 }); }
    })());
  }
});
