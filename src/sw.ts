// Keeps a copy of the site, so it also opens and signs without a connection.
export {}; // makes this a module for TypeScript, the built file has no exports
declare const self: ServiceWorkerGlobalScope;
/** Filled in by the build, see vite.config.ts. Paths are relative to the site, "./" is the page itself. */
declare const PRECACHE: { version: string; files: string[] };

const CACHE = `zsign-web-${PRECACHE.version}`;
const PAGE = self.registration.scope;
const files = new Set(PRECACHE.files.map((file) => new URL(file, PAGE).href));
// A slow connection should not be worse than none.
const PAGE_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        [...files].map(async (url) => {
          // The query gets past caches that may still hold the previous version of the site.
          const response = await fetch(`${url}?v=${PRECACHE.version}`);
          if (!response.ok) throw new Error(`${url}: ${response.status}`);
          await cache.put(url, response);
        }),
      ),
    ),
  );
});

// Runs once no tab uses the previous version, so an open page never loses the files it still needs.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const outdated = (await caches.keys()).filter((name) => name.startsWith('zsign-web-') && name !== CACHE);
      await Promise.all(outdated.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request;
  const address = new URL(url);
  address.search = '';
  if (method !== 'GET' || !files.has(address.href)) return;
  event.respondWith(address.href === PAGE ? newestPage(event.request) : saved(address.href, event.request));
});

/** The page comes from the network when possible, so updates show up at once. */
async function newestPage(request: Request): Promise<Response> {
  const response = await Promise.race([
    // GitHub Pages lets browsers reuse the page for 10 minutes, "no-cache" asks whether it has changed.
    fetch(request, { cache: 'no-cache' }).catch(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS)),
  ]);
  return response?.ok ? response : saved(PAGE, request);
}

async function saved(url: string, request: Request): Promise<Response> {
  const cache = await caches.open(CACHE);
  return (await cache.match(url, { ignoreVary: true })) ?? fetch(request);
}
