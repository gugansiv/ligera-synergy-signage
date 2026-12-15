import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fail, update } from './model.js';
import { may } from './access.js';

// Legacy workspaces have no per-screen records. Only the original first
// screen is free. A previous numerical allowance cannot approve a new TV.
export function ticketId(sc) {
  if (sc.approval?.ticketId) return sc.approval.ticketId;
  const h = createHash('sha256')
    .update('legacy-licence:' + sc.id)
    .digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '4' + h.slice(13, 16),
    'a' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-');
}
function status(sc, index, now = Date.now()) {
  if (!sc.approval) return index === 0 ? 'free' : 'pending';
  if (sc.approval.status === 'issued' && !(sc.approval.expires > now)) return 'expired';
  return sc.approval.status;
}
const active = (value) => value === 'free' || value === 'approved';
export function publicScreen({ approval, ...sc }, index) {
  const licenceStatus = status({ approval }, index);
  return {
    ...sc,
    licenceStatus,
    licensed: active(licenceStatus),
    keyExpires: licenceStatus === 'issued' ? approval.expires : undefined,
  };
}
export function requests(data) {
  return data.screens
    .map(publicScreen)
    .filter((sc) => ['pending', 'expired', 'issued'].includes(sc.licenceStatus))
    .map(({ name, location, licenceStatus }) => ({ name, location, licenceStatus }));
}
export function allowance(data) {
  const states = data.screens.map((sc, i) => status(sc, i));
  const additional = states.filter((s) => s === 'approved').length;
  return {
    additional,
    limit: 1 + additional,
    paused: states.filter((s) => !active(s)).length,
    freeAvailable: !states.includes('free'),
  };
}
export function licensed(data, id) {
  const index = data.screens.findIndex((sc) => sc.id === id);
  return index >= 0 && active(status(data.screens[index], index));
}
export function requireLicence(data, id) {
  if (!licensed(data, id))
    fail('Screen paused. Platform approval or a valid licence key is required.', 402);
}

const digest = (id, key) =>
  createHash('sha256')
    .update(id + '|' + key)
    .digest('hex');
function decide(data, cmd, ctx, now) {
  const { action, id } = cmd;
  if (ctx.platformOnly || !may(ctx, 'screens')) fail('Screen management permission required.', 403);
  if (action === 'licence' && ctx.global !== true) fail('Platform administrator required.', 403);
  const sc = data.screens.find((s) => s.id === id);
  if (!sc) fail('Screen not found.', 404);
  const current = status(sc, data.screens.indexOf(sc), now);
  if (current === 'free') fail('The first screen is free.', 409);
  const set = (value, extra = {}) => {
    sc.approval = {
      ticketId: value === 'pending' ? randomUUID() : ticketId(sc),
      status: value,
      changed: now,
      ...extra,
    };
  };
  if (action === 'activateScreen') {
    const key = typeof cmd.key === 'string' ? cmd.key.replace(/[\s-]/g, '').toUpperCase() : '';
    if (
      current !== 'issued' ||
      !/^[A-F0-9]{32}$/.test(key) ||
      digest(id, key) !== sc.approval.digest
    )
      fail('Invalid, expired or used key. Check the screen and key or contact Support.');
    set('approved', { method: 'key', paymentVerifiedAt: sc.approval.paymentVerifiedAt });
    return;
  }
  if (action === 'requestScreen') {
    if (!['rejected', 'revoked'].includes(current))
      fail('This screen already has a request or licence.', 409);
    set('pending');
    return { pending: true };
  }
  if (cmd.decision === 'revoke' && current === 'approved') {
    set('revoked');
    return;
  }
  if (!['pending', 'expired', 'issued'].includes(current))
    fail('No open request for this screen.', 409);
  if (['approve', 'issue'].includes(cmd.decision) && cmd.paymentVerified !== true)
    fail('Verify receipt of payment before approving or issuing a key.');
  if (cmd.decision === 'approve') set('approved', { method: 'admin', paymentVerifiedAt: now });
  else if (cmd.decision === 'reject') set('rejected');
  else if (cmd.decision === 'issue') {
    const key = randomBytes(16).toString('hex').toUpperCase();
    set('issued', { paymentVerifiedAt: now, digest: digest(id, key), expires: now + 7 * 86400000 });
    return { key: key.match(/.{4}/g).join('-'), expires: sc.approval.expires };
  } else fail('Choose a licence decision.');
}

export function applyCommand(data, cmd, id, ctx, now = Date.now()) {
  if (['licence', 'activateScreen', 'requestScreen'].includes(cmd.action))
    return decide(data, cmd, ctx, now);
  if (cmd.action === 'screen' || (cmd.action === 'remove' && cmd.kind === 'screen')) {
    // Pin legacy states before changing order so deletion cannot activate a pending display.
    data.screens.forEach((sc, i) => {
      sc.approval ??= { status: status(sc, i) };
    });
    delete data.additionalScreens;
  }
  if (cmd.action === 'screen') {
    const free = allowance(data).freeAvailable;
    update(data, cmd, id);
    data.screens.at(-1).approval = {
      ticketId: randomUUID(),
      status: free ? 'free' : 'pending',
      changed: now,
    };
    return { pending: !free };
  }
  update(data, cmd, id);
}
// A network error would make offline-capable players continue their saved loop.
export function pausedFeed(message = 'Screen paused. An additional screen licence is required.') {
  return {
    paused: message,
    revision: 'paused-' + message,
    items: [{ mime: 'text/plain', text: message, seconds: 60 }],
    adverts: [],
    display: {},
    regions: {},
  };
}
