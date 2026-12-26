import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { get, put } from './storage.js';
import { identity, load } from './admin-password.js';
import { checkPassword, session, sign } from './auth.js';
import { matchedStep } from './admin-mfa.js';
import { limitPublicRequest } from './rate-limit.js';
import { fail } from './model.js';

const name = '__Host-ligera-device';
const lifetime = 30 * 86400;
const sha = (value) => createHash('sha256').update(value).digest('hex');
function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let result = '',
    bits = 0,
    value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) result += alphabet[(value >>> (bits -= 5)) & 31];
  }
  return result; // always a 20-byte secret
}

// Bind the grant to this origin and the current administrator credential.
// The server can authenticate a grant only while its password and MFA settings match.
function grantKey(origin, record, configured) {
  const verifier = record?.hash || process.env.SIGNAGE_ADMIN_HASH || process.env.SIGNAGE_PASSWORD;
  if (!verifier) fail('Administrator credentials unavailable.', 503);
  const scope = JSON.stringify([origin, identity(record), verifier, configured]);
  return Buffer.from(sign('admin-device:v1:' + sha(scope)), 'base64url');
}
function seal(key, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(data)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64url');
}
function open(key, value, stage, now) {
  if (typeof value !== 'string' || value.length > 800) return null;
  try {
    const buf = Buffer.from(value, 'base64url');
    if (buf.toString('base64url') !== value) return null;
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(-16));
    const data = JSON.parse(
      Buffer.concat([decipher.update(buf.subarray(12, -16)), decipher.final()])
    );
    return data.stage === stage && data.until > now ? data : null;
  } catch {
    return null;
  }
}
function cookie(res, grant, seconds) {
  res.setHeader(
    'Set-Cookie',
    name + '=' + grant + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + seconds
  );
}
export async function deviceLogin(req, res, store = { get, put }, now = Date.now()) {
  const { action, password, code, ticket } = req.body;
  const { origin, host } = req.headers;
  if (!host || origin !== 'https://' + host || req.headers['x-studio-browser'] !== '1')
    fail('Use the secure administrator sign-in page.', 403);
  const configured = process.env.SIGNAGE_ADMIN_TOTP_KEY || '';
  const grant = String(req.headers.cookie || '')
    .split(/;\s*/)
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1);
  const state = { configured: Boolean(configured), trusted: false };
  if (action === 'forget') {
    cookie(res, '', 0);
    return state;
  }
  if (action === 'status' && !grant) return state;
  if (action !== 'status') await limitPublicRequest(req, res, 'login', store, now);
  const record = await load(store.get);
  const key = grantKey(origin, record, configured);
  const active = open(key, grant, 'active', now);
  if (action === 'status') return { ...state, trusted: Boolean(active) };
  let secret;
  if (action === 'setup') {
    if (!(await checkPassword(password, record?.hash)))
      fail('Check your administrator password.', 401);
    secret = configured || randomBytes(20).toString('hex');
    if (!configured) {
      const seed = base32(Buffer.from(secret, 'hex'));
      return {
        uri:
          'otpauth://totp/Ligera%20Synergy:Admin%20' +
          seed.slice(-4) +
          '?secret=' +
          seed +
          '&issuer=Ligera%20Synergy&algorithm=SHA1&digits=6&period=30',
        ticket: seal(key, { stage: 'pending', secret, until: now + 300000 }),
      };
    }
  } else if (action === 'confirm' && !configured) {
    secret = open(key, ticket, 'pending', now)?.secret;
  } else if (action === 'verify') {
    secret = active?.secret;
  } else fail('Invalid sign-in action.', 400);
  if (!secret) fail('Browser trust expired. Use your password to set it up again.', 403);
  // Bound guesses across IP addresses for the same enrolled authenticator.
  await limitPublicRequest(
    { headers: { 'x-vercel-forwarded-for': 'device-' + sha(secret) } },
    res,
    'login',
    store,
    now
  );
  const step = matchedStep(secret, code, now);
  if (step === null) fail('Enter the current six-digit code for this browser.', 401);
  const used = 'security/ligera-synergy-signage/used/' + sha(secret + ':' + step);
  try {
    await store.put(used, 'used', {
      access: 'private',
      ttlDays: 1,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  } catch (e) {
    if (/already exists|precondition/i.test(e.message))
      fail('Code already used. Wait for the next code.', 401);
    throw e;
  }
  if (action !== 'verify') {
    cookie(res, seal(key, { stage: 'active', secret, until: now + lifetime * 1000 }), lifetime);
  }
  return { token: session(now, identity(record)), expires_in: 14400 };
}
