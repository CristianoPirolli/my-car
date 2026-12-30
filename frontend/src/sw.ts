/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

// Abre sem internet: a casca do app fica no aparelho.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// Uma versão nova espera a pessoa tocar em "Atualizar".
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; carId?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // O iPhone cancela a inscrição se um push não mostrar nada.
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Meu Carro", {
      body: data.body ?? "Veja o que está vencendo.",
      icon: "icon-192.png",
      data: { carId: data.carId },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const carId: string | undefined = event.notification.data?.carId;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) {
      open.postMessage({ type: "open-care", carId });
      await open.focus();
      return;
    }
    const url = new URL(self.registration.scope);
    if (carId) url.searchParams.set("carro", carId);
    await self.clients.openWindow(url.href);
  })());
});
