import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, update } from '../lib/model.js';
import { eligible, estimatedCost, activeBroadcast } from '../lib/playback.js';
function fixture() {
  const state = empty();
  update(state, { action: 'notice', name: 'Offer', text: 'Winter' }, 'asset');
  update(state, { action: 'screen', name: 'Front' }, 'front');
  return state;
}
const rule = {
  from: '2026-12-16',
  until: '2026-12-24',
  start: '07:00',
  end: '11:00',
  screen: 'front',
  days: [1, 2, 3, 4, 5],
};
const command = (r) => ({
  action: 'playlist',
  name: 'Morning',
  items: [{ asset: 'asset', seconds: 10, rule: r }],
});
test('playlist slots respect London hours, screen, weekdays and the asset validity limit', () => {
  const state = fixture();
  update(state, command(rule), 'p');
  const [slot] = state.playlists[0].items;
  const plays = (time, screen = 'front') => eligible(slot, screen, new Date(time + 'Z'));
  assert.ok(plays('2026-12-16T07:00'));
  assert.ok(plays('2026-12-24T10:59'));
  assert.equal(plays('2026-12-19T08:00'), false);
  assert.equal(plays('2026-12-16T11:00'), false);
  assert.equal(plays('2026-12-25T07:00'), false);
  assert.equal(plays('2026-12-16T07:00', 'window'), false);
  assert.equal(
    eligible({ ...slot, until: '2026-12-15' }, 'front', new Date('2026-12-16T08:00Z')),
    false
  );
});
test('London summer time and overnight validity are calculated from the start day', () => {
  const item = { rule: { start: '22:00', end: '02:00', days: [1], until: '2026-07-06' } };
  assert.ok(eligible(item, 'front', new Date('2026-07-06T21:00Z')));
  assert.ok(eligible(item, 'front', new Date('2026-07-07T00:59Z')));
  assert.equal(eligible(item, 'front', new Date('2026-07-07T01:00Z')), false);
});
test('malformed rules and outside screens cannot be published', () => {
  for (const changes of [
    { from: '2026-02-30' },
    { start: '27:10' },
    { days: [8] },
    { screen: 'external' },
    { until: '2025-01-01' },
  ])
    assert.throws(() => update(fixture(), command({ ...rule, ...changes }), 'p'));
});
test('layout publishing retains rules and the selected loop setting', () => {
  const state = fixture();
  update(state, { ...command(rule), loop: false }, 'p');
  update(
    state,
    {
      ...command(rule),
      id: 'p',
      display: {
        layout: '2c',
        side: 'asset',
        ticker: 'Hello',
        fit: 'cover',
        rotate: 0,
        fade: true,
        sound: true,
      },
    },
    'q'
  );
  const p = state.playlists[0];
  assert.equal(p.loop, false);
  assert.ok(p.display.fade && p.display.sound);
  assert.deepEqual(p.items[0].rule, rule);
});
const announcement = {
  action: 'broadcast',
  minutes: 5,
  kind: 'Information',
  message: 'Test only',
  targets: ['front'],
};
test('broadcast targeting, expiry, cancellation and audit events', () => {
  const state = fixture();
  update(state, announcement, 'alert');
  const ends = state.broadcast.ends;
  assert.equal(activeBroadcast(state, 'another'), null);
  assert.equal(activeBroadcast(state, 'front', ends - 1).message, 'Test only');
  assert.equal(activeBroadcast(state, 'front', ends), null);
  assert.throws(() => update(state, announcement, 'new'), { status: 409 });
  assert.throws(() => update(state, { action: 'cancelBroadcast', id: 'old' }), { status: 409 });
  update(state, { action: 'cancelBroadcast', id: 'alert' });
  assert.equal(activeBroadcast(state, 'front'), null);
  assert.ok(state.broadcastLog[0].cancelled);
});
test('invalid broadcasts cannot target other businesses or run indefinitely', () => {
  for (const changes of [
    { targets: ['other'] },
    { message: ' ' },
    { minutes: 0 },
    { kind: 'fake' },
    { targets: [] },
  ])
    assert.throws(() => update(fixture(), { ...announcement, ...changes }, 'a'));
});
test('estimated monthly licence cost gives the first screen free', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(estimatedCost), [0, 0, 2, 4, 18]);
});
