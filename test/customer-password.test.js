import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { profile } from '../lib/accounts.js';
import { session, sessionIdentity } from '../lib/auth.js';
import { prepareBrowserSession } from '../lib/browser-session.js';
import { passwordKey } from '../lib/password.js';
process.env.SIGNAGE_SECRET = 'test-secret';

function fixture(founder = false) {
  const studio = randomUUID();
  const user = {
    id: randomUUID(),
    username: 'customer',
    studio,
    founder,
    version: 1,
    enabled: true,
  };
  const other = { ...user, id: randomUUID(), username: 'other', founder: !founder };
  let users = [user, other];
  const token = session(Date.now(), 'member_' + user.id + '_1');
  const password = randomUUID();
  const store = {
    head: async () => ({ etag: 'strong' }),
    get: async () => ({ stream: JSON.stringify(users), blob: { etag: 'weak' } }),
    put: async (_, value, opts) => {
      assert.equal(opts.ifMatch, 'strong');
      users = JSON.parse(value);
    },
  };
  async function run(fields = {}, headers = {}, revoked = false) {
    const req = {
      method: 'POST',
      headers: { 'x-studio-browser': '1', cookie: '__Host-signage-session=' + token, ...headers },
      body: {
        action: 'changeOwnPassword',
        version: 'weak',
        username: user.username,
        newPassword: password,
        confirmPassword: password,
        ...fields,
      },
    };
    let cookie;
    const res = { json: (data) => data, setHeader: (_, v) => (cookie = v) };
    await prepareBrowserSession(req, res, { read: async () => (revoked ? {} : null) });
    const body = await profile(req, res, store);
    return { body, cookie };
  }
  return { run, user, other, password, token, users: () => users };
}

for (const founder of [true, false])
  test(
    'signed-in ' +
      (founder ? 'owner' : 'team member') +
      ' can change only their password and gets a fresh browser session',
    async () => {
      const f = fixture(founder);
      const { body, cookie } = await f.run();
      const [user, other] = f.users();
      assert.equal(body.token, 'browser');
      assert.equal(user.hash, (await passwordKey(f.password, user.salt)).toString('hex'));
      assert.deepEqual(other, f.other);
      assert.equal(user.version, 2);
      const next = cookie.split(';')[0].split('=')[1];
      assert.equal(
        sessionIdentity({ headers: { 'x-access-token': next } }),
        'member_' + user.id + '_2'
      );
      await assert.rejects(f.run(), { status: 401 });
    }
  );
test('password change rejects stale, forged, cross-site and mismatched requests', async () => {
  const f = fixture();
  for (const [fields, headers, status] of [
    [{ version: 'old' }, {}, 409],
    [{ username: 'other' }, {}, 409],
    [{ id: f.other.id }, {}, 400],
    [{ confirmPassword: 'wrong' }, {}, 400],
    [{ newPassword: 'short', confirmPassword: 'short' }, {}, 400],
    [{}, { 'sec-fetch-site': 'cross-site' }, 403],
    [{}, { 'x-access-token': f.token }, 403],
    [{}, { cookie: '' }, 401],
    [{}, { 'x-studio': randomUUID() }, 403],
  ])
    await assert.rejects(f.run(fields, headers), { status });
  await assert.rejects(f.run({}, {}, true), { status: 401 });
  await assert.rejects(f.run({ action: 'edit', username: 'changed' }), { status: 400 });
  assert.deepEqual(f.users(), [f.user, f.other]);
});
