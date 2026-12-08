const CACHE = "rugby-terrain-v1";

async function activeWorker(registration: ServiceWorkerRegistration): Promise<void> {
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  if (!worker) throw new Error("Lecteur hors ligne indisponible.");
  if (worker.state === "activated") return;
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (worker.state !== "activated" && worker.state !== "redundant") return;
      worker.removeEventListener("statechange", check);
      if (worker.state === "activated") resolve();
      else reject(new Error("Le lecteur hors ligne n’a pas pu être activé."));
    };
    worker.addEventListener("statechange", check);
    check();
  });
}

export async function conserverTerrain(html: string): Promise<string> {
  const registration = await navigator.serviceWorker.register("/terrain/sw.js");
  await activeWorker(registration);
  const cache = await caches.open(CACHE);
  const url = new URL("/terrain/lecture.html", window.location.origin);
  url.searchParams.set("fiche", crypto.randomUUID());
  await cache.put(url.href, new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  }));
  return url.href;
}
