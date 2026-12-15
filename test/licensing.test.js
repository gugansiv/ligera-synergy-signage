import test from 'node:test';
import assert from 'node:assert/strict';
import { empty } from '../lib/model.js';
import { allowance, applyCommand, licensed, pausedFeed, requireLicence } from '../lib/licensing.js';
import { claim, browserId } from '../lib/player-seat.js';

const owner = { role: 'owner' };
const admin = { global: true };
const add = (data, id) =>
  applyCommand(data, { action: 'screen', name: id, additionalScreens: 50 }, id, owner);
const grant = (data, additional, ctx = admin) =>
  applyCommand(data, { action: 'licence', additional }, null, ctx);

test('first screen free per business, including when a client sends a forged allowance', () => {
  const a = empty(),
    b = empty();
  add(a, 'front');
  assert.throws(() => add(a, 'back'), { status: 402 });
  grant(a, 1);
  add(a, 'back');
  assert.throws(() => add(a, 'third'), { status: 402 });
  add(b, 'other');
  assert.throws(() => add(b, 'second'), { status: 402 });
});

test('only a platform admin can set valid additional licences', () => {
  const a = empty();
  for (const ctx of [owner, { role: 'manager' }, { global: true, platformOnly: true }])
    assert.throws(() => grant(a, 1, ctx), { status: 403 });
  for (const value of [-1, 0.5, '1', true, 100000, null, Infinity]) {
    assert.throws(() => grant(a, value), { status: 400 });
    assert.equal(allowance({ ...a, additionalScreens: value }).limit, 1);
  }
});

test('existing excess screens pause without losing programmes and resume when a slot opens', () => {
  const a = empty();
  add(a, 'front');
  a.screens.push({ id: 'back', rules: [{ playlist: 'dd' }] });
  const saved = structuredClone(a.screens);
  assert.equal(allowance(a).paused, 1);
  assert.equal(licensed(a, 'front'), true);
  assert.throws(() => requireLicence(a, 'back'), { status: 402 });
  assert.throws(() => requireLicence(a, 'unknown'), { status: 402 });
  grant(a, 1);
  requireLicence(a, 'back');
  grant(a, 0);
  assert.deepEqual(a.screens, saved);
  assert.equal(licensed(a, 'back'), false);
  applyCommand(a, { action: 'remove', kind: 'screen', id: 'front' }, null, owner);
  requireLicence(a, 'back');
  assert.throws(() => add(a, 'next'), { status: 402 });
  const feed = pausedFeed();
  assert.ok(feed.paused && !feed.wifiKey && !feed.broadcast && !feed.items[0].url);
});

test('a copied link cannot claim a second browser, revocation allows a replacement', async () => {
  let stored, cookie;
  const res = { setHeader: (_, value) => (cookie = value.split(';')[0]) };
  const first = browserId({ headers: {} }, res);
  assert.equal(browserId({ headers: { cookie } }, res), first);
  const second = browserId({ headers: {} }, res);
  const read = async () => stored;
  const connect = (browser, pairVersion) =>
    claim(
      { id: 'screen', pairVersion },
      browser,
      read,
      read,
      async (_, data) => (stored = { data })
    );
  assert.equal(await connect(first, 1), true);
  assert.equal(await connect(first, 1), true);
  assert.equal(await connect(second, 1), false);
  assert.equal(await connect(second, 2), true);
  assert.equal(await connect(first, 1), false);
});

test('two simultaneous first connections cannot both win the same slot', async () => {
  let stored;
  const read = async () => stored;
  const save = async (_, data) => {
    if (stored) throw Error('precondition failed');
    stored = { data };
  };
  const join = (id) => claim({ id: 'front', pairVersion: 1 }, id, read, read, save);
  assert.deepEqual(await Promise.all([join('one'), join('two')]), [true, false]);
});
