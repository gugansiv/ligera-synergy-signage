import * as blob from '@vercel/blob';
import { readFile } from 'node:fs/promises';
import { database, closeDatabase } from '../lib/database.js';
import { importRecords } from '../lib/import-records.js';

if (!process.env.BLOB_READ_WRITE_TOKEN || !process.env.DATABASE_URL)
  throw new Error('Set the private BLOB_READ_WRITE_TOKEN and destination DATABASE_URL');
if (process.argv[2] !== '--writes-paused')
  throw new Error('Pause legacy writes, then run with --writes-paused');
const schema = await readFile(new URL('../db/001-core.sql', import.meta.url), 'utf8');
const client = await database().connect();
try {
  await client.query('BEGIN');
  await client.query(schema);
  const count = await importRecords(blob, client.query.bind(client));
  await client.query('COMMIT');
  console.log('Imported and verified %d records. Media skipped.', count);
} catch (error) {
  await client.query('ROLLBACK');
  // Avoid disclosing data or token-bearing URLs in logs.
  console.error('Import rolled back.', error.code ?? error.name);
  process.exitCode = 1;
} finally {
  client.release();
  await closeDatabase();
}
