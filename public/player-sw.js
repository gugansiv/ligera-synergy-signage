const shell = 'STUDIO_SHELL_VERSION';
const files = STUDIO_PLAYER_FILES;
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(shell)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting())
  )
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('studio-shell-') && name !== shell) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/offline-media/')) {
    event.respondWith(
      (async () => {
        const file = await caches.match(url.pathname);
        if (!file) return new Response(null, { status: 404 });
        const range = req.headers.get('Range');
        if (!range) return file;
        const blob = await file.blob(),
          size = blob.size;
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2])) return file;
        const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
        const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
        if (start > end || start >= size)
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': 'bytes */' + size },
          });
        const type = blob.type || 'application/octet-stream';
        return new Response(blob.slice(start, end + 1, type), {
          status: 206,
          headers: {
            'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
            'Content-Length': String(end - start + 1),
            'Content-Type': type,
            'Accept-Ranges': 'bytes',
          },
        });
      })()
    );
    return;
  }
  // Navigation shortcuts redirect online, but must also work on an offline restart.
  const path = req.mode === 'navigate' && url.pathname === '/tv' ? '/player.html' : url.pathname;
  if (!files.includes(path)) return;
  event.respondWith(
    (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      let response;
      try {
        response = await fetch(req, { signal: controller.signal });
        if (response.status < 500) return response;
      } catch {
        // The cached shell remains usable on a network failure.
      } finally {
        clearTimeout(timer);
      }
      const cached = await (await caches.open(shell)).match(path);
      return cached || response || new Response('Player unavailable offline.', { status: 503 });
    })()
  );
});
