import { createHmac, timingSafeEqual } from 'node:crypto';
import { fail } from './model.js';

export function checkAdministratorCode(code, now = Date.now()) {
  const secret = process.env.SIGNAGE_ADMIN_TOTP_KEY;
  return !secret || matchedStep(secret, code, now) !== null;
}

export function matchedStep(secret, code, now = Date.now()) {
  if (!/^[a-f0-9]{40}$/i.test(secret)) fail('Administrator MFA is misconfigured.', 503);
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;

  const supplied = Buffer.from(code);
  const step = Math.floor(now / 30000);
  const offset = [0, -1, 1].find((offset) => {
    if (step + offset < 0) return false;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step + offset));
    const digest = createHmac('sha1', Buffer.from(secret, 'hex')).update(counter).digest();
    const index = digest[digest.length - 1] & 15;
    const digits = ((digest.readUInt32BE(index) & 0x7fffffff) % 1000000)
      .toString()
      .padStart(6, '0');
    return timingSafeEqual(supplied, Buffer.from(digits));
  });
  return offset === undefined ? null : step + offset;
}
