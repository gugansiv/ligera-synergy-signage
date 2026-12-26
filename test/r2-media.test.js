import test from 'node:test';
import assert from 'node:assert/strict';
import { r2URL, r2Head, MAX_MEDIA, mediaLocation } from '../lib/r2-media.js';

const config = { account: 'a'.repeat(32), bucket: 'test-media', access: 'b'.repeat(32), secret: 'c'.repeat(64) };
const id = '11111111-1111-4111-a111-111111111111';
const path = 'media/' + id + '.mp4';
const mime = 'video/mp4';
const now = new Date('2026-12-26T00:00:00Z');

test('R2 upload signature binds object, size, MIME and create-only condition', () => {
  const url = new URL(r2URL('PUT', path, mime, 42, config, now));
  assert.equal(url.searchParams.get('X-Amz-Signature'),
    'f9a9a939fc0c6337a13114890f828bca84f3651fa72d5a4718a957b0a2d0d097');
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host;if-none-match');
  assert.ok(!url.href.includes(config.secret));
});

test('R2 playback supports studio and business assets with time-limited GET', () => {
  for (const key of [path, 'media/' + id + '/' + id + '.mp4']) {
    const url = new URL(r2URL('GET', key, mime, 0, config, now));
    assert.equal(url.pathname, '/test-media/' + key);
    assert.equal(url.searchParams.get('X-Amz-Expires'), '1800');
    assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'host');
  }
});

test('R2 refuses arbitrary objects, deletes, absent configuration and unsafe uploads', () => {
  for (const invalid of ['../' + path, path + '?x', 'security/admin.json', 'media/invalid.mp4']) {
    assert.equal(mediaLocation(invalid), null);
    assert.throws(() => r2URL('GET', invalid, mime, 0, config));
  }
  for (const size of [0, -1, 1.1, MAX_MEDIA + 1]) assert.throws(() => r2URL('PUT', path, mime, size, config));
  assert.throws(() => r2URL('DELETE', path, mime, 0, config));
  assert.throws(() => r2URL('GET', path, mime, 0, null));
  assert.throws(() => r2URL('PUT', path, 'image/jpeg', 42, config));
});

test('R2 registration checks private object metadata without downloading media', async () => {
  const inspect = (size, type = mime, status = 200) => r2Head(path, mime, async (url, options) => {
    assert.equal(options.method, 'HEAD');
    assert.equal(options.redirect, 'error');
    return new Response(null, { status, headers: { 'content-length': size, 'content-type': type } });
  }, config);
  assert.deepEqual(await inspect(42), { pathname: path, contentType: mime, size: 42 });
  for (const result of [[42, 'image/jpeg'], [0], [MAX_MEDIA + 1], [42, mime, 403]]) {
    await assert.rejects(inspect(...result), /metadata/);
  }
});
