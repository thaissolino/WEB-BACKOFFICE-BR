self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch {
        /* segue */
      }
      await self.clients.claim();
      const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      await Promise.all(
        abas.map((aba) => (aba.url && !aba.url.startsWith("about:") ? aba.navigate(aba.url) : Promise.resolve())),
      );
    })(),
  );
});
