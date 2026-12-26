import { createHash } from 'node:crypto';
import { BlobError, BlobPreconditionFailedError, get, put } from './storage.js';
import { fail } from './model.js';

const policies = {
  login: { limit: 12, seconds: 600 },
  register: { limit: 5, seconds: 3600 },
  support: { limit: 5, seconds: 600 },
  pairing: { limit: 20, seconds: 600 },
};
export async function limitPublicRequest(req, res, action, store = { get, put }, now = Date.now()) {
  const { limit, seconds } = policies[action];
  const window = Math.floor(now / (seconds * 1000));
  // Vercel supplies this address. Never trust a client-supplied X-Forwarded-For.
  const ip = String(
    req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown'
  ).trim();
  const digest = createHash('sha256')
    .update(action + '\0' + window + '\0' + ip)
    .digest('hex');
  const name = 'rate-limit/' + digest + '.json';
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await store.get(name, { access: 'private', useCache: false });
    const count = current ? await new Response(current.stream).json() : 0;
    if (count >= limit) {
      res.setHeader('Retry-After', String(Math.ceil(((window + 1) * seconds * 1000 - now) / 1000)));
      fail('Too many requests. Please try again later.', 429);
    }
    try {
      await store.put(name, JSON.stringify(count + 1), {
        access: 'private',
        contentType: 'application/json',
        ttlDays: 1,
        allowOverwrite: !!current,
        ...(current ? { ifMatch: current.blob.etag } : {}),
      });
      return;
    } catch (error) {
      if (
        !(
          error instanceof BlobPreconditionFailedError ||
          (error instanceof BlobError && /already exists/i.test(error.message))
        )
      )
        throw error;
    }
  }
  res.setHeader('Retry-After', '2');
  fail('Too many simultaneous requests. Please retry.', 429);
}
