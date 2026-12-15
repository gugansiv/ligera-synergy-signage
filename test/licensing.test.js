import test from 'node:test';
import assert from 'node:assert/strict';
import { empty } from '../lib/model.js';
import { allowance, applyCommand, licensed, pausedFeed, requireLicence } from '../lib/licensing.js';
import { claim, browserId } from '../lib/player-seat.js';

const owner = { role: 'owner' };
const admin = { global: true };
const add = (data, id) =>
  applyCommand(data, { action: 'screen', name: id, additionalScreens: 50 }, id, owner);
import { publicScreen, requests, ticketId } from '../lib/licensing.js';
import { screenTicket, support } from '../lib/support.js';
import { randomUUID } from 'node:crypto';
const decide = (a, id, decision, ctx = admin, verified = true) =>
  applyCommand(a, { action: 'licence', decision, id, paymentVerified: verified }, null, ctx);
const redeem = (a, id, key, now) =>
  applyCommand(a, { action: 'activateScreen', id, key }, null, owner, now);
function example() {
  const a = empty();
  add(a, 'first');
  add(a, 'second');
  add(a, 'third');
  return a;
}
test('one free screen per workspace, no numerical preapprovals or self approval', () => {
  const a = example();
  a.additionalScreens = 99;
  assert.equal(licensed(a, 'first'), true);
  assert.equal(licensed(example(), 'first'), true);
  assert.equal(allowance(a).paused, 2);
  assert.equal(requests(a).length, 2);
  for (const ctx of [owner, { role: 'manager' }, { global: true, platformOnly: true }]) {
    for (const action of ['approve', 'issue'])
      assert.throws(() => decide(a, 'second', action, ctx), { status: 403 });
  }
  for (const action of ['approve', 'issue'])
    assert.throws(() => decide(a, 'second', action, admin, false));
  assert.throws(() => requireLicence(a, 'second'), { status: 402 });
  assert.throws(() => requireLicence(a, 'missing'), { status: 402 });
  decide(a, 'third', 'approve');
  requireLicence(a, 'third');
  assert.equal(licensed(a, 'second'), false);
  assert.equal(allowance(a).additional, 1);
  decide(a, 'third', 'revoke');
  assert.equal(licensed(a, 'third'), false);
  assert.throws(() => decide(a, 'third', 'approve'));
  applyCommand(a, { action: 'requestScreen', id: 'third' }, null, owner);
  assert.equal(licensed(a, 'third'), false);
  decide(a, 'third', 'reject');
  assert.equal(licensed(a, 'third'), false);
});
test('one-time key is hidden, bound to one screen, replaced, expiring and invalid after use', () => {
  const a = example();
  const first = decide(a, 'third', 'issue');
  const second = decide(a, 'third', 'issue');
  assert.ok(!JSON.stringify(a).includes(second.key));
  assert.ok(!JSON.stringify(a.screens.map(publicScreen)).includes('digest'));
  assert.equal(licensed(a, 'third'), false);
  assert.throws(() => redeem(a, 'third', first.key));
  assert.throws(() => redeem(a, 'second', second.key));
  assert.throws(() => redeem(a, 'third', second.key, second.expires));
  assert.throws(
    () =>
      applyCommand(a, { action: 'activateScreen', id: 'third', key: second.key }, null, {
        permissions: [],
      }),
    { status: 403 }
  );
  redeem(a, 'third', second.key);
  assert.throws(() => redeem(a, 'third', second.key));
  requireLicence(a, 'third');
});
test('legacy excess stays paused after deletion and retains schedule', () => {
  const a = {
    ...empty(),
    additionalScreens: 8,
    screens: [{ id: 'first' }, { id: 'second', rules: [{ playlist: 'dd' }] }],
  };
  assert.equal(licensed(a, 'second'), false);
  applyCommand(a, { action: 'remove', kind: 'screen', id: 'first' }, null, owner);
  assert.equal(licensed(a, 'second'), false);
  assert.deepEqual(a.screens[0].rules, [{ playlist: 'dd' }]);
  const feed = pausedFeed();
  assert.ok(feed.paused && !feed.wifiKey && !feed.broadcast && !feed.items[0].url);
});
test('payment link is admin-only, HTTPS, scoped to current request, and never a playback grant', async () => {
  const a = example();
  const ctx = { ...owner, studio: 'cafe', business: 'Demo', author: 'Owner' };
  const platform = { ...ctx, global: true, author: 'Platform support' };
  const sc = a.screens[1];
  const id = ticketId(sc);
  let ticket;
  const store = {
    head: async () => ({ etag: 'etag' }),
    put: async (path, body, opt) => {
      if (ticket && !opt.allowOverwrite) throw Error('exists');
      ticket = body;
    },
    get: async (path) => ({ stream: path.startsWith('support/') ? ticket : JSON.stringify(a) }),
  };
  await screenTicket(ctx, sc, store);
  await screenTicket(ctx, sc, store);
  const update = {
    action: 'update',
    id,
    requestId: randomUUID(),
    status: 'In progress',
    message: 'Pay here',
    paymentUrl: 'https://pay.example/test',
  };
  const send = (cmd, user) => support({ method: 'POST', query: {}, body: cmd }, user, store);
  await assert.rejects(send(update, ctx), { status: 403 });
  await assert.rejects(send({ ...update, paymentUrl: 'javascript:alert(1)' }, platform));
  await assert.rejects(send({ ...update, paymentUrl: 'https://user:pass@pay.example' }, platform));
  await send(update, platform);
  assert.equal(JSON.parse(ticket).messages[1].paymentUrl, update.paymentUrl);
  await send(
    { action: 'reply', id, requestId: randomUUID(), message: 'paid', paymentVerified: true },
    ctx
  );
  await send({ action: 'update', id, requestId: randomUUID(), status: 'Resolved' }, platform);
  assert.equal(licensed(a, 'second'), false);
  decide(a, 'second', 'approve');
  await assert.rejects(send({ ...update, requestId: randomUUID() }, platform), { status: 409 });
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
