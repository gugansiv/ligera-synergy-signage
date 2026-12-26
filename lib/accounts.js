import { verifiedBrowser } from './browser-session.js';
import { administratorLogin } from './admin-password.js';
import { businessRecord, ensureActive, manageBusiness } from './crm.js';
import { confirmPurge, eraseBusinessFiles, remainingAccounts } from './purge.js';
import { BlobNotFoundError, get, head, put, list, del } from './storage.js';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { passwordKey as key } from './password.js';
import { admin, session } from './auth.js';
import { fail } from './model.js';
import { resolveStudio, home, homeName } from './studios.js';
import { allAccess } from './access.js';
function permissions(values) {
  if (!Array.isArray(values) || values.some((v) => !allAccess.includes(v)))
    fail('Select supported account permissions.');
  return [...new Set(values)];
}
const path = 'studio/accounts.json';
async function read(forWrite = false, storage = { get, head }) {
  // Fetch metadata first so the conditional write is tied to a version
  // observed before reading the body. Private GETs can return weak HTTP tags.
  let writeTag = null;
  if (forWrite) {
    try {
      writeTag = (await storage.head(path)).etag;
      if (!writeTag) fail('Storage version unavailable. Please retry.', 503);
    } catch (e) {
      if (!(e instanceof BlobNotFoundError)) throw e;
    }
  }
  const blob = await storage.get(path, { access: 'private', useCache: false });
  if (forWrite && Boolean(blob) !== Boolean(writeTag))
    fail('Directory changed during loading. Reopen the record.', 409);
  return blob
    ? { users: await new Response(blob.stream).json(), etag: blob.blob.etag, writeTag }
    : { users: [], etag: null, writeTag: null };
}
const credential = (u) => 'member_' + u.id + '_' + u.version;
export async function authorize(req, withAuthor = false) {
  const role = admin(req);
  const requested = req.headers['x-studio'];

  const { users } = await read();
  const ctx = resolveStudio(users, role, requested);
  if (withAuthor)
    ctx.author = ctx.global
      ? 'Platform support'
      : users.find((u) => credential(u) === role).username;
  return ctx;
}
export async function login({ username, password, code }, readAdmin = get) {
  if (!username) return administratorLogin(password, code, readAdmin);
  if (typeof username === 'string' && typeof password === 'string' && password.length <= 256) {
    const { users } = await read();
    const user = users.find((u) => u.username === username.trim().toLowerCase());
    const hash = await key(password, user?.salt || 'studio-fallback-salt');
    if (user?.enabled && timingSafeEqual(hash, Buffer.from(user.hash, 'hex'))) {
      ensureActive(users, user.studio || home);
      return session(Date.now(), credential(user));
    }
  }
  fail('Incorrect sign-in details.', 401);
}
function uniqueUsername(users, value, id) {
  const username = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username))
    fail('Use 3–64 letters, digits, dots, underscores or hyphens for the username.');
  if (users.some((u) => u.id !== id && u.username === username))
    fail('That username is already in use.', 409);
  return username;
}
function profileFields(user) {
  return {
    username: user.username,
    displayName: user.displayName || '',
    ...(user.founder ? { business: user.business } : {}),
  };
}
async function editDetails(users, user, cmd) {
  const username = uniqueUsername(users, cmd.username, user.id);
  const displayName = cmd.displayName ?? user.displayName ?? '';
  if (typeof displayName !== 'string' || displayName.length > 100)
    fail('Use a display name of up to 100 characters.');
  if (cmd.business !== undefined) {
    if (
      !user.founder ||
      typeof cmd.business !== 'string' ||
      !cmd.business.trim() ||
      cmd.business.length > 100
    )
      fail('Enter a valid business name.');
  }
  if (cmd.password) await passwordFor(user, cmd.password);
  if (username !== user.username || cmd.password) user.version++;
  Object.assign(user, { username, displayName: displayName.trim() });
  if (cmd.business !== undefined) user.business = cmd.business.trim();
}
export async function profile(req, res, storage) {
  const identity = admin(req);
  const { users, etag, writeTag } = await read(req.method === 'POST', storage);
  resolveStudio(users, identity, req.headers['x-studio']);
  const user = users.find((u) => u.enabled && credential(u) === identity);
  if (!user) fail('Use Accounts to edit business profiles.', 403);
  if (req.method === 'GET') return res.json({ ...profileFields(user), version: etag });
  if (req.method !== 'POST') fail('Use GET or POST.', 405);
  const cmd = req.body;
  if (cmd.version !== etag) fail('Profile changed. Reopen your profile and try again.', 409);
  if (cmd.action === 'changeOwnPassword') {
    if (
      !verifiedBrowser(req) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    )
      fail('Use your signed-in studio browser to change your password.', 403);
    if (!etag || !writeTag || cmd.username !== user.username)
      fail('Account changed. Reopen the password form.', 409);
    if (
      Object.keys(cmd).some(
        (k) => !['action', 'version', 'username', 'newPassword', 'confirmPassword'].includes(k)
      )
    )
      fail('Change only your own password here.');
    if (cmd.newPassword !== cmd.confirmPassword) fail('The new passwords do not match.');
    await passwordFor(user, cmd.newPassword);
    user.version++;
    await persist(users, writeTag, storage);
    return res.json({ token: session(Date.now(), credential(user)) });
  }
  if (cmd.password || String(cmd.username).trim().toLowerCase() !== user.username) {
    if (
      typeof cmd.currentPassword !== 'string' ||
      cmd.currentPassword.length > 256 ||
      !timingSafeEqual(await key(cmd.currentPassword, user.salt), Buffer.from(user.hash, 'hex'))
    )
      fail('Enter your current password to change sign-in details.');
  }
  await editDetails(users, user, cmd);
  await persist(users, writeTag, storage);
  return res.json({ token: session(Date.now(), credential(user)) });
}
export async function changeAccount(users, cmd) {
  if (cmd.action === 'create') {
    const username = uniqueUsername(users, cmd.username);
    const user = {
      id: randomUUID(),
      username,
      version: 1,
      enabled: true,
      permissions: permissions(cmd.permissions ?? allAccess),
    };
    await passwordFor(user, cmd.password);
    users.push(user);
    return;
  }
  const user = users.find((u) => u.id === cmd.id);
  if (!user) fail('Account not found.', 404);
  if (cmd.action === 'details') return editDetails(users, user, cmd);
  if (cmd.action === 'password') await passwordFor(user, cmd.password);
  else if (cmd.action === 'permissions') {
    if (user.founder) fail('Studio owners have full studio access.');
    user.permissions = permissions(cmd.permissions);
  } else if (cmd.action === 'enable' || cmd.action === 'disable')
    user.enabled = cmd.action === 'enable';
  else fail('Unknown account action.');
  user.version++;
}
async function passwordFor(user, password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    fail('Use a password of 12–256 characters.');
  const salt = randomBytes(16).toString('hex');
  Object.assign(user, { salt, hash: (await key(password, salt)).toString('hex') });
}
async function persist(users, etag, storage = { put }) {
  try {
    await storage.put(path, JSON.stringify(users), {
      access: 'private',
      contentType: 'application/json',
      allowOverwrite: Boolean(etag),
      ...(etag ? { ifMatch: etag } : {}),
    });
  } catch (e) {
    if (/precondition|already.exists/i.test(e.name + ' ' + e.message))
      fail('Account list changed. Please retry.', 409);
    throw e;
  }
}
export async function register(cmd, { signIn = true, storage } = {}) {
  if (typeof cmd.business !== 'string' || !cmd.business.trim() || cmd.business.length > 100)
    fail('Enter a business name of up to 100 characters.');
  const email = typeof cmd.email === 'string' ? cmd.email.trim() : '';
  const phone = typeof cmd.phone === 'string' ? cmd.phone.trim() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    fail('Enter a valid owner email address.');
  if (
    phone.length > 50 ||
    !/^\+?[0-9(). -]+$/.test(phone) ||
    !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))
  )
    fail('Enter a valid owner phone number, including the country code if needed.');
  uniqueUsername([], cmd.username);
  const { users, writeTag } = await read(true, storage);
  await changeAccount(users, { action: 'create', username: cmd.username, password: cmd.password });
  const founder = users.at(-1);
  Object.assign(founder, {
    studio: randomUUID(),
    founder: true,
    business: cmd.business.trim(),
    crm: { email, phone },
    history: [{ action: 'create', time: new Date().toISOString() }],
  });
  await persist(users, writeTag, storage);
  if (!signIn) return { saved: true };
  return { token: session(Date.now(), credential(founder)), expires_in: 14400 };
}
export async function authorizePlayerStudio(id) {
  ensureActive((await read()).users, id);
}
export async function directory(req) {
  if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
  const { users, etag, writeTag } = await read(req.method === 'POST');
  if (req.method === 'POST') {
    if (req.body.version !== (etag || 'new'))
      fail('Directory changed. Refresh and try again.', 409);
    if (req.body.action === 'purge') {
      if (process.env.R2_BUCKET || process.env.R2_MEDIA_WRITE === '1')
        fail('Permanent deletion requires separate R2 cleanup.', 409);
      const cmd = req.body,
        record = confirmPurge(users, cmd);
      if (!record.purging) {
        record.purging = true;
        await persist(users, writeTag);
      }
      await eraseBusinessFiles(cmd.id, {
        list,
        del,
        get,
        publicMediaToken: process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN,
      });
      const latest = await read(true);
      if (!businessRecord(latest.users, cmd.id)) return { saved: true };
      if (!businessRecord(latest.users, cmd.id).purging) fail('Deletion state changed.', 409);
      await persist(remainingAccounts(latest.users, cmd.id), latest.writeTag);
      return { saved: true };
    }
    manageBusiness(users, req.body);
    await persist(users, writeTag);
    return { saved: true };
  }
  if (req.method !== 'GET') fail('Use GET or POST.', 405);
  const studios = [
    ...(businessRecord(users, home)?.status === 'purged' ? [] : [{ id: home, name: homeName }]),
    ...users
      .filter((u) => u.founder)
      .map((u) => ({ id: u.studio, name: u.business, owner: u.username })),
  ];
  const counts = new Map();
  for (const u of users)
    if (!u.system) {
      const id = u.studio || home;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  return {
    version: etag || 'new',
    studios: studios.map((s) => {
      const record = businessRecord(users, s.id);
      return {
        ...s,
        purging: !!record?.purging,
        accounts: counts.get(s.id) || 0,
        status: record?.status || 'active',
        crm: record?.crm || {},
        history: record?.history || [],
      };
    }),
  };
}
export async function accounts(req, res) {
  const identity = admin(req);
  const { users, etag, writeTag } = await read(req.method === 'POST');
  const ctx = resolveStudio(users, identity, req.headers['x-studio']);
  if (ctx.platformOnly) fail('Select a business first.', 410);
  if (ctx.role !== 'owner') fail('Studio owner access required.', 403);
  const members = users.filter((u) => !u.system && (u.studio || home) === ctx.studio);
  if (req.method === 'POST') {
    if (req.body.version !== (etag || 'new'))
      fail('Account list changed. Reopen Accounts and try again.', 409);
    const cmd = req.body;
    if (cmd.action !== 'create') {
      const target = members.find((u) => u.id === cmd.id);
      if (!target || (target.founder && !ctx.global)) fail('Select a manager in this studio.', 403);
    }
    if (cmd.action === 'deleteTeam') {
      const target = members.find((u) => u.id === cmd.id);
      if (!ctx.global || !target || target.founder)
        fail('Select a team account as platform administrator.', 403);
      if (cmd.confirmation !== target.username) fail('Type the username exactly.');
      users.splice(users.indexOf(target), 1);
    } else await changeAccount(users, cmd);
    if (cmd.action === 'create') users.at(-1).studio = ctx.studio;
    await persist(users, writeTag);
    return res.json({ saved: true });
  }
  if (req.method !== 'GET') fail('Use GET or POST.', 405);
  return res.json({
    users: members.map((u) => ({
      id: u.id,
      ...profileFields(u),
      enabled: u.enabled,
      founder: !!u.founder,
      permissions: u.permissions ?? allAccess,
    })),
    version: etag || 'new',
  });
}
