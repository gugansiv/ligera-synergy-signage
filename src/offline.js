// Save a complete loop before replacing the device's previous offline copy.
const prefix = 'studio-loop-';
let generation = 0;
const manifestKey = 'studioOfflineLoop';
export async function clearOffline() {
  generation++;
  try {
    localStorage.removeItem(manifestKey);
  } catch {}
  if ('caches' in window)
    await Promise.all(
      (await caches.keys()).filter((k) => k.startsWith(prefix)).map((k) => caches.delete(k))
    );
}
export async function saveOffline(feed, screen) {
  const started = ++generation;
  if (!screen || !feed?.items?.length) throw Error('Publish a playlist first.');
  const media = [...feed.items, ...(feed.adverts || []), ...Object.values(feed.regions || {})];
  if (media.some((x) => x.mime === 'text/html'))
    throw Error('Web pages need internet. Choose an image, video or notice loop for offline use.');
  if (!navigator.serviceWorker?.controller)
    throw Error('Reload this player once to enable offline storage.');
  const cacheName = prefix + crypto.randomUUID(),
    cache = await caches.open(cacheName);
  const snapshot = structuredClone(feed),
    saved = new Map();
  try {
    for (const a of [
      ...snapshot.items,
      ...(snapshot.adverts || []),
      ...Object.values(snapshot.regions || {}),
    ]) {
      if (!a.url) continue;
      if (!saved.has(a.url)) {
        const response = await fetch(a.url, { credentials: 'omit' });
        if (!response.ok || response.status !== 200)
          throw Error('A media download failed. Try again while online.');
        const local = '/offline-media/' + cacheName + '/' + saved.size;
        await cache.put(local, response);
        saved.set(a.url, local);
      }
      a.url = saved.get(a.url);
    }
    if (started !== generation) throw Error('The display pairing changed.');
    const previous = loadOffline(screen);
    localStorage.setItem(
      manifestKey,
      JSON.stringify({ cacheName, screen, feed: snapshot, savedAt: Date.now() })
    );
    if (previous && previous.cacheName !== cacheName)
      await caches.delete(previous.cacheName).catch(() => {});
  } catch (error) {
    await caches.delete(cacheName).catch(() => {});
    throw error;
  }
}
export function loadOffline(screen) {
  try {
    const value = JSON.parse(localStorage.getItem(manifestKey));
    return value?.screen === screen &&
      value.cacheName?.startsWith(prefix) &&
      Array.isArray(value.feed?.items) &&
      value.feed.revision
      ? value
      : null;
  } catch {
    return null;
  }
}
