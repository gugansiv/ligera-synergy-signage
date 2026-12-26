import { readForUpdate } from '../lib/workspace-store.js';
import { requireLicence } from '../lib/licensing.js';
import { localLink } from '../lib/local-link.js';
import { sendError } from '../lib/operations.js';
import { prepareBrowserSession } from '../lib/browser-session.js';
import { limitPublicRequest } from '../lib/rate-limit.js';
import { get, put, BlobPreconditionFailedError } from '../lib/storage.js';
import { requireAccess, workspacePath, home } from '../lib/studios.js';
import { authorize, authorizePlayerStudio } from '../lib/accounts.js';
import { screenKey } from '../lib/auth.js';
import { challenge, normalizeCode, validateChallenge, validateTicket } from '../lib/kiosk.js';
import { fail } from '../lib/model.js';

const options = { access: 'private', contentType: 'application/json', ttlDays: 1 };
const path = (code) => 'pairing/' + code + '.json';
async function read(name) {
  const blob = await get(name, { access: 'private', useCache: false });
  return blob && { data: await new Response(blob.stream).json(), etag: blob.blob.etag };
}
export default async function kiosk(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') fail('Use POST.', 405);
    const { action, code, ticket, screen } = req.body || {};
    if (typeof action === 'string' && action.startsWith('wifi-'))
      return res.json(
        await localLink(req, res, {
          read,
          put,
          authorize,
          active: authorizePlayerStudio,
          limit: limitPublicRequest,
          prepare: prepareBrowserSession,
        })
      );
    if (action === 'start') {
      await limitPublicRequest(req, res, 'pairing');
      const next = challenge();
      await put(path(next.code), JSON.stringify(next.record), {
        ...options,
        allowOverwrite: false,
      });
      return res.json({ code: next.code, ticket: next.ticket, expires: next.expires });
    }
    let ctx;
    if (action === 'approve' || action === 'check') {
      await prepareBrowserSession(req, res);
      ctx = await authorize(req);
      requireAccess(ctx, 'screens');
    } else if (action !== 'poll') fail('Unknown pairing action.');
    const name = path(normalizeCode(code));
    const stored = action === 'approve' ? await readForUpdate(name) : await read(name);
    validateChallenge(stored?.data);
    const record = stored.data;
    if (action === 'check') {
      if (record.screen) fail('This code has already been used. Use a new TV code.', 409);
      return res.json({ available: true });
    }
    if (action === 'poll') {
      validateTicket(record, ticket);
      if (!record.screen) return res.json({ status: 'waiting' });
    }
    await authorizePlayerStudio(ctx?.studio || record.studio || home);
    const workspace = await read(workspacePath(ctx?.studio || record.studio || home));
    const id = action === 'approve' ? screen : record.screen;
    const target = workspace?.data.screens.find((s) => s.id === id);
    if (!target) fail('Register the screen in Studio first.', 404);
    requireLicence(workspace.data, id);
    if (action === 'approve') {
      if (record.screen && record.screen !== id)
        fail('Another screen already used this code.', 409);
      if (!record.screen)
        await put(
          name,
          JSON.stringify({
            ...record,
            studio: ctx.studio,
            screen: id,
            version: target.pairVersion,
          }),
          { ...options, ifMatch: stored.writeTag, allowOverwrite: true }
        );
      return res.json({ status: 'approved' });
    }
    if (record.version !== target.pairVersion) fail('Pairing revoked. Request a fresh code.', 410);
    return res.json({ status: 'paired', id: target.id, key: screenKey(target) });
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError)
      return res.status(409).json({ error: 'Pairing changed. Check the TV and try again.' });
    return sendError(res, e, 'Pairing service is temporarily unavailable.', 503);
  }
}
