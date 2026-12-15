import { businessName, confirmsBusinessName } from './business-name.js';
import { workspacePath, home, validMedia } from './studios.js';
import { businessRecord } from './crm.js';
import { fail } from './model.js';

export function confirmPurge(users, { id, confirmation }) {
  if (typeof id !== 'string') fail('Select a business.');
  workspacePath(id);
  const record = businessRecord(users, id);
  if (!(record?.founder || (id === home && record?.system)) || record.status !== 'deleted')
    fail('Move this business to Deleted first.');
  if (!confirmsBusinessName(confirmation, businessName(record)))
    fail('Type the exact business name to permanently delete it.');
  return record;
}

export function remainingAccounts(users, id) {
  const keep = users.filter((u) => (u.studio || home) !== id);
  if (id === home) keep.push({ studio: home, system: true, status: 'purged' });
  return keep;
}

async function deleteMatching(store, prefix, match, options = {}) {
  let cursor;
  do {
    const page = await store.list({ prefix, cursor, limit: 500, ...options });
    const paths = page.blobs.map((b) => b.pathname).filter(match);
    if (paths.length) await store.del(paths, options);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

export async function eraseBusinessFiles(id, store) {
  const { list, del, get } = store;
  const path = workspacePath(id);
  if (id === home) {
    const token = store.publicMediaToken;
    if (!token) fail('Reconnect the public media store to finish deletion.', 503);
    await deleteMatching(store, 'media/', (p) => validMedia(home, p), { token });
    for (const prefix of ['reports/', 'status/']) {
      await deleteMatching(store, prefix, (p) =>
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.json$/.test(p.slice(prefix.length))
      );
    }
    await del(path);
  }
  const prefixes = ['support/' + id + '/'];
  if (id !== home)
    prefixes.push(
      'businesses/' + id + '/',
      'media/' + id + '/',
      'reports/' + id + '~',
      'status/' + id + '~'
    );
  for (const prefix of prefixes) {
    for (;;) {
      const { blobs } = await list({ prefix, limit: 500 });
      if (!blobs.length) break;
      await del(blobs.map((b) => b.pathname));
    }
  }
  // Pairing records are keyed by code rather than by business.
  let cursor;
  do {
    const page = await list({ prefix: 'pairing/', cursor, limit: 50 });
    for (const blob of page.blobs) {
      const value = await get(blob.pathname, { access: 'private', useCache: false });
      const record = value && (await new Response(value.stream).json());
      if (
        record &&
        (record.studio === id ||
          (!record.studio && id === home && record.screen && !record.screen.includes('~')))
      )
        await del(blob.pathname, { ifMatch: blob.etag });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}
