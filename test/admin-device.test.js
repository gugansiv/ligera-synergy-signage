import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { deviceLogin } from '../lib/admin-device.js';
import { prepareBrowserSession } from '../lib/browser-session.js';
import { admin } from '../lib/auth.js';

function otp(uri, now) {
  const seed = new URL(uri).searchParams.get('secret');
  assert.match(seed, /^[A-Z2-7]{32}$/);
  const bits = [...seed]
    .map((x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)));
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const digest = createHmac('sha1', key).update(count).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}
function fixture() {
  const files = new Map();
  const store = {
    get: async (k) => (files.has(k) ? { stream: files.get(k), blob: { etag: 'rev' } } : null),
    put: async (k, v, o) => {
      if (!o.allowOverwrite && files.has(k)) throw Error('already exists');
      files.set(k, v);
    },
  };
  const password = randomBytes(20).toString('hex');
  process.env.SIGNAGE_PASSWORD = password;
  process.env.SIGNAGE_SECRET = randomBytes(32).toString('hex');
  delete process.env.SIGNAGE_ADMIN_TOTP_KEY;
  delete process.env.SIGNAGE_ADMIN_HASH;
  const now = 1800000000000;
  const headers = { origin: 'https://studio.test', host: 'studio.test', 'x-studio-browser': '1' };
  const res = {
    setHeader(k, v) {
      this[k] = v;
    },
    getHeader(k) {
      return this[k];
    },
    json: (x) => x,
  };
  const call = (body, time = now) => deviceLogin({ body, headers }, res, store, time);
  return { call, headers, res, now, password, files };
}
test('trusted code login requires enrollment, rejects replay and expires', async () => {
  const { call, headers, res, now, password } = fixture();
  await assert.rejects(call({ action: 'setup', password: 'bad' }), { status: 401 });
  const { uri, ticket } = await call({ action: 'setup', password });
  const code = otp(uri, now);
  await assert.rejects(call({ action: 'verify', code }), { status: 403 });
  await assert.rejects(call({ action: 'confirm', ticket, code: 'abc' }), { status: 401 });
  await assert.rejects(call({ action: 'confirm', ticket, code }, now + 300001), { status: 403 });
  const result = await call({ action: 'confirm', ticket, code });
  const cookie = res['Set-Cookie'];
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  await prepareBrowserSession({ headers }, res);
  assert.equal(res.json(result).token, 'browser');
  assert.equal(res['Set-Cookie'].length, 2);
  headers.cookie = cookie.split(';')[0];
  assert.ok((await call({ action: 'status' })).trusted);
  await assert.rejects(call({ action: 'verify', code }), { status: 401 });
  const fresh = otp(uri, now + 30000);
  const login = await call({ action: 'verify', code: fresh }, now + 30000);
  assert.equal(admin({ headers: { 'x-access-token': login.token } }, now + 30000), 'admin');
  assert.equal((await call({ action: 'status' }, now + 30 * 86400000)).trusted, false);
  headers.cookie += 'x';
  assert.equal((await call({ action: 'status' })).trusted, false);
});
test('password rotation, origin and configured MFA are enforced', async () => {
  const { headers, call, password, res, files } = fixture();
  process.env.SIGNAGE_ADMIN_TOTP_KEY = Buffer.from('12345678901234567890').toString('hex');
  await assert.rejects(call({ action: 'setup', password }, 59000), { status: 401 });
  await call({ action: 'setup', password, code: '287082' }, 59000);
  headers.cookie = res['Set-Cookie'].split(';')[0];
  assert.ok((await call({ action: 'status' }, 60000)).trusted);
  headers.origin = 'https://other.test';
  await assert.rejects(call({ action: 'status' }, 60000), { status: 403 });
  headers.origin = 'https://studio.test';
  files.set(
    'security/ligera-synergy-signage/platform-admin.json',
    JSON.stringify({
      hash: 'a'.repeat(32) + ':' + 'b'.repeat(64),
      version: 'c'.repeat(32),
    })
  );
  assert.equal((await call({ action: 'status' }, 60000)).trusted, false);
  await call({ action: 'forget' });
  assert.match(res['Set-Cookie'], /Max-Age=0/);
});
