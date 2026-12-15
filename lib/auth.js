import {
  randomBytes,
  constants,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  sign as rsaSign,
  verify as rsaVerify,
  timingSafeEqual,
} from 'node:crypto';
import { passwordKey } from './password.js';
import { fail } from './model.js';
const hash = (x) => createHash('sha256').update(x).digest();
export async function checkPassword(value, verifier = process.env.SIGNAGE_ADMIN_HASH?.trim()) {
  if (typeof value !== 'string' || !value || value.length > 256) return false;
  if (verifier) {
    if (!/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(verifier))
      fail('Administrator credential is misconfigured.', 503);
    const [salt, digest] = verifier.split(':');
    return timingSafeEqual(await passwordKey(value, salt), Buffer.from(digest, 'hex'));
  }
  if (!process.env.SIGNAGE_PASSWORD) fail('Configure the administrator credential.', 503);
  return timingSafeEqual(hash(value), hash(process.env.SIGNAGE_PASSWORD));
}
export function sign(data) {
  const k = process.env.SIGNAGE_SECRET || process.env.BLOB_READ_WRITE_TOKEN;
  if (!k) fail('Connect private Blob storage to enable sign-in.', 503);
  return createHmac('sha256', k).update(data).digest('base64url');
}
// RSA signatures carry their own version marker. Legacy credentials retain their
// original expiry and pairing version during the migration.
const rsaOptions = { padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 };
let keys;
function signingKeys() {
  const configured = process.env.SIGNAGE_RSA_PRIVATE_KEY;
  if (!configured) return null;
  if (keys?.configured === configured) return keys;
  try {
    const privateKey = createPrivateKey(configured);
    if (
      privateKey.asymmetricKeyType !== 'rsa' ||
      privateKey.asymmetricKeyDetails.modulusLength !== 2048
    )
      throw Error();
    keys = { configured, privateKey, publicKey: createPublicKey(privateKey) };
    return keys;
  } catch {
    fail('RSA signing key is misconfigured.', 503);
  }
}
function issue(kind, body) {
  const active = signingKeys();
  if (!active) return sign(body);
  return (
    'ps256_' +
    rsaSign('sha256', Buffer.from(kind + '.' + body), {
      key: active.privateKey,
      ...rsaOptions,
    }).toString('base64url')
  );
}
function validates(kind, body, signature) {
  if (typeof signature !== 'string') return false;
  if (/^ps256_[A-Za-z0-9_-]{342}$/.test(signature)) {
    const active = signingKeys();
    const value = Buffer.from(signature.slice(6), 'base64url');
    return (
      !!active &&
      value.toString('base64url') === signature.slice(6) &&
      rsaVerify(
        'sha256',
        Buffer.from(kind + '.' + body),
        { key: active.publicKey, ...rsaOptions },
        value
      )
    );
  }
  return (
    /^[A-Za-z0-9_-]{43}$/.test(signature) && timingSafeEqual(hash(signature), hash(sign(body)))
  );
}
export function session(now = Date.now(), role = 'admin') {
  const body =
    role + '.' + (Math.floor(now / 1000) + 14400) + '.' + randomBytes(16).toString('base64url');
  return body + '.' + issue('session', body);
}
export function sessionIdentity(req, now = Date.now()) {
  const token = req.headers['x-access-token'];
  if (typeof token !== 'string' || token.length > 512)
    fail('Sign in for a new four-hour session.', 401);
  // Accept existing three-part credentials until their original expiry.
  const parts = token.split('.');
  const sig = parts.pop();
  const [role, exp, nonce] = parts;
  if (parts.length !== 2 && (parts.length !== 3 || !/^[A-Za-z0-9_-]{22}$/.test(nonce)))
    fail('Invalid session.', 401);
  if (
    (!/^admin(?:_[0-9a-f]{32})?$/.test(role) && !/^member_[0-9a-f-]{36}_[0-9]+$/.test(role)) ||
    !/^\d{1,12}$/.test(exp) ||
    Number(exp) <= now / 1000 ||
    !validates('session', parts.join('.'), sig)
  )
    fail('Sign in for a new four-hour session.', 401);
  return role;
}
export function admin(req, now = Date.now()) {
  const role = sessionIdentity(req, now);
  return role.startsWith('admin_') ? 'admin' : role;
}
const pairingBody = (screen) => 'screen.' + screen.id + '.' + screen.pairVersion;
export function screenKey(screen) {
  return issue('pairing', pairingBody(screen));
}
export function device(req, screen) {
  if (!screen || !validates('pairing', pairingBody(screen), req.headers['x-screen-key']))
    fail('Invalid screen pairing.', 403);
}
