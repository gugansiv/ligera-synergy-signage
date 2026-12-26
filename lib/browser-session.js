import { createHash } from 'node:crypto';
import { get, put } from './storage.js';
import { currentAdministrator } from './admin-password.js';
import { admin } from './auth.js';
import { fail } from './model.js';

const cookie = '__Host-signage-session';
// Only trust the session resolved from this browser's cookie after revocation checks.
const verified = new WeakMap();
export function verifiedBrowser(req) {
  return verified.has(req) && verified.get(req) === req.headers['x-access-token'];
}
const browserRequest = (req) => req.headers['x-studio-browser'] === '1';
const revocation = (token) =>
  'sessions/revoked/' + createHash('sha256').update(token).digest('hex');
function setCookie(res, value, age) {
  const prior = res.getHeader?.('Set-Cookie');
  const next =
    cookie + '=' + value + '; Path=/; Max-Age=' + age + '; Secure; HttpOnly; SameSite=Strict';
  res.setHeader('Set-Cookie', prior ? [prior, next].flat() : next);
}
export async function prepareBrowserSession(req, res, { verify = true, read = get } = {}) {
  let fromCookie = false;
  if (browserRequest(req)) {
    const entry = String(req.headers.cookie || '')
      .split(';')
      .map((item) => item.trim())
      .find((item) => item.startsWith(cookie + '='));
    if (entry && !req.headers['x-access-token']) {
      req.headers['x-access-token'] = entry.slice(cookie.length + 1);
      fromCookie = true;
    }
    const json = res.json.bind(res);
    res.json = (data) => {
      if (data && typeof data.token === 'string') {
        setCookie(res, data.token, 14400);
        return json({ ...data, token: 'browser' });
      }
      return json(data);
    };
  }
  const token = req.headers['x-access-token'];
  if (verify && typeof token === 'string' && token.length <= 512 && token) {
    // Validate signatures before allowing a request to incur a storage read.
    const role = admin(req);
    const [revoked] = await Promise.all([
      read(revocation(token), { access: 'private', useCache: false }),
      role === 'admin' ? currentAdministrator(req, read) : null,
    ]);
    if (revoked) fail('This session has ended.', 401);
    if (fromCookie) verified.set(req, token);
  }
}
export function clearBrowserCookie(res) {
  setCookie(res, '', 0);
}
export async function endBrowserSession(req, res, write = put) {
  const token = req.headers['x-access-token'];
  if (token) {
    admin(req);
    await write(revocation(token), 'revoked', {
      access: 'private',
      ttlDays: 1,
      allowOverwrite: true,
    });
  }
  setCookie(res, '', 0);
  return res.json({ signedOut: true });
}
