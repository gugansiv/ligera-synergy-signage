import { activeRule } from './presentation.js';

const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export function localDate(at = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(at).map((p) => [p.type, p.value]));
  return [parts.year, parts.month, parts.day].join('-');
}
export function eligible(item, screen, at = new Date()) {
  const r = item.rule;
  if (r?.screen && r.screen !== screen) return false;
  if (item.from || item.until) {
    const date = localDate(at);
    if ((item.from && date < item.from) || (item.until && date > item.until)) return false;
  }
  return !r || activeRule(r, at);
}
export function activeBroadcast(data, screen, now = Date.now()) {
  const b = data.broadcast;
  if (!b || b.ends <= now || !b.targets.includes(screen)) return null;
  return { id: b.id, kind: b.kind, message: b.message, ends: b.ends };
}
export function estimatedCost(count) {
  return 2 * Math.max(0, count - 1);
}
