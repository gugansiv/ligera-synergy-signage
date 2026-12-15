import test from 'node:test';
import assert from 'node:assert/strict';
import { BlobNotFoundError } from '@vercel/blob';
import { readForUpdate, writeSnapshot } from '../lib/workspace-store.js';
import { update } from '../lib/model.js';
import { publishSchedule } from '../src/publish-schedule.js';

const workspace = () => ({
  studio: 'one',
  version: 'W/"download"',
  playlists: [{ id: 'dd', items: [] }],
  screens: [{ id: 'hhh', playlist: null, rules: [], group: 'shop' }],
});
const draft = { action: 'program', id: 'hhh', playlist: 'dd', rules: [] };
const conflict = () =>
  Object.assign(Error('Workspace changed. Refresh and retry.'), { status: 409 });
const file = () => ({ stream: JSON.stringify(workspace()), blob: { etag: 'W/"download"' } });
const missing = async () => {
  throw new BlobNotFoundError();
};

test('publishing dd to hhh uses the storage tag, not the weak private download tag', async () => {
  const calls = [];
  const snapshot = await readForUpdate('workspace', {
    head: async () => {
      calls.push('head');
      return { etag: 'store-v1' };
    },
    get: async (_, opts) => {
      calls.push('get');
      assert.equal(opts.useCache, false);
      return file();
    },
  });
  assert.deepEqual(calls, ['head', 'get']);
  assert.equal(snapshot.etag, workspace().version);
  update(snapshot.data, draft, 'unused');
  await writeSnapshot('workspace', snapshot.data, snapshot, async (_, content, opts) => {
    assert.equal(opts.ifMatch, 'store-v1');
    assert.equal(opts.allowOverwrite, true);
    assert.equal(JSON.parse(content).screens[0].playlist, 'dd');
  });
});
test('a concurrent creation or deletion cannot become an unconditional overwrite', async () => {
  await assert.rejects(readForUpdate('w', { head: missing, get: file }), { status: 409 });
  await assert.rejects(
    readForUpdate('w', { head: async () => ({ etag: 'v1' }), get: async () => null }),
    { status: 409 }
  );
  const empty = await readForUpdate('w', { head: missing, get: async () => null });
  await writeSnapshot('w', {}, empty, async (_, body, opts) => {
    assert.equal(opts.allowOverwrite, false);
    assert.ok(!('ifMatch' in opts));
  });
});
test('a missing write tag fails closed and racing writes still fail', async () => {
  await assert.rejects(readForUpdate('w', { head: async () => ({}), get: file }), { status: 503 });
  const snapshot = await readForUpdate('w', { head: async () => ({ etag: 'v1' }), get: file });
  await assert.rejects(
    writeSnapshot('w', {}, snapshot, async (_, body, opts) => {
      if (opts.ifMatch !== 'v2') throw conflict();
    }),
    { status: 409 }
  );
});
test('retry an unrelated change once and keep the original schedule draft', async () => {
  const latest = workspace();
  latest.version = 'v2';
  latest.screens[0].lastSeen = 123;
  const writes = [];
  await publishSchedule(
    async (path, cmd) => {
      if (!cmd) return latest;
      writes.push(cmd);
      if (writes.length === 1) throw conflict();
    },
    workspace(),
    draft
  );
  assert.deepEqual(writes, [
    { ...draft, version: workspace().version },
    { ...draft, version: 'v2' },
  ]);
});
test('concurrent schedule, playlist, group or workspace edits require review', async () => {
  for (const change of [
    (s) => (s.screens[0].playlist = 'dd'),
    (s) => s.playlists[0].items.push({ asset: 'new' }),
    (s) => s.screens.push({ id: 'other', group: 'shop' }),
    (s) => (s.studio = 'another'),
  ]) {
    let writes = 0,
      reviews = 0;
    const latest = workspace();
    change(latest);
    await assert.rejects(
      publishSchedule(
        async (path, cmd) => {
          if (!cmd) return latest;
          writes++;
          throw conflict();
        },
        workspace(),
        { ...draft, group: 'shop' },
        () => reviews++
      ),
      /draft is still open/
    );
    assert.equal(reviews, 1);
    assert.equal(writes, 1);
  }
});
test('no endless retries and no retry for a permissions error', async () => {
  for (const status of [409, 403]) {
    let writes = 0;
    await assert.rejects(
      publishSchedule(
        async (_, cmd) => {
          if (!cmd) return workspace();
          writes++;
          throw Object.assign(Error('failed'), { status });
        },
        workspace(),
        draft
      )
    );
    assert.equal(writes, status === 409 ? 2 : 1);
  }
});
