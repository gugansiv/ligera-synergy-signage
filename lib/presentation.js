// Each row describes a CSS grid area. Coordinates scale with the display.
export const layouts = {
  1: ['1fr', '1fr', '"main"'],
  '2a': ['1fr 3fr', '1fr', '"side main"'],
  '2b': ['3fr 1fr', '1fr', '"main side"'],
  '2c': ['1fr 1fr', '1fr', '"main side"'],
  '2d': ['1fr 1fr', '1fr', '"side main"'],
  '2ap': ['1fr', '1fr', '"main"'],
  '2bp': ['1fr', '27fr 37fr', '"main" "side"'],
  '3a': ['1fr 3fr', '3fr 1fr', '"side main" "bottom bottom"'],
  '3b': ['3fr 1fr', '3fr 1fr', '"main side" "bottom bottom"'],
  '3c': ['1fr 3fr', '1fr 3fr', '"bottom bottom" "side main"'],
  '3d': ['3fr 1fr', '1fr 3fr', '"bottom bottom" "main side"'],
  '4a': ['1fr 3fr', '3fr 1fr', '"side main" "side bottom"'],
  '4b': ['3fr 1fr', '3fr 1fr', '"main side" "bottom side"'],
  '4c': ['1fr 3fr', '1fr 3fr', '"side bottom" "side main"'],
  '4d': ['3fr 1fr', '1fr 3fr', '"bottom side" "main side"'],
};
export function zones(layout) {
  return ['main', 'side', 'bottom'].filter((zone) => layouts[layout][2].includes(zone));
}
export function arrangeAdverts(items, ad, every) {
  if (!ad?.length || !items.length) return items;
  const result = [];
  let spot = 0;
  for (let i = 0; i < items.length; i++) {
    result.push(items[i]);
    if ((i + 1) % every === 0 || i === items.length - 1) result.push(ad[spot++ % ad.length]);
  }
  return result;
}
const london = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function activeRule(rule, instant) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    london.formatToParts(instant).map((p) => [p.type, p.value])
  );
  const time = hour + ':' + minute;
  const acrossMidnight = rule.start > rule.end;
  if (
    rule.start !== rule.end &&
    !(acrossMidnight
      ? time >= rule.start || time < rule.end
      : time >= rule.start && time < rule.end)
  )
    return false;
  const origin = new Date(
    Date.UTC(+year, +month - 1, +day - (acrossMidnight && time < rule.end ? 1 : 0))
  );
  const date = origin.toISOString().slice(0, 10);
  return (
    (!rule.from || date >= rule.from) &&
    (!rule.until || date <= rule.until) &&
    (!rule.days?.length || rule.days.includes(origin.getUTCDay()))
  );
}
