// Stage all media separately. A single manifest write switches the active loop.
const prefix = 'studio-loop-';
const manifestKey = 'studioOfflineLoop';
let generation = 0;
let transfer;
export function cancelSave() {
  generation++;
  transfer?.abort();
  transfer = null;
}
export async function clearOffline() {
  cancelSave();
  try {
    localStorage.removeItem(manifestKey);
  } catch {}
  if ('caches' in window)
    await Promise.all(
      (await caches.keys()).filter((k) => k.startsWith(prefix)).map((k) => caches.delete(k))
    );
}
export function loadOffline(screen) {
  try {
    const value = JSON.parse(localStorage.getItem(manifestKey));
    return screen &&
      value?.screen === screen &&
      value.cacheName?.startsWith(prefix) &&
      Array.isArray(value.feed?.items) &&
      value.feed.items.length &&
      value.feed.revision
      ? value
      : null;
  } catch {
    return null;
  }
}

export const mediaList = (feed) => [
  ...feed.items,
  ...(feed.adverts || []),
  ...Object.values(feed.regions || {}),
];
export function playableFeed(feed) {
  if (!feed?.items?.length) return null;
  const available = (item) => item.mime !== 'text/html';
  const items = feed.items.filter(available);
  if (!items.length) return null;
  return {
    ...feed,
    items,
    adverts: (feed.adverts || []).filter(available),
    regions: Object.fromEntries(Object.entries(feed.regions || {}).filter(([, v]) => available(v))),
  };
}

export async function stageLoop(screen) {
  if (!storageReady()) throw Error('Reload this player once to enable offline storage.');
  if (!screen) throw Error('Pair this screen first.');
  cancelSave();
  const started = generation;
  transfer = new AbortController();
  const signal = transfer.signal;
  const cacheName = prefix + crypto.randomUUID();
  const cache = await caches.open(cacheName);
  let finished = false;
  function check() {
    if (finished || started !== generation) throw Error('The display pairing changed.');
  }
  return {
    signal,
    async put(index, response) {
      check();
      const local = '/offline-media/' + cacheName + '/' + index;
      await cache.put(local, response);
      return local;
    },
    async abort() {
      if (finished) return;
      finished = true;
      if (started === generation) cancelSave();
      await caches.delete(cacheName).catch(() => {});
    },
    async commit(feed, source = 'cloud') {
      check();
      const previous = loadOffline(screen);
      const record = { cacheName, screen, feed, savedAt: Date.now(), source };
      localStorage.setItem(manifestKey, JSON.stringify(record));
      finished = true;
      transfer = null;
      if (previous && previous.cacheName !== cacheName)
        await caches.delete(previous.cacheName).catch(() => {});
      return record;
    },
  };
}

export async function saveOffline(feed, screen) {
  const ready = playableFeed(feed);
  if (!ready) throw Error('Choose images, videos or notices for offline playback.');
  const snapshot = structuredClone(ready),
    saved = new Map();
  const stage = await stageLoop(screen);
  const deadline = setTimeout(
    () => {
      void stage.abort();
    },
    30 * 60 * 1000
  );
  try {
    for (const a of mediaList(snapshot)) {
      if (!a.url) continue;
      if (!saved.has(a.url)) {
        const response = await fetch(a.url, { credentials: 'omit', signal: stage.signal });
        if (response.status !== 200)
          throw Error('A media download failed. Try again while online.');
        saved.set(a.url, await stage.put(saved.size, response));
      }
      a.url = saved.get(a.url);
    }
    return await stage.commit(snapshot);
  } catch (error) {
    await stage.abort();
    throw error;
  } finally {
    clearTimeout(deadline);
  }
}

export async function canPlay(record) {
  if (!record || !storageReady()) return false;
  try {
    const cache = await caches.open(record.cacheName);
    const urls = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    return mediaList(record.feed).every((a) => a.mime === 'text/plain' || urls.has(a.url));
  } catch {
    return false;
  }
}

// The APK serves its own shell. A WebView can use Cache Storage even without
// a controlling service worker. Blob URLs keep seeking local to the device.
export function bundledPlayer() {
  return globalThis.location?.pathname === '/android-player.html';
}
export function storageReady() {
  return bundledPlayer()
    ? Boolean(globalThis.caches)
    : Boolean(navigator.serviceWorker?.controller);
}
export async function materialize(record) {
  const urls = new Map();
  const release = () => urls.forEach((url) => URL.revokeObjectURL(url));
  if (!bundledPlayer()) return { feed: record.feed, release };
  const feed = structuredClone(record.feed);
  try {
    const cache = await caches.open(record.cacheName);
    for (const item of mediaList(feed)) {
      if (!item.url) continue;
      if (!item.url.startsWith('/offline-media/' + record.cacheName + '/'))
        throw Error('Unexpected local media path.');
      if (!urls.has(item.url)) {
        const response = await cache.match(item.url);
        if (!response) throw Error('Missing saved media.');
        urls.set(item.url, URL.createObjectURL(await response.blob()));
      }
      item.url = urls.get(item.url);
    }
    return { feed, release };
  } catch (error) {
    release();
    throw error;
  }
}
