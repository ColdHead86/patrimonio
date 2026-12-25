/* Patrimonio: funciona sin señal con la última versión descargada. Cambia VERSION al publicar cambios. */
var VERSION = "patrimonio-5.3.0";
var ARCHIVOS = ["./", "./index.html", "./app.js", "./tema.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./maskable-512.png", "./apple-touch-icon.png", "./icon.svg"];
var FUENTES = ["./fonts/atkinson-hyperlegible-latin-400-normal.woff2", "./fonts/atkinson-hyperlegible-latin-700-normal.woff2", "./fonts/archivo-latin-wdth-normal.woff2", "./fonts/onest-latin-wght-normal.woff2"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ARCHIVOS).then(function () { return Promise.all(FUENTES.map(function (f) { return c.add(f).catch(function () {}); })); }); }));
  self.skipWaiting();
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("patrimonio-") === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copia = r.clone();
    caches.open(VERSION).then(function (c) { c.put(e.request, copia); });
    return r;
  }).catch(function () {
    return caches.match(e.request).then(function (r) { return r || caches.match("./index.html"); });
  }));
});
