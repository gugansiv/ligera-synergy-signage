import { fail, update } from './model.js';

const valid = (count) => Number.isSafeInteger(count) && count >= 0 && count <= 99999;

export function allowance(data) {
  const additional = valid(data.additionalScreens) ? data.additionalScreens : 0;
  const limit = 1 + additional;
  return { additional, limit, paused: Math.max(0, data.screens.length - limit) };
}

// Registration order is persisted. Removing a screen releases its slot.
export function licensed(data, id) {
  const index = data.screens.findIndex((sc) => sc.id === id);
  return index >= 0 && index < allowance(data).limit;
}

export function requireLicence(data, id) {
  if (!licensed(data, id)) fail('Screen paused. An additional screen licence is required.', 402);
}

export function applyCommand(data, cmd, id, ctx) {
  if (cmd.action === 'licence') {
    if (ctx.global !== true || ctx.platformOnly) fail('Platform administrator required.', 403);
    if (!valid(cmd.additional))
      fail('Enter a whole number of additional licences from 0 to 99999.');
    data.additionalScreens = cmd.additional;
    return;
  }
  if (cmd.action === 'screen' && data.screens.length >= allowance(data).limit)
    fail('Screen limit reached. Each extra screen needs a £2/month licence.', 402);
  update(data, cmd, id);
}

// A network error would make offline-capable players continue their saved loop.
export function pausedFeed(message = 'Screen paused. An additional screen licence is required.') {
  return {
    paused: message,
    revision: 'paused-' + message,
    items: [{ mime: 'text/plain', text: message, seconds: 60 }],
    adverts: [],
    display: {},
    regions: {},
  };
}
