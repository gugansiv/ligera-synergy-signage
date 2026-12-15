import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { admin, device, screenKey, session } from '../lib/auth.js';

test('RSA credentials expire, reject tampering and preserve legacy pairings', () => {
  process.env.SIGNAGE_SECRET = 'migration-test';
  const screen = { id: 'lobby', pairVersion: 1 };
  const legacySession = session(0),
    legacyPair = screenKey(screen);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.SIGNAGE_RSA_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const token = session(0),
    pair = screenKey(screen);
  const authenticate = (credential, now = 100) =>
    admin({ headers: { 'x-access-token': credential } }, now);
  const checkDisplay = (credential, target = screen) =>
    device({ headers: { 'x-screen-key': credential } }, target);
  assert.match(token, /\.ps256_/);
  assert.match(pair, /^ps256_/);
  assert.equal(authenticate(token), 'admin');
  assert.equal(authenticate(legacySession), 'admin');
  checkDisplay(pair);
  checkDisplay(legacyPair);
  assert.throws(() => authenticate(token, 14400000), { status: 401 });
  assert.throws(() => authenticate(token.replace('14400', '14401')), { status: 401 });
  assert.throws(() => checkDisplay(pair, { ...screen, pairVersion: 2 }), { status: 403 });
  assert.throws(() => checkDisplay(token.split('.').at(-1)), { status: 403 });
});
