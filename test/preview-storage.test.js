import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/[route].js';

test('a disconnected preview explains the problem before login or a storage write', async t => {
  const original = process.env;
  process.env = { ...original, VERCEL_ENV: 'preview', BLOB_READ_WRITE_TOKEN: '' };
  t.after(() => { process.env = original; });
  for (const route of ['health', 'admin-device', 'admin-session', 'session', 'register', 'workspace']) {
    const res = {
      code: 200, setHeader() {},
      status(code) { this.code = code; return this; },
      json(payload) { this.payload = payload; },
    };
    const method = route === 'health' ? 'GET' : 'POST';
    await handler({ method, query:{ route }, headers:{}, body:{ action:'status' } }, res);
    if (route === 'health') {
      assert.equal(res.code, 200);
      assert.equal(res.payload.storageConfigured, false);
    } else {
      assert.equal(res.code, 503);
      assert.equal(res.payload.code, 'PREVIEW_STORAGE_MISSING');
    }
  }
});
