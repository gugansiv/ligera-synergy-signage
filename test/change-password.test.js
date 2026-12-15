import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import { BlobPreconditionFailedError } from '@vercel/blob';
import { changeAdministratorPassword } from '../lib/admin-password.js';
import { login } from '../lib/accounts.js';
import { session, admin } from '../lib/auth.js';
import { prepareBrowserSession } from '../lib/browser-session.js';
import handler from '../api/[route].js';
import { passwordKey } from '../lib/password.js';

const old = randomBytes(24).toString('hex'),
  next = randomBytes(24).toString('hex');
process.env.SIGNAGE_SECRET = randomBytes(32).toString('hex');
process.env.SIGNAGE_PASSWORD = old;
delete process.env.SIGNAGE_ADMIN_HASH;
delete process.env.SIGNAGE_ADMIN_TOTP_KEY;
delete process.env.SIGNAGE_RSA_PRIVATE_KEY;
const req = (token, body = {}) => ({
  headers: { 'x-access-token': token },
  body: { currentPassword: old, newPassword: next, confirmPassword: next, ...body },
});
function storage() {
  let value,
    version = 0;
  return {
    get: async (path, options) => {
      assert.equal(options.access, 'private');
      assert.equal(options.useCache, false);
      if (!value || path.startsWith('sessions/')) return null;
      return { stream: new Response(value).body, blob: { etag: 'W/' + version } };
    },
    head: async () => ({ etag: String(version) }),
    put: async (path, body, options) => {
      assert.equal(path, 'security/ligera-synergy-signage/platform-admin.json');
      assert.equal(options.access, 'private');
      assert.equal(options.allowOverwrite, !!value);
      assert.equal(options.ifMatch, value ? String(version) : undefined);
      value = body;
      version++;
    },
    saved: () => value,
  };
}
test('admin can change twice, with all former sessions revoked and team sessions preserved', async () => {
  const store = storage();
  const salt = randomBytes(16).toString('hex');
  process.env.SIGNAGE_ADMIN_HASH = salt + ':' + (await passwordKey(old, salt)).toString('hex');
  const original = await login({ password: old }, store.get),
    other = session(),
    team = session(Date.now(), 'member_12345678-0000-4000-8000-000000000000_1');
  const verify = (token) => prepareBrowserSession(req(token), {}, { read: store.get });
  await verify(original);
  assert.deepEqual(await changeAdministratorPassword(req(original), store), { changed: true });
  assert.deepEqual(Object.keys(JSON.parse(store.saved())).sort(), ['hash', 'version']);
  for (const text of [old, next]) assert.ok(!store.saved().includes(text));
  for (const token of [original, other]) await assert.rejects(verify(token), { status: 401 });
  await verify(team);
  await assert.rejects(login({ password: old }, store.get), { status: 401 });
  const updated = await login({ password: next }, store.get);
  await verify(updated);
  assert.equal(admin(req(updated)), 'admin');
  const third = randomBytes(20).toString('hex');
  await changeAdministratorPassword(
    req(updated, { currentPassword: next, newPassword: third, confirmPassword: third }),
    store
  );
  await assert.rejects(verify(updated), { status: 401 });
  await verify(await login({ password: third }, store.get));
});
test('wrong password, confirmation, short, unchanged, team and anonymous submissions cannot write', async () => {
  const store = storage();
  for (const [token, body, status] of [
    [undefined, {}, 401],
    [session(Date.now(), 'member_12345678-0000-4000-8000-000000000000_1'), {}, 403],
    [session(), { currentPassword: 'incorrect' }, 403],
    [session(), { confirmPassword: 'other' }, 400],
    [session(), { newPassword: 'short', confirmPassword: 'short' }, 400],
    [session(), { newPassword: old, confirmPassword: old }, 400],
  ])
    await assert.rejects(changeAdministratorPassword(req(token, body), store), { status });
  assert.equal(store.saved(), undefined);
});
test('configured authenticator code is checked during a change', async (t) => {
  const store = storage();
  const secret = (process.env.SIGNAGE_ADMIN_TOTP_KEY = randomBytes(20).toString('hex'));
  t.after(() => delete process.env.SIGNAGE_ADMIN_TOTP_KEY);
  await assert.rejects(changeAdministratorPassword(req(session()), store), { status: 403 });
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const d = createHmac('sha1', Buffer.from(secret, 'hex')).update(step).digest();
  const code = String((d.readUInt32BE(d[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  await changeAdministratorPassword(req(session(), { code }), store);
  assert.ok(store.saved());
});
test('failed and conflicting writes preserve the previous credential and storage errors fail closed', async () => {
  const store = storage();
  store.put = async () => {
    throw new BlobPreconditionFailedError();
  };
  await assert.rejects(changeAdministratorPassword(req(session()), store), { status: 409 });
  await login({ password: old }, store.get);
  await assert.rejects(
    login({ password: old }, async () => {
      throw Error('unavailable');
    }),
    /unavailable/
  );
  await assert.rejects(
    login({ password: old }, async () => ({ stream: '{}' })),
    { status: 503 }
  );
});
test('password endpoint only accepts authenticated POST', async () => {
  for (const [method, status] of [
    ['GET', 405],
    ['POST', 401],
  ]) {
    const res = {
      setHeader() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(x) {
        return x;
      },
    };
    await handler({ method, query: { route: 'admin-password' }, headers: {}, body: {} }, res);
    assert.equal(res.code, status);
  }
});

test('dashboard asks for MFA only when required and signs out only after success', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const source = readFileSync(new URL('../src/studio.js', import.meta.url), 'utf8');
  const start = source.indexOf('function changeAdminPassword()');
  const stop = source.indexOf('async function act(', start);
  for (const adminMfaRequired of [true, false]) {
    let html,
      submit,
      request,
      loggedOut = false,
      changed = false;
    const input = { focus() {} };
    const context = {
      state: { adminMfaRequired },
      label: (title, field) => title + field,
      form: (title, fields, button, fn) => {
        html = fields;
        submit = fn;
      },
      $: () => ({ elements: { currentPassword: input, confirmPassword: input } }),
      api: async (route, body) => {
        request = { route, body };
        return { changed };
      },
      sessionStorage: { setItem() {} },
      loggedOut: () => {
        loggedOut = true;
      },
    };
    runInNewContext(source.slice(start, stop) + ';changeAdminPassword()', context);
    assert.equal(html.includes('name="code"'), adminMfaRequired);
    assert.equal(html.match(/type="password"/g).length, 3);
    const fields = new Map([
      ['currentPassword', old],
      ['newPassword', next],
      ['confirmPassword', 'typo'],
    ]);
    await assert.rejects(submit(fields), /match/);
    assert.equal(request, undefined);
    fields.set('confirmPassword', next);
    await assert.rejects(submit(fields), /confirmed/);
    assert.equal(loggedOut, false);
    changed = true;
    await submit(fields);
    assert.equal(request.route, 'admin-password');
    assert.equal(loggedOut, true);
  }
});
