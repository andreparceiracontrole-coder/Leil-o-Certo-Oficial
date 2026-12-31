// Service worker do Leilão Certo Oficial.
// Guarda a tela do aplicativo para abrir rápido e funcionar instalado
// (exigência do PWABuilder). As chamadas para /api/ NUNCA vão para o
// cache: preços, lances e cronômetros são sempre em tempo real.

const CACHE = "leilao-certo-oficial-v1";
const APP_SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL.map(async (path) => {
            const response = await fetch(path, { cache: "reload" });
            if (!response.ok) return;
            // Nunca guarde HTML no lugar de um ícone/manifest.
            const type = response.headers.get("content-type") ?? "";
            if (path.endsWith(".png") && !type.startsWith("image/")) return;
            if (path.endsWith(".webmanifest") && type.includes("text/html")) return;
            await cache.put(path, response);
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) {
    return; // rede direta, sem cache — leilão em tempo real
  }
  if (event.request.mode === "navigate") {
    // Página: rede primeiro (versão nova na hora), cache se estiver offline.
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }
  // Arquivos do aplicativo (JS, CSS, ícones): cache primeiro, rede depois.
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ??
        fetch(event.request).then((response) => {
          const type = response.headers.get("content-type") ?? "";
          const isIcon = url.pathname.startsWith("/icons/");
          if (
            response.ok &&
            url.origin === self.location.origin &&
            !(isIcon && !type.startsWith("image/"))
          ) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        }),
    ),
  );
});
