import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, session, sign } from '../lib/auth.js';
import { endBrowserSession, prepareBrowserSession } from '../lib/browser-session.js';
import { ensureActive } from '../lib/crm.js';
import { mapLimited, playbackEvents, sendError } from '../lib/operations.js';
import { latestRequest, requestJSON } from '../src/network.js';
import { empty, update } from '../lib/model.js';
import handler from '../api/[route].js';

process.env.SIGNAGE_SECRET = 'test-only';
const request = (token) => ({ headers: { 'x-access-token': token } });
const response = () => ({
  setHeader() {},
  status(value) {
    this.code = value;
    return this;
  },
  json(data) {
    return data;
  },
});
test('simultaneous sessions revoke independently while legacy tokens still work', async () => {
  const now = Date.now(),
    a = session(now),
    b = session(now);
  assert.notEqual(a, b);
  const revoked = new Set();
  await endBrowserSession(request(a), response(), async (path) => revoked.add(path));
  const options = { read: async (path) => revoked.has(path) };
  await assert.rejects(prepareBrowserSession(request(a), response(), options), { status: 401 });
  await prepareBrowserSession(request(b), response(), options);
  const legacy = 'admin.14400';
  assert.equal(admin(request(legacy + '.' + sign(legacy)), 1), 'admin');
  const parts = b.split('.');
  parts[2] = a.split('.')[2];
  assert.throws(() => admin(request(parts.join('.'))), { status: 401 });
});
test('business creation requires an administrator session', async () => {
  const res = response();
  await handler(
    { method: 'POST', query: { route: 'create-business' }, headers: {}, body: {} },
    res
  );
  assert.equal(res.code, 401);
});
test('reject unknown routes and malformed JSON before storage reads', async () => {
  for (const [route, body, status] of [
    ['unknown', {}, 404],
    ['register', [], 400],
    ['workspace', 'text', 400],
  ]) {
    const res = response();
    await handler({ method: 'POST', query: { route }, headers: {}, body }, res);
    assert.equal(res.code, status);
  }
});
test('provider errors never forward service messages to a client', (t) => {
  t.mock.method(console, 'error', () => {});
  const res = response();
  const data = sendError(
    res,
    Object.assign(Error('private details'), { status: 403 }),
    'Unavailable'
  );
  assert.equal(res.code, 502);
  assert.equal(data.error, 'Unavailable');
});
test('purge in progress blocks active player access', () => {
  assert.throws(
    () => ensureActive([{ studio: 's', founder: true, purging: true, status: 'active' }], 's'),
    { status: 403 }
  );
});
test('fleet reads preserve order and respect concurrency', async () => {
  let active = 0,
    peak = 0;
  const ids = Array.from({ length: 41 }, (_, i) => i);
  const values = await mapLimited(
    ids,
    async (id) => {
      peak = Math.max(++active, peak);
      await new Promise((resolve) => setTimeout(resolve, id % 3));
      active--;
      return id;
    },
    4
  );
  assert.deepEqual(values, ids);
  assert.equal(peak, 4);
  await assert.rejects(
    mapLimited(ids, async () => {
      throw Error('read failed');
    }),
    /read failed/
  );
});
test('playback batches reject missing assets and malformed events', () => {
  const assets = [{ id: 'a', name: 'Menu' }],
    batch = 'a'.repeat(36);
  for (const events of [[], [null], [{ asset: 'x', time: 1 }], [{ asset: 'a', time: 90000000 }]]) {
    assert.throws(() => playbackEvents({ batch, events }, assets, 1), { status: 400 });
  }
  assert.deepEqual(playbackEvents({ batch, events: [{ asset: 'a', time: 1 }] }, assets, 1), [
    { asset: 'Menu', time: 1 },
  ]);
});
test('malformed playlists leave existing state intact', () => {
  const state = empty();
  assert.throws(() => update(state, { action: 'playlist', items: [null] }, 'id'), { status: 404 });
  assert.deepEqual(state, empty());
});
test('only the newest refresh can apply a workspace response', () => {
  const start = latestRequest(),
    first = start(),
    second = start();
  assert.equal(first(), false);
  assert.equal(second(), true);
  start();
  assert.equal(second(), false);
});
test('network timeouts abort stalled requests', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (_, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      })
  );
  await assert.rejects(requestJSON('/api/feed', {}, 10), /timed out/);
});
test('empty and non-JSON responses retain their HTTP status', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  assert.equal((await requestJSON('/api/feed')).data, null);
  globalThis.fetch.mock.mockImplementation(async () => new Response('Denied', { status: 403 }));
  await assert.rejects(requestJSON('/api/feed'), { status: 403 });
});

test('wrong endpoint methods return Allow before reading any private data', async () => {
  const res = response();
  const headers = {};
  res.setHeader = (name, value) => (headers[name] = value);
  await handler({ method: 'GET', query: { route: 'create-business' }, headers: {} }, res);
  assert.equal(res.code, 405);
  assert.equal(headers.Allow, 'POST');
});

test('a new studio is created without changing an administrator cookie', async (t) => {
  const { register } = await import('../lib/accounts.js');
  const { BlobNotFoundError } = await import('@vercel/blob');
  const writes = [];
  const storage = {
    head: async () => {
      throw new BlobNotFoundError();
    },
    get: async () => null,
    put: async (path, body) => writes.push(JSON.parse(body)),
  };
  const result = await register(
    {
      business: 'Test studio',
      username: 'manager01',
      phone: '0123456789',
      email: 'manager@example.org',
      password: 'unit-test-password',
    },
    { signIn: false, storage }
  );
  assert.deepEqual(result, { saved: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0].founder, true);
});
