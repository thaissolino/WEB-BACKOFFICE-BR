// Service worker mínimo, só para avisos (push).
// Sem cache/offline e sem recarregar abas: atualizar o SW nunca interrompe
// uma venda em andamento. A página avisa quando há versão nova e quem
// decide recarregar é a pessoa (ver src/main.jsx).

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Não apaga caches: este SW não guarda nada e apagar cache alheio no
  // meio do uso só causava recarregamento e perda de estado.
  event.waitUntil(self.clients.claim());
});

function urlDoAviso(data) {
  const bruta = (data && (data.url || (data.data && data.data.url))) || "/client/dashboard";
  try {
    const url = new URL(bruta, self.location.origin);
    // Só navega dentro do próprio GestorVix.
    if (url.origin !== self.location.origin) return "/client/dashboard";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/client/dashboard";
  }
}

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
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || "aviso-cliente",
    renotify: true,
    data: { url: urlDoAviso(data) },
  };
  if (body) aviso.body = body;
  event.waitUntil(self.registration.showNotification(title, aviso));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = urlDoAviso(event.notification.data || {});
  event.waitUntil(
    (async () => {
      const abas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const aba of abas) {
        if (aba.url.indexOf(self.location.origin) !== 0) continue;
        try {
          const atual = new URL(aba.url);
          const alvo = new URL(destino, self.location.origin);
          if (atual.pathname + atual.search + atual.hash !== alvo.pathname + alvo.search + alvo.hash) {
            await aba.navigate(alvo.href);
          }
        } catch {
          // Aba não navegável (ex.: ainda não controlada): só foca.
        }
        if ("focus" in aba) return aba.focus();
        return undefined;
      }
      return self.clients.openWindow(destino);
    })(),
  );
});
