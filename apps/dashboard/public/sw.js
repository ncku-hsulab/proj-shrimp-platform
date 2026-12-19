// A single public, self-contained offline page. Bump the version whenever it changes.
const prefix = "shrimp-field-offline-";
const current = prefix + "2";
const fallback = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(installFallback());
});

async function installFallback() {
  const response = await fetch(fallback, {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  // An upstream login or a misconfigured SPA rewrite can return 200 HTML too.
  if (
    response.status !== 200 ||
    !response.headers.get("Content-Type")?.startsWith("text/html") ||
    /private|no-store/i.test(response.headers.get("Cache-Control") || "") ||
    !(await response.clone().text()).includes('name="shrimp-offline"')
  ) {
    throw new Error("Offline page unavailable");
  }
  const cache = await caches.open(current);
  await cache.put(fallback, response);
}

self.addEventListener("activate", (event) => {
  event.waitUntil(activate());
});

async function activate() {
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && name !== current) await caches.delete(name);
  }
  await self.clients.claim();
}

const page =
  /^\/(?:records|logbook|batches|transfers|breeding|history|reports|month|paper|p\/(?:annan|hualien)\/[a-z0-9_-]+)?\/?$/i;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    request.headers.has("Authorization")
  )
    return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !page.test(url.pathname)) return;
  // Forward the original request. Keep HTTP errors (including 401 and 403)
  // intact. Only a transport failure shows the public retry page.
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(fallback, { cacheName: current });
      return (
        cached ??
        new Response("暫時無法連線，請在網路恢復後重新載入。", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      );
    }),
  );
});
