import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { BlobPreconditionFailedError } from '@vercel/blob';
import { createRecordStore } from '../lib/record-store.js';
import { checkImport } from '../lib/storage.js';
import { importRecords } from '../lib/import-records.js';

test('PostgreSQL migration excludes media, preserves credentials and enforces version checks', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const schema = await readFile(new URL('../db/001-core.sql', import.meta.url), 'utf8');
  await db.exec(schema);
  const run = (sql, args) => db.query(sql, args);
  const store = createRecordStore(run);
  const admin = 'security/ligera-synergy-signage/platform-admin.json';
  const accounts = 'studio/accounts.json';
  const revoked = 'sessions/revoked/' + 'a'.repeat(64);
  const files = new Map([
    [accounts, '[]'],
    [admin, JSON.stringify({ hash: 'a'.repeat(32) + ':' + 'b'.repeat(64), version: 'c'.repeat(32) })],
    [revoked, 'revoked'],
  ]);
  const source = {
    list: async ({ cursor }) => cursor
      ? { blobs: [{ pathname: revoked }] }
      : { blobs: [admin, accounts, 'media/movie.mp4', 'security/other/admin.json']
            .map((pathname) => ({ pathname })), hasMore: true, cursor: 'next' },
    async get(path) {
      assert.ok(files.has(path));
      return { stream: files.get(path), statusCode: 200 };
    },
  };
  const migrate = (src) => db.transaction((tx) =>
    importRecords(src, (sql, args) => tx.query(sql, args)));
  await assert.rejects(checkImport(run), /incomplete/);
  await assert.rejects(migrate({ ...source, get: async (path) =>
    path === revoked ? null : source.get(path) }), /Incomplete source read/);
  assert.equal(await store.get(admin), null);
  await assert.rejects(checkImport(run), /incomplete/);
  assert.equal(await migrate(source), 3);
  await checkImport(run);
  await assert.rejects(migrate(source), /must be empty/);
  assert.equal((await store.get(admin)).stream, files.get(admin));
  assert.equal((await store.get(revoked)).stream, 'revoked');
  const first = await store.head(accounts);
  await assert.rejects(store.put(accounts, '[]'), BlobPreconditionFailedError);
  await store.put(accounts, '[{}]', { ifMatch: first.etag });
  await assert.rejects(store.put(accounts, '[]', { ifMatch: first.etag }), BlobPreconditionFailedError);
  await assert.rejects(store.del(accounts, { ifMatch: first.etag }), BlobPreconditionFailedError);
  const page = await store.list({ limit: 1 });
  assert.ok(page.hasMore);
  assert.equal((await store.list({ cursor: page.cursor })).blobs.length, 2);
  await run('UPDATE signage_records SET expires_at=now() WHERE pathname=$1', [revoked]);
  assert.equal(await store.get(revoked), null);
  await store.prune();
  await store.del(accounts);
  assert.equal(await store.get(accounts), null);
});

test('Postgres preview authenticates a migrated administrator and loads the CRM without Blob', async t => {
  const env = process.env;
  process.env = { VERCEL_ENV:'preview', SIGNAGE_RECORD_STORE:'postgres',
    DATABASE_URL:'postgres://localhost/test', SIGNAGE_SECRET:'test-only',
    SIGNAGE_PASSWORD:'old-environment-password' };
  const { database, closeDatabase } = await import('../lib/database.js');
  const { passwordKey } = await import('../lib/password.js');
  const { default: handler } = await import('../api/[route].js');
  const db = new PGlite();
  t.after(async () => { process.env = env; await closeDatabase(); await db.close(); });
  await db.exec(await readFile(new URL('../db/001-core.sql', import.meta.url), 'utf8'));
  database().query = (sql, args) => db.query(sql, args);
  async function request(route, password, token) {
    const res = { code:200, setHeader(){}, status(code){this.code=code;return this;},
      json(value){ this.data=value; } };
    await handler({ query:{route}, method:password?'POST':'GET', headers:{'x-access-token':token},
      body:{password} }, res);
    return res;
  }
  assert.equal((await request('health')).code,503);
  const salt='d'.repeat(32), password='test-migrated-password';
  const hash=salt+':'+(await passwordKey(password,salt)).toString('hex');
  const fixture = {
    'security/ligera-synergy-signage/platform-admin.json':{hash,version:'e'.repeat(32)},
    'studio/accounts.json':[],
    'studio/workspace.json':{screens:[],assets:[{path:'media/old.mp4'}],playlists:[]}
  };
  await db.transaction(tx => importRecords({
    list:async()=>({blobs:Object.keys(fixture).map(pathname=>({pathname}))}),
    get:async path=>({statusCode:200,stream:JSON.stringify(fixture[path])})
  },(sql,args)=>tx.query(sql,args)));
  assert.equal((await request('health')).data.recordsReady,true);
  assert.equal((await request('admin-session',process.env.SIGNAGE_PASSWORD)).code,401);
  const login=await request('admin-session',password);
  assert.equal(login.code,200);
  const crm=await request('crm-dashboard',null,login.data.token);
  assert.equal(crm.code,200);
  assert.equal(crm.data.studios[0].assets,1);
});
