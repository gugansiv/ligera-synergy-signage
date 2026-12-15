import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { fail } from './model.js';

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const hash = (value) => createHash('sha256').update(value).digest();
export function challenge(now = Date.now()) {
  const code = Array.from(randomBytes(8), (byte) => alphabet[byte % 32]).join('');
  const ticket = randomBytes(32).toString('base64url');
  const expires = now + 600000;
  return { code, ticket, expires, record: { verifier: hash(ticket).toString('hex'), expires } };
}
export function normalizeCode(code) {
  const value = String(code || '')
    .replace(/[-\s]/g, '')
    .toUpperCase();
  if (value.length !== 8 || ![...value].every((c) => alphabet.includes(c)))
    fail('Enter the eight characters shown on the TV.', 400);
  return value;
}
export function validateChallenge(record, now = Date.now()) {
  if (!record || record.expires <= now)
    fail('This code expired or was not found. Use the current code on the TV.', 410);
}
export function validateTicket(record, ticket) {
  if (
    typeof ticket !== 'string' ||
    ticket.length !== 43 ||
    !timingSafeEqual(hash(ticket), Buffer.from(record.verifier, 'hex'))
  )
    fail('Invalid device ticket.', 403);
}
