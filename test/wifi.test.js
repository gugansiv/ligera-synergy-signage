import { browserId } from '../lib/player-seat.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { localLink } from '../lib/local-link.js';
import { screenKey } from '../lib/auth.js';
import { pack, unpack } from '../src/wifi-proof.js';
import { validateLoop, sendLoop, receiver } from '../src/wifi-media.js';
import { loadOffline, playableFeed } from '../src/offline.js';

const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
const secret = 'business-one';
test('offline connection text is bound to a business, role and description', async () => {
  const value = await pack({ type: 'offer', sdp }, secret);
  assert.deepEqual(await unpack(value, 'offer', secret), { type: 'offer', sdp });
  await assert.rejects(unpack(value, 'answer', secret));
  await assert.rejects(unpack(value, 'offer', 'business-two'));
  const data = JSON.parse(atob(value));
  data[1] += 'different';
  await assert.rejects(unpack(btoa(JSON.stringify(data)), 'offer', secret));
});
test('online link enforces screen identity, permissions, studio isolation, ticket and single use', async () => {
  process.env.SIGNAGE_SECRET = 'test-secret';
  const screen = { id: '12345678-0000-4000-8000-000000000000', pairVersion: 1 };
  const store = new Map();
  const ctx = { studio: 'cafe', permissions: ['screens', 'media'] };
  const deps = {
    read: async (key) =>
      key === 'studio/workspace.json' ? { data: { screens: [screen] } } : store.get(key),
    put: async (key, value) => store.set(key, { data: JSON.parse(value), etag: '1' }),
    authorize: async () => ctx,
    prepare: async () => {},
    active: async () => {},
    limit: async () => {},
  };
  let cookie;
  const res = {
    setHeader: (_, value) => {
      cookie = value.split(';')[0];
    },
  };
  const call = (body, key) =>
    localLink({ headers: { 'x-screen-key': key, cookie }, body }, res, deps);
  const start = { action: 'wifi-start', screen: screen.id, sdp };
  await assert.rejects(call(start, 'bad'), { status: 403 });
  const key = screenKey(screen);
  await assert.rejects(call(start, key), { status: 402 });
  const browser = browserId({ headers: {} }, res);
  store.set('status/' + screen.id + '.json', { data: { browser, version: 1 } });
  const foreign = { ...deps, read: async () => ({ data: { screens: [{ id: 'first' }, screen] } }) };
  await assert.rejects(
    localLink({ headers: { 'x-screen-key': key, cookie }, body: start }, res, foreign),
    { status: 402 }
  );
  const { code, ticket } = await call(start, key);
  const get = { action: 'wifi-offer', code };
  ctx.studio = 'other';
  await assert.rejects(call(get), { status: 403 });
  ctx.studio = 'cafe';
  ctx.permissions = ['media'];
  await assert.rejects(call(get), { status: 403 });
  ctx.permissions.push('screens');
  assert.equal((await call(get)).offer, sdp);
  await call({ action: 'wifi-answer', code, sdp });
  await assert.rejects(call(get), { status: 409 });
  const poll = { action: 'wifi-poll', code, screen: screen.id };
  await assert.rejects(call(poll, key), { status: 403 });
  assert.equal((await call({ ...poll, ticket }, key)).answer, sdp);
});
test('offline filters web pages and incoming transfers never trust remote URLs', () => {
  const text = { name: 'A', mime: 'text/plain', seconds: 5, text: 'hello' };
  const web = { mime: 'text/html', url: 'https://example.com/' };
  assert.deepEqual(playableFeed({ items: [text, web] }).items, [text]);
  assert.equal(playableFeed({ items: [web] }), null);
  assert.throws(() => validateLoop([{ ...text, mime: 'text/html' }]));
  assert.throws(() => validateLoop([{ ...text, mime: 'video/mp4', size: 300 * 1024 ** 2 }]));
  assert.deepEqual(validateLoop([{ ...text, url: web.url }]).loop, [text]);
});
test('multi-window transfer waits for consent then stores exact bytes and local URLs', async (t) => {
  const storage = new Map(),
    media = new Map();
  for (const [name, value] of Object.entries({
    localStorage: { setItem: (k, v) => storage.set(k, v), getItem: (k) => storage.get(k) },
    navigator: { serviceWorker: { controller: {} } },
    caches: {
      open: async () => ({
        put: async (key, res) => media.set(key, new Uint8Array(await res.arrayBuffer())),
      }),
      delete: async () => true,
    },
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() =>
      before ? Object.defineProperty(globalThis, name, before) : delete globalThis[name]
    );
  }
  const bytes = Uint8Array.from({ length: 550013 }, (_, i) => i % 253);
  const entries = [
    { name: 'A', mime: 'image/png', seconds: 4, size: bytes.length, file: new Blob([bytes]) },
    { name: 'B', mime: 'text/plain', text: 'menu', seconds: 10 },
  ];
  const inbound = [],
    outbound = [];
  let saved,
    approved = false;
  const target = receiver(
    'screen',
    { send: (data) => outbound.push(data) },
    async () => {
      assert.equal(storage.size, 0);
      approved = true;
    },
    () => {},
    (v) => (saved = v),
    assert.fail
  );
  const send = (data) => sendLoop({ send: (v) => inbound.push(v) }, entries, data, () => {});
  await send('start');
  while (inbound.length || outbound.length) {
    if (inbound.length) await target.message(inbound.shift());
    else await send(outbound.shift());
  }
  assert.ok(approved);
  assert.equal(saved.source, 'wifi');
  assert.deepEqual(loadOffline('screen'), saved);
  assert.deepEqual(media.get(saved.feed.items[0].url), bytes);
  assert.equal(saved.feed.items[1].text, 'menu');
});
