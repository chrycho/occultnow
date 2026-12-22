importScripts("./version.js");

// Cada instalação gerencia apenas o cache da sua subpasta.
const prefix = "occultnow:" + self.registration.scope + ":";
const release = "occultnow-release";
const published = /^[a-f0-9]{40}$/.test(release);
const version = prefix + APP_VERSION + (published ? ":" + release : "");
const assets = [
  "index.html", "styles.css", "version.js", "config.js", "api.js", "app.js", "manifest.webmanifest",
  "icons/192.png", "icons/512.png", "vendor/material-icons/MaterialIcons-Regular.ttf",
  "local-circumstances.js",
  ...["angles", "constants", "event", "geodesy", "geometry", "limits", "localCircumstances",
    "map-distance", "statistics", "time"].map(name => "vendor/linea-occultation/" + name + ".js"),
].map(path => new URL(path, self.registration.scope).href);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(assets.map(url => new Request(url, { cache: "reload" })))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Apenas arquivos conhecidos. Consultas, coordenadas e erros da API não entram no cache.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  const key = url.href === self.registration.scope ? assets[0] : url.href;
  if (!assets.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    // O Pages publica um conjunto completo de arquivos por commit.
    if (published) {
      const saved = await cache.match(key);
      if (saved) return saved;
    }
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
