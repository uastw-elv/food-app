/* Service Worker der Rezept-App, erzeugt von pipeline/pwa_build.py. Version: 3cf7a37d4bf6
   Alle App-Dateien werden beim Installieren geladen (offline nutzbar). Jede Datei hat einen Inhalts-Hash,
   bei Updates werden nur geänderte Dateien neu geladen. */
const FILES = {
 "anpassen.js": "6965b2cea65c",
 "apple-touch-icon.png": "54757c14fb64",
 "bilder.json": "69a26eca8250",
 "entdecken.js": "20408b66c059",
 "favoriten.js": "7b09938795bd",
 "filterplus.js": "9d6f3cc9bd96",
 "fonts/BricolageGrotesque-latin-ext.woff2": "1d04719f1325",
 "fonts/BricolageGrotesque-latin.woff2": "85f55a58a31e",
 "fonts/Inter-latin-ext.woff2": "a28eb6d3ccb5",
 "fonts/Inter-latin.woff2": "c940764593d0",
 "fonts.css": "43c466c59ee0",
 "icon-192.png": "82db16beb002",
 "icon-512.png": "5d58c1be9a93",
 "icon-maskable-512.png": "531d81c336ed",
 "igliste.json": "8c82bcdc3b05",
 "index.html": "6aeb60bbffc3",
 "kalender.js": "c94a75b76b0f",
 "kalorien.js": "bef8e606d18c",
 "ki_B00.json": "4ce25751ac71",
 "ki_B01.json": "f586083b95ee",
 "ki_B02.json": "56d0f253a7e5",
 "ki_B03.json": "4239971270cf",
 "ki_B04.json": "2d5aa85c0bcb",
 "ki_B05.json": "0a9ac2eee20f",
 "ki_B06.json": "e87b9bbea115",
 "ki_B07.json": "ceeed79706db",
 "ki_B08.json": "5100d22fe428",
 "ki_B09.json": "bb93729b660a",
 "ki_B10.json": "710c4f4bf495",
 "ki_B11.json": "a4500916e807",
 "ki_B12.json": "3656ebcb28a5",
 "ki_B13.json": "42cc44a3f709",
 "ki_F00.json": "3d4d02f55eb7",
 "ki_F01.json": "8706b627c0a2",
 "ki_F02.json": "ea63748f7e98",
 "ki_F03.json": "01ccc350643b",
 "kochen.js": "a98282030f31",
 "kuehlschrank.js": "2f00aa8c7fc6",
 "layout.js": "a2084216e091",
 "manifest.webmanifest": "803ed8643b3c",
 "pwa-sync.js": "b253ac591aea",
 "pwa.css": "2a5f270986d6",
 "pwa.js": "21269b5b7975",
 "rezepte.json": "3733f1f378e0",
 "rezeptimport.js": "06c621234ee7",
 "saison.js": "bfac08228de5",
 "saison.json": "46de016868df",
 "wochenplan.js": "6c5b469cc57c",
 "zutaten.json": "9b944b75a6c2",
 "zutatenwerte.js": "68d5351a8541"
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
