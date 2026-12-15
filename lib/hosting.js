import { list } from '@vercel/blob';
import { readFileSync } from 'node:fs';
import { admin } from './auth.js';
import { fail } from './model.js';

const billing = JSON.parse(readFileSync(new URL('./hosting-usage.json', import.meta.url), 'utf8'));
let cached;
async function inventory(token) {
  if (!token) return { status: 'Not connected' };
  let bytes = 0,
    count = 0,
    cursor;
  for (let page = 0; page < 10; page++) {
    const result = await list({ token, cursor, limit: 1000 });
    for (const item of result.blobs) {
      bytes += item.size;
      count++;
    }
    if (!result.hasMore) return { status: 'Available', bytes, count };
    cursor = result.cursor;
  }
  return { status: 'Partial inventory', bytes, count };
}
async function provider() {
  const response = await fetch('https://www.vercel-status.com/api/v2/summary.json', {
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw Error('Status feed unavailable');
  const data = await response.json();
  return {
    status: data.status.description,
    updated: data.page.updated_at,
    components: data.components
      .filter((c) => !c.group_id || c.status !== 'operational')
      .map((c) => ({ name: c.name, status: c.status })),
    incidents: [...data.incidents, ...data.scheduled_maintenances].map((i) => ({
      name: i.name,
      status: i.status,
      time: i.scheduled_for || i.started_at || i.created_at,
    })),
  };
}
export async function hosting(req) {
  if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
  if (req.method !== 'GET') fail('Use GET.', 405);
  if (cached && Date.now() - cached.checked < 300000) return cached;
  const safe = (promise) => promise.catch(() => ({ status: 'Unavailable' }));
  const [privateStore, mediaStore, network] = await Promise.all([
    safe(inventory(process.env.BLOB_READ_WRITE_TOKEN)),
    safe(inventory(process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN)),
    safe(provider()),
  ]);
  cached = { checked: Date.now(), billing, privateStore, mediaStore, network };
  return cached;
}
