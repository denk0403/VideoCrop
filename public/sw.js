importScripts("/sw-manifest.js");

const { version, urls, coreVersion, coreUrls } = self.manifest;
const shell = "videocrop-v" + version;
const core = "videocrop-core-" + coreVersion;

async function complete(name, paths) {
    const cache = await caches.open(name);
    const keys = new Set((await cache.keys()).map((req) => new URL(req.url).pathname));
    return paths.every((path) => keys.has(path));
}

async function install(name, paths) {
    if (await complete(name, paths)) return;
    const cache = await caches.open(name);
    await cache.addAll(paths.map((path) => new Request(path, { cache: "no-cache" })));
}

// Reuse the engine across UI releases. Leave the active installation intact
// until both caches are complete and open tabs finish using the old version.
self.addEventListener("install", (event) => {
    event.waitUntil(Promise.all([install(shell, urls), install(core, coreUrls)]));
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            const old = (await caches.keys()).filter(
                (key) =>
                    (key.startsWith("videocrop-v") || key.startsWith("videocrop-core-")) &&
                    key !== shell &&
                    key !== core,
            );
            await Promise.all(old.map((key) => caches.delete(key)));
            await self.clients.claim();
        })(),
    );
});

self.addEventListener("message", (event) => {
    if (event.data !== "check-offline") return;
    event.waitUntil(
        (async () => {
            const ready = (await complete(shell, urls)) && (await complete(core, coreUrls));
            event.ports[0].postMessage(ready);
        })(),
    );
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== location.origin) return;
    const name = urls.includes(url.pathname)
        ? shell
        : coreUrls.includes(url.pathname)
          ? core
          : null;
    if (!name) return;

    // Only repair missing manifest entries. Never cache arbitrary URLs or media.
    const task = (async () => {
        const cache = await caches.open(name);
        const cached = await cache.match(url.pathname);
        if (cached) return { response: cached };
        const fresh = await fetch(request);
        if (fresh.status !== 200 || fresh.redirected || url.search) return { response: fresh };
        return { response: fresh, saved: cache.put(url.pathname, fresh.clone()) };
    })();
    event.respondWith(task.then((result) => result.response).catch(() => fetch(request)));
    event.waitUntil(task.then((result) => result.saved).catch(console.warn));
});
