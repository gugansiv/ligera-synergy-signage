import { createRecordStore } from './record-store.js';

// The legacy private store may be shared. Only read paths used by this project.
const adminPath = 'security/ligera-synergy-signage/platform-admin.json';
const owned = /^(?:studio\/(?:accounts|workspace)|businesses\/[^/]+\/workspace|support\/[^/]+\/[^/]+|(?:reports|status|pairing|rate-limit)\/[^/]+)\.json$/;
const marker = /^(?:sessions\/revoked|security\/ligera-synergy-signage\/used)\/[a-f0-9]{64}$/;
const temporary = /^(?:sessions|security\/ligera-synergy-signage\/used|pairing|rate-limit)\//;

async function inventory(source) {
  const files = new Map();
  let cursor;
  do {
    const page = await source.list({ limit: 1000, cursor });
    for (const file of page.blobs) {
      const path = file.pathname;
      if (path !== adminPath && !owned.test(path) && !marker.test(path)) continue;
      if (files.has(path)) throw new Error('Source changed during listing');
      files.set(path, JSON.stringify([file.etag, file.size, file.uploadedAt]));
    }
    if (!page.hasMore) break;
    if (!page.cursor || page.cursor === cursor) throw new Error('Source pagination failed');
    cursor = page.cursor;
  } while (true);
  return files;
}

// Call inside a single transaction, while legacy writes are paused.
export async function importRecords(source, run) {
  await run('LOCK TABLE signage_import, signage_records IN ACCESS EXCLUSIVE MODE');
  const existing = await run('SELECT 1 FROM signage_records UNION ALL SELECT 1 FROM signage_import LIMIT 1');
  if (existing.rows.length) throw new Error('Destination must be empty');
  const files = await inventory(source);
  if (!files.has(adminPath) && !files.has('studio/accounts.json') && !files.has('studio/workspace.json'))
    throw new Error('No administrator or primary studio records found');
  const target = createRecordStore(run);
  for (const path of files.keys()) {
    const file = await source.get(path, { access: 'private', useCache: false });
    if (!file || file.statusCode !== 200) throw new Error('Incomplete source read');
    const body = await new Response(file.stream).text();
    if (marker.test(path)) {
      if (body !== (path.startsWith('sessions/') ? 'revoked' : 'used'))
        throw new Error('Invalid authentication marker');
    } else {
      const data = JSON.parse(body);
      if (path === adminPath &&
          (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(data?.hash) || !/^[a-f0-9]{32}$/.test(data?.version)))
        throw new Error('Malformed administrator record');
      if (path === 'studio/accounts.json' && !Array.isArray(data))
        throw new Error('Malformed account directory');
    }
    await target.put(path, body, temporary.test(path) ? { ttlDays: 1 } : {});
    if ((await target.get(path))?.stream !== body) throw new Error('Record verification failed');
  }
  const after = await inventory(source);
  if (after.size !== files.size || [...files].some(([path, version]) => after.get(path) !== version))
    throw new Error('Source changed during migration');
  await run('INSERT INTO signage_import(singleton, imported_count) VALUES(true, $1)', [files.size]);
  return files.size;
}
