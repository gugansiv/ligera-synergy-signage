import { browserId, matches } from './player-seat.js';
import { requireLicence } from './licensing.js';
import { fail } from './model.js';
import { challenge, normalizeCode, validateChallenge, validateTicket } from './kiosk.js';
import { device } from './auth.js';
import { requireAccess, playerStudio, workspacePath } from './studios.js';

function description(value) {
  if (
    typeof value !== 'string' ||
    value.length > 12000 ||
    !value.startsWith('v=0') ||
    !/^m=application /m.test(value) ||
    /^m=(audio|video) /m.test(value)
  )
    fail('Invalid transfer handshake.');
  return value;
}

// Signalling only. Neither media nor device credentials are written to this record.
export async function localLink(req, res, { read, put, authorize, active, limit, prepare }) {
  const { action, screen, code, ticket, sdp } = req.body;
  let studio;
  if (screen) {
    studio = playerStudio(screen);
    const workspace = await read(workspacePath(studio));
    const target = workspace?.data.screens.find((s) => s.id === screen);
    device(req, target);
    requireLicence(workspace.data, screen);
    const status = (await read('status/' + screen + '.json'))?.data;
    if (
      !status?.browser ||
      status.version !== target.pairVersion ||
      !matches(status, target, browserId(req, res))
    )
      fail('Connect this player to Studio first.', 402);
  } else {
    if (action !== 'wifi-offer' && action !== 'wifi-answer') fail('Use a paired screen.', 403);
    await prepare(req, res);
    const ctx = await authorize(req);
    requireAccess(ctx, 'screens');
    requireAccess(ctx, 'media');
    studio = ctx.studio;
  }
  await active(studio);
  const path = (key) => 'local-link/' + key + '.json';
  const options = { access: 'private', contentType: 'application/json', ttlDays: 1 };
  if (action === 'wifi-start') {
    await limit(req, res, 'pairing');
    const next = challenge();
    await put(
      path(next.code),
      JSON.stringify({ ...next.record, studio, screen, offer: description(sdp) }),
      { ...options, allowOverwrite: false }
    );
    return { code: next.code, ticket: next.ticket };
  }
  if (action === 'wifi-offer' || action === 'wifi-answer') await limit(req, res, 'pairing');
  const key = path(normalizeCode(code));
  const stored = await read(key);
  const record = stored?.data;
  validateChallenge(record);
  if (record.studio !== studio) fail('Use a display from this business.', 403);
  if (action === 'wifi-poll') {
    validateTicket(record, ticket);
    if (record.screen !== screen) fail('Wrong display.', 403);
    return { answer: record.answer || null };
  }
  requireLicence((await read(workspacePath(studio)))?.data || { screens: [] }, record.screen);
  if (record.answer) fail('This transfer code has already been used.', 409);
  if (action === 'wifi-offer') return { offer: record.offer };
  if (action !== 'wifi-answer') fail('Unknown transfer action.');
  await put(key, JSON.stringify({ ...record, answer: description(sdp) }), {
    ...options,
    allowOverwrite: true,
    ifMatch: stored.etag,
  });
  return { saved: true };
}
