import * as blob from '@vercel/blob';
import { query } from './database.js';
import { createRecordStore } from './record-store.js';

export {
  BlobError,
  BlobNotFoundError,
  BlobPreconditionFailedError,
  issueSignedToken,
  presignUrl,
} from '@vercel/blob';

const records = createRecordStore(query);
let ready;
export async function checkImport(run = query) {
  const { rows } = await run('SELECT imported_count FROM signage_import WHERE singleton');
  if (!rows.length) throw new Error('Record import incomplete');
}

const media = (path) => typeof path === 'string' &&
  (path.startsWith('media/') || /^https:\/\/[^/]+\.blob\.vercel-storage\.com\/media\//.test(path));

async function provider(path) {
  if (media(path)) return blob;
  const mode = process.env.SIGNAGE_RECORD_STORE ?? 'blob';
  if (mode === 'blob') return blob;
  if (mode !== 'postgres') throw new Error('Unknown record provider');
  // Never interpret a failed or incomplete import as a new admin account.
  ready ??= checkImport().catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return records;
}

export const get = async (path, options) => (await provider(path)).get(path, options);
export const head = async (path, options) => (await provider(path)).head(path, options);
export const put = async (path, body, options) => (await provider(path)).put(path, body, options);
export const list = async (options = {}) => (await provider(options.prefix)).list(options);
export async function del(paths, options) {
  const all = Array.isArray(paths) ? paths : [paths];
  if (!all.length) return;
  if (all.some(media) && !all.every(media)) throw new Error('Mixed record and media deletion');
  return (await provider(all[0])).del(paths, options);
}
