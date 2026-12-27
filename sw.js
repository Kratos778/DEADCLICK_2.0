"use strict";
const SHELL_CACHE = "deadclick-shell-v1";
const ASSET_CACHE = "deadclick-assets-v1";
const THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
const SHELL = ["./", "./deadclick_fps.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL).catch(() => Promise.all(SHELL.map(url => cache.add(url).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => ![SHELL_CACHE, ASSET_CACHE].includes(key)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/three.min.js")) {
    event.respondWith((async () => {
      const cache = await caches.open(ASSET_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(THREE_CDN, { mode: "cors" });
        if (!response.ok) throw new Error("Three.js download failed");
        await cache.put(request, response.clone());
        return response;
      } catch {
        return new Response("Three.js ainda não foi guardado neste dispositivo. Liga-te à Internet uma vez para o descarregar.", {
          status: 503,
          headers: { "content-type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then(cache => cache.put("./", copy));
        }
        return response;
      }).catch(async () => {
        const cache = await caches.open(SHELL_CACHE);
        return await cache.match(request) || await cache.match("./deadclick_fps.html") || new Response("Abre o DEADCLICK uma vez com Internet para guardar o jogo offline.", { status: 503 });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response && response.ok && url.origin === self.location.origin) {
        const copy = response.clone();
        caches.open(SHELL_CACHE).then(cache => cache.put(request, copy));
      }
      return response;
    }))
  );
});
