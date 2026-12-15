import test from 'node:test';
import assert from 'node:assert/strict';
import { clearOffline, saveOffline, loadOffline } from '../src/offline.js';

function environment(t) {
  const storage = new Map(),
    cache = new Map();
  const globals = {
    window: globalThis,
    localStorage: {
      getItem: (k) => storage.get(k),
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    },
    navigator: { serviceWorker: { controller: {} } },
    caches: {
      open: async (key) => {
        const c = { put: async () => {} };
        cache.set(key, c);
        return c;
      },
      keys: async () => [...cache.keys()],
      delete: async (key) => cache.delete(key),
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() =>
      before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name]
    );
  }
  return { storage, cache };
}
const feed = {
  revision: 'one',
  items: [{ mime: 'image/png', url: 'https://example.org/image.png' }],
};
test('failed refresh preserves a complete offline copy and isolates screens', async (t) => {
  const { cache } = environment(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('media'));
  await saveOffline(feed, 'one');
  const first = loadOffline('one');
  assert.match(first.feed.items[0].url, /^\/offline-media\//);
  assert.equal(loadOffline('two'), null);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(saveOffline(feed, 'one'));
  assert.deepEqual(loadOffline('one'), first);
  assert.equal(cache.size, 1);
});
test('revocation during a download cannot restore the previous playlist', async (t) => {
  const { cache } = environment(t);
  t.mock.method(globalThis, 'fetch', async () => {
    await clearOffline();
    return new Response('late');
  });
  await assert.rejects(saveOffline(feed, 'one'), /pairing changed/);
  assert.equal(loadOffline('one'), null);
  assert.equal(cache.size, 0);
});
test('cleanup failure cannot discard the newly committed cache', async (t) => {
  environment(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('media'));
  await saveOffline(feed, 'one');
  t.mock.method(caches, 'delete', async () => {
    throw Error('denied');
  });
  await saveOffline({ ...feed, revision: 'two' }, 'one');
  assert.equal(loadOffline('one').feed.revision, 'two');
});
test('bundled WebView restores local media without a controlling worker and releases blob URLs', async (t) => {
  environment(t);
  const { materialize, canPlay } = await import('../src/offline.js');
  Object.defineProperty(globalThis, 'location', {
    value: { pathname: '/android-player.html' },
    configurable: true,
  });
  t.after(() => delete globalThis.location);
  navigator.serviceWorker.controller = null;
  const files = new Map();
  caches.open = async () => ({
    put: async (url, r) => files.set(url, r),
    match: async (url) => files.get(url)?.clone(),
    keys: async () => [...files.keys()].map((path) => ({ url: 'https://studio.test' + path })),
  });
  const network = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async () => new Response('test-media'));
  const saved = await saveOffline({ ...feed, regions: { logo: { ...feed.items[0] } } }, 'one');
  assert.equal(await canPlay(saved), true);
  const local = await materialize(saved);
  const url = local.feed.items[0].url;
  assert.equal(url, local.feed.regions.logo.url);
  assert.match(url, /^blob:/);
  assert.equal(await (await network(url)).text(), 'test-media');
  local.release();
  await assert.rejects(network(url));
  files.clear();
  assert.equal(await canPlay(saved), false);
  await assert.rejects(materialize(saved), /Missing/);
});
