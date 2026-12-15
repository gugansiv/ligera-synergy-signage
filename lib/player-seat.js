import { createHash, randomUUID } from 'node:crypto';
import { readForUpdate, writeSnapshot } from './workspace-store.js';

// The player URL is transferable. Bind each pairing version to its first
// browser, including older players that only send a screen key.
export function browserId(req, res) {
  const cookie = /(?:^|;\s*)ligeraPlayer=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie || '');
  const id = cookie?.[1] || randomUUID();
  res.setHeader(
    'Set-Cookie',
    'ligeraPlayer=' + id + '; Path=/api; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict'
  );
  return createHash('sha256').update(id).digest('hex');
}

export function matches(status, sc, browser) {
  if (!status?.browser) return true;
  return (
    status.version < sc.pairVersion ||
    (status.version === sc.pairVersion && status.browser === browser)
  );
}

export async function claim(sc, browser, read, load = readForUpdate, save = writeSnapshot) {
  const key = 'status/' + sc.id + '.json';
  const last = (await read(key))?.data;
  if (!matches(last, sc, browser)) return false;
  if (last?.browser && last.version === sc.pairVersion && Date.now() - last.time < 240000)
    return true;

  // Recheck under the same conditional write used by workspace edits.
  const snapshot = await load(key);
  if (!matches(snapshot?.data, sc, browser)) return false;
  try {
    await save(key, { time: Date.now(), browser, version: sc.pairVersion }, snapshot);
    return true;
  } catch (error) {
    if (!/precondition|already exists|already_exists/i.test(error.name + ' ' + error.message))
      throw error;
    const winner = (await read(key))?.data;
    return winner?.browser === browser && winner.version === sc.pairVersion;
  }
}
