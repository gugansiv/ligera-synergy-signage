export const homeName = 'Ligera Synergy';

export function businessName(record) {
  return record.system && record.studio === 'cafe' ? homeName : record.business;
}

export function confirmsBusinessName(input, expected) {
  if (typeof input !== 'string' || typeof expected !== 'string') return false;
  const normalize = (value) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const name = normalize(expected);
  return Boolean(name) && normalize(input) === name;
}
