import { fail, RequestError } from './model.js';

// Keep storage traffic bounded even for a large fleet. Preserve input order.
export async function mapLimited(values, operation, limit = 8) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid concurrency');
  const results = new Array(values.length);
  let next = 0;
  async function worker() {
    while (next < values.length) {
      const index = next++;
      try {
        results[index] = await operation(values[index], index);
      } catch (error) {
        next = values.length;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(values.length, limit) }, worker));
  return results;
}

export function playbackEvents(body, assets, now = Date.now()) {
  if (
    typeof body.batch !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(body.batch) ||
    !Array.isArray(body.events) ||
    !body.events.length ||
    body.events.length > 200
  ) {
    fail('Invalid playback batch.');
  }
  const byId = new Map(assets.map((asset) => [asset.id, asset.name]));
  return body.events.map((event) => {
    if (
      !byId.has(event?.asset) ||
      !Number.isSafeInteger(event.time) ||
      Math.abs(now - event.time) > 86400000
    )
      fail('Invalid playback event.');
    return { asset: byId.get(event.asset), time: event.time };
  });
}

export function sendError(res, error, fallback, status = 502) {
  if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
  console.error('Signage operation failed', error?.name || 'Unknown error');
  return res.status(status).json({ error: fallback });
}
