import { homeName } from './business-name.js';
import { businessRecord, ensureActive } from './crm.js';
import { fail } from './model.js';
import { may, allAccess } from './access.js';
export function requireAccess(ctx, permission) {
  if (ctx.platformOnly || !permission || !may(ctx, permission))
    fail('Your account does not have permission for this action.', 403);
}
export const home = 'cafe';
export { homeName } from './business-name.js';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function workspacePath(studio) {
  if (studio === home) return 'studio/workspace.json';
  if (!uuid.test(studio)) fail('Unknown studio.', 404);
  return 'businesses/' + studio + '/workspace.json';
}
export function playerStudio(id) {
  if (typeof id !== 'string') fail('Invalid screen.', 403);
  const parts = id.split('~');
  if (parts.length === 1 && uuid.test(id)) return home;
  if (parts.length === 2 && parts.every((x) => uuid.test(x))) return parts[0];
  fail('Invalid screen.', 403);
}
export function mediaPrefix(studio) {
  return studio === home ? 'media/' : 'media/' + studio + '/';
}
export function validMedia(studio, path) {
  const prefix = mediaPrefix(studio);
  return (
    typeof path === 'string' &&
    path.startsWith(prefix) &&
    /^[a-f0-9-]{36}\.(jpg|png|webp|gif|avif|mp4|webm)$/.test(path.slice(prefix.length))
  );
}
export function resolveStudio(users, identity, requested) {
  const global = identity === 'admin';
  const user = global
    ? null
    : users.find((u) => u.enabled && 'member_' + u.id + '_' + u.version === identity);
  if (!global && !user) fail('This account session has ended.', 401);
  const own = user?.studio || home;
  const studio = requested || own;
  if (!global && studio !== own) fail('Studio access denied.', 403);
  if (!global) ensureActive(users, studio);
  if (global && studio === home) {
    const record = businessRecord(users, home);
    if (record?.purging || record?.status === 'purged')
      return { global: true, platformOnly: true, studio: null, business: '', role: 'owner' };
  }
  const founder = studio !== home && users.find((u) => u.founder && u.studio === studio);
  if (founder?.purging) fail('Permanent deletion is in progress.', 410);
  if (studio !== home && !founder) fail('Unknown studio.', 404);
  return {
    ...(!global && !user?.founder ? { permissions: user.permissions ?? allAccess } : {}),
    studio,
    business: founder?.business || homeName,
    role: global || user?.founder ? 'owner' : 'manager',
    global,
  };
}
