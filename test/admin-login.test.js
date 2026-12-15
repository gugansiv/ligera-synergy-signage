import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { login } from '../lib/accounts.js';
import { passwordKey } from '../lib/password.js';
import { prepareBrowserSession } from '../lib/browser-session.js';
import { admin } from '../lib/auth.js';
import handler from '../api/[route].js';

const page = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
test('admin and business forms are separate and the short link resolves', () => {
  const business = page('index.html'),
    platform = page('admin.html');
  assert.doesNotMatch(business, /admin|href="\/docs\.html"/i);
  assert.match(business, /name="username" required/);
  assert.doesNotMatch(business, /name="code"/);
  assert.doesNotMatch(platform, /name="username"|register-open/);
  assert.match(platform, /action="\/api\/admin-session"/);
  assert.match(platform, /autocomplete="one-time-code"/);
  assert.ok(
    JSON.parse(page('vercel.json')).rewrites.some(
      (r) => r.source === '/admin' && r.destination === '/admin.html'
    )
  );
});
test('wrong account types and methods are rejected before any password check', async () => {
  for (const [route, method, body, expected] of [
    ['session', 'POST', { password: 'fixture' }, 400],
    ['session', 'POST', { username: ' ', password: 'fixture' }, 400],
    ['admin-session', 'POST', { username: 'team', password: 'fixture' }, 400],
    ['admin-session', 'POST', { username: '', password: 'fixture' }, 400],
    ['admin-session', 'GET', {}, 405],
  ]) {
    const res = {
      setHeader() {},
      status(value) {
        this.code = value;
        return this;
      },
      json(value) {
        return value;
      },
    };
    const result = await handler({ method, query: { route }, headers: { 'x-studio-browser': '1' }, body }, res);
    assert.equal(res.code, expected);
    if (route === 'session') assert.doesNotMatch(JSON.stringify(result ?? {}), /admin/i);
  }
});
test('password-only admin sign-in creates a protected cookie and respects configured MFA', async () => {
  const password = randomBytes(24).toString('hex'),
    salt = randomBytes(16).toString('hex');
  process.env.SIGNAGE_SECRET = randomBytes(32).toString('hex');
  process.env.SIGNAGE_ADMIN_HASH = salt + ':' + (await passwordKey(password, salt)).toString('hex');
  delete process.env.SIGNAGE_ADMIN_TOTP_KEY;
  delete process.env.SIGNAGE_RSA_PRIVATE_KEY;
  let cookie;
  const res = {
    setHeader(key, value) {
      if (key === 'Set-Cookie') cookie = value;
    },
    json(value) {
      return value;
    },
  };
  await prepareBrowserSession({ headers: { 'x-studio-browser': '1' } }, res);
  const noOverride = async () => null;
  const token = await login({ password }, noOverride);
  assert.equal(admin({ headers: { 'x-access-token': token } }), 'admin');
  assert.equal(res.json({ token }).token, 'browser');
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  await assert.rejects(login({ password: 'wrong' }, noOverride), { status: 401 });
  process.env.SIGNAGE_ADMIN_TOTP_KEY = randomBytes(20).toString('hex');
  await assert.rejects(login({ password }, noOverride), { status: 401 });
});
