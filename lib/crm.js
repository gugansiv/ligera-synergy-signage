import { businessName, confirmsBusinessName, homeName } from './business-name.js';
import { fail } from './model.js';
export function businessRecord(users, id) {
  return users.find((u) => u.studio === id && (u.founder || u.system));
}
export function ensureActive(users, id) {
  const record = businessRecord(users, id);
  if (
    record?.purging ||
    (id !== 'cafe' && !record) ||
    (record?.status && record.status !== 'active')
  )
    fail('Studio access is unavailable. Contact the platform administrator.', 403);
}
export function manageBusiness(users, cmd) {
  let record = businessRecord(users, cmd.id);
  if (!record && cmd.id === 'cafe') {
    record = { id: 'platform-home', studio: 'cafe', system: true, business: homeName };
    users.push(record);
  }
  if (!record || record.status === 'purged') fail('Business not found.', 404);
  if (record.system && record.studio === 'cafe') record.business = homeName;
  if (record.purging) fail('Permanent deletion has started. Resume deletion to finish.', 409);
  const before = record.status || 'active';
  if (cmd.action === 'contact') {
    const details = {};
    for (const [key, limit] of Object.entries({
      contact: 120,
      email: 254,
      phone: 50,
      notes: 3000,
    })) {
      if (typeof cmd[key] !== 'string' || cmd[key].length > limit) fail('Invalid ' + key + '.');
      details[key] = cmd[key].trim();
    }
    if (details.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email))
      fail('Enter a valid contact email.');
    const followUp = cmd.followUp ?? record.crm?.followUp ?? '';
    if (
      typeof followUp !== 'string' ||
      (followUp &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(followUp) ||
          !Number.isFinite(Date.parse(followUp)) ||
          new Date(followUp).toISOString().slice(0, 10) !== followUp))
    )
      fail('Enter a valid follow-up date.');
    record.crm = { ...details, followUp };
  } else {
    const next = { suspend: 'suspended', delete: 'deleted', restore: 'active' }[cmd.action];
    if (
      !['suspend', 'delete', 'restore'].includes(cmd.action) ||
      next === before ||
      (cmd.action === 'suspend' && before !== 'active')
    )
      fail('Invalid change for this business status.');
    if (cmd.action === 'delete' && !confirmsBusinessName(cmd.confirmation, businessName(record)))
      fail('Type the business name exactly to delete it.');
    record.status = next;
    for (const u of users) if (!u.system && (u.studio || 'cafe') === cmd.id) u.version++;
  }
  record.history = [
    { action: cmd.action, time: new Date().toISOString() },
    ...(record.history || []),
  ].slice(0, 50);
}
