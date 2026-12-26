import { randomBytes } from 'node:crypto';
import { BlobError, BlobPreconditionFailedError, get, head, put } from './storage.js';
import { admin, checkPassword, session, sessionIdentity } from './auth.js';
import { checkAdministratorCode } from './admin-mfa.js';
import { passwordKey } from './password.js';
import { fail } from './model.js';

// The café and Ligera deployments share a store. Keep this credential outside
// business workspaces and scope it to the Ligera Synergy project.
const path = 'security/ligera-synergy-signage/platform-admin.json';
export const identity = (record) => (record ? 'admin_' + record.version : 'admin');

export async function load(read) {
  const blob = await read(path, { access: 'private', useCache: false });
  if (!blob) return null;
  const data = await new Response(blob.stream).json();
  if (
    typeof data?.hash !== 'string' ||
    !/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(data.hash) ||
    typeof data.version !== 'string' ||
    !/^[0-9a-f]{32}$/.test(data.version)
  )
    fail('Cannot verify administrator credentials.', 503);
  return { hash: data.hash, version: data.version };
}

export async function administratorLogin(password, code, read = get) {
  const record = await load(read);
  if (!(await checkPassword(password, record?.hash)) || !checkAdministratorCode(code))
    fail('Incorrect sign-in details.', 401);
  return session(Date.now(), identity(record));
}

export async function currentAdministrator(req, read = get) {
  const role = sessionIdentity(req);
  if (!role.startsWith('admin')) fail('Platform administrator access required.', 403);
  const record = await load(read);
  if (role !== identity(record)) fail('Administrator password changed. Sign in again.', 401);
  return record;
}

export async function changeAdministratorPassword(req, store = { get, head, put }) {
  if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
  const { currentPassword, newPassword, confirmPassword, code } = req.body;
  if (typeof newPassword !== 'string' || newPassword.trim().length < 15 || newPassword.length > 256)
    fail('Choose a password of 15 to 256 characters.');
  if (newPassword !== confirmPassword) fail('The new passwords do not match.');
  if (newPassword === currentPassword) fail('Choose a different password.');
  const record = await currentAdministrator(req, store.get);
  if (!(await checkPassword(currentPassword, record?.hash)) || !checkAdministratorCode(code))
    fail('Check your current password and any required authenticator code.', 403);

  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + (await passwordKey(newPassword, salt)).toString('hex');
  const version = randomBytes(16).toString('hex');
  // Private GET may return a weak ETag. Obtain the write tag and ensure
  // the snapshot has not changed while the new password was derived.
  let writeTag;
  if (record) {
    writeTag = (await store.head(path)).etag;
    if (!writeTag) fail('Cannot verify the saved password version.', 503);
    if ((await load(store.get))?.version !== record.version)
      fail('Password changed in another session. Sign in again.', 409);
  }
  try {
    await store.put(path, JSON.stringify({ hash, version }), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: !!record,
      ...(record ? { ifMatch: writeTag } : {}),
    });
  } catch (error) {
    if (
      error instanceof BlobPreconditionFailedError ||
      (error instanceof BlobError && /already exists/i.test(error.message))
    )
      fail('Password changed in another session. Sign in again.', 409);
    throw error;
  }
  return { changed: true };
}
