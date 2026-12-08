self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Aviso", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Aviso";
  const body = data.body && data.body !== title ? data.body : "";
  const aviso = {
    icon: "/logo192.png",
    badge: "/logo192.png",
    tag: data.tag || "aviso-cliente",
    renotify: true,
    data: { url: (data.data && data.data.url) || "/client/dashboard" },
  };
  if (body) aviso.body = body;
  event.waitUntil(self.registration.showNotification(title, aviso));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/client/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abas) => {
      for (const aba of abas) {
        if (aba.url.indexOf(self.location.origin) === 0 && "focus" in aba) return aba.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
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
    })(),
  );
});
