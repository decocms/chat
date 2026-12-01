/// <reference lib="webworker" />
import { PushPayload, notificationTarget, pushSilent } from "./payload";
declare const self: ServiceWorkerGlobalScope;
self.addEventListener("install", () => {
  void self.skipWaiting();
});
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("push", (event) => {
  let input: unknown;
  try {
    input = event.data?.json() ?? {};
  } catch {
    input = { body: event.data?.text() ?? "" };
  }
  const parsed = PushPayload.safeParse(input),
    data = parsed.success ? parsed.data : {};
  event.waitUntil(
    (async () => {
      const windows = await self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .catch(() => []);
      const options = {
        body: data.body || "",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: data.tag || "deco-chat",
        renotify: true,
        silent: pushSilent(data.silent, windows),
        data: { url: notificationTarget(data.url, self.location.origin) },
      } satisfies NotificationOptions & { renotify: boolean };
      await self.registration.showNotification(
        data.title || "deco.chat",
        options,
      );
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data: unknown = event.notification.data;
  const target =
    typeof data === "object" && data !== null && "url" in data
      ? data.url
      : undefined;
  event.waitUntil(
    (async () => {
      for (const client of await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      })) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        const url = notificationTarget(target, self.location.origin);
        try {
          await client.focus();
          await client.navigate(url);
          return;
        } catch {
          /* A tab may close during a click. */
        }
      }
      await self.clients.openWindow(
        notificationTarget(target, self.location.origin),
      );
    })(),
  );
});
// Deliberately no fetch handler and no Cache API: every app remains network-first.
