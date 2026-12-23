// B1Admin service worker: push notifications and an offline screen. It never caches church data or app code,
// so a stale giving or people record can't be shown and deploys don't need a cache flush.
const CACHE = "b1admin-offline-v1";
const scopeUrl = (path) => new URL(path, self.registration.scope).href;
const OFFLINE_URL = scopeUrl("offline.html");

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Also drops what the old Workbox worker left. Self-hosted B1App shares this origin, so leave its caches alone.
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE && /^(b1admin-|workbox-)/.test(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()));
});

// The screen inside B1Admin a notification opens, relative to the app's root.
function targetPath(payload) {
  const id = encodeURIComponent(payload.innerId || "");
  if (payload.link) {
    try {
      const link = new URL(payload.link, self.registration.scope);
      const root = new URL(self.registration.scope);
      if (link.origin === root.origin && link.pathname.startsWith(root.pathname)) return "/" + link.pathname.slice(root.pathname.length) + link.search + link.hash;
    } catch { /* fall through to the type */ }
  }
  if (payload.innerType === "task" && id) return "/serving/tasks/" + id;
  if (payload.innerType === "form" && id) return "/forms/" + id + "?tab=submissions";
  return "/";
}

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { /* show the generic notification */ }
  event.waitUntil(self.registration.showNotification(payload.title || "B1Admin", {
    body: payload.body && payload.body !== payload.title ? payload.body : "",
    icon: scopeUrl("pwa-192.png"),
    tag: payload.contentId ? `${payload.type}:${payload.contentId}` : undefined,
    data: { path: targetPath(payload), churchId: payload.churchId || "" }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { path = "/", churchId = "" } = event.notification.data || {};
  event.waitUntil((async () => {
    const target = new URL(scopeUrl(path.slice(1)));
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => {
      const url = new URL(client.url);
      return url.origin === target.origin && url.pathname === target.pathname && url.search === target.search;
    });
    if (open) return open.focus();
    // Always a new window: navigating an open one could throw away unsaved edits. Login passes a signed-in
    // person straight through and selects the church the notification came from.
    const login = new URL(scopeUrl("login"));
    if (churchId) login.searchParams.set("churchId", churchId);
    login.searchParams.set("returnUrl", path);
    return self.clients.openWindow(login.href);
  })());
});
