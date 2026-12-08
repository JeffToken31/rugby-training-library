// Ce service worker ne sert que les fiches de terrain enregistrées sur l'appareil.
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin ||
      url.pathname !== "/terrain/lecture.html") return;
  event.respondWith((async () => {
    const cache = await caches.open("rugby-terrain-v1");
    return (await cache.match(event.request.url)) || new Response(
      '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiche indisponible</title><h1>Fiche indisponible sur cet appareil</h1><p>Ouvrez votre séance en ligne et enregistrez à nouveau la fiche pour le terrain.</p><a href="/">Ouvrir l’application</a></html>',
      {status: 404, headers: {"Content-Type": "text/html; charset=utf-8"}}
    );
  })());
});
