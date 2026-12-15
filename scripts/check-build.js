import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function read(name) {
  const bytes = readFileSync('dist/' + name);
  assert.ok(bytes.length, name + ' is empty');
  return bytes.toString();
}
const events = {};
const worker = read('player-sw.js');
const files = runInNewContext(worker + '\nfiles', {
  self: {
    addEventListener: (type, handler) => {
      events[type] = handler;
    },
  },
});
assert.match(worker, /studio-shell-[a-f0-9]{64}/);
for (const asset of ['/player.html', '/quiet-lake.svg', '/serenity.css', '/player.webmanifest'])
  assert.ok(files.includes(asset), 'Offline shell missing ' + asset);
const theme = JSON.parse(read('player.webmanifest')).theme_color;
for (const page of ['index', 'admin', 'player', 'docs', 'support', '404']) {
  const html = read(page + '.html');
  assert.ok(html.includes('href="/serenity.css"'), page + ' missing shared theme');
  assert.ok(html.includes('name="theme-color" content="' + theme + '"'), page + ' theme mismatch');
}
for (const path of files) read(path);
for (const type of ['fetch', 'install', 'activate']) assert.equal(typeof events[type], 'function');
for (const page of ['index', 'admin', 'player', 'docs', 'support']) {
  const html = read(page + '.html');
  assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)/i);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  assert.ok(assets.length, page + ' has no entry');
  for (const [, path] of assets) {
    read(path);
    if (page === 'player') assert.ok(files.includes(path), path + ' missing from offline shell');
  }
}
read('swagger-ui-bundle.js');
assert.ok(JSON.parse(read('openapi.json')).paths['/api/create-business']);
console.log('Verified studio, player, API docs, support and offline shell.');

// Exercise the generated worker rather than an unexpanded source template.
async function offlineResponse(path, status) {
  const callbacks = {};
  runInNewContext(worker, {
    self: {
      location: { origin: 'https://studio.test' },
      addEventListener: (key, fn) => {
        callbacks[key] = fn;
      },
    },
    Response,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async () => {
      if (status) return new Response('server', { status });
      throw Error('offline');
    },
    caches: { open: async () => ({ match: async (name) => new Response(name) }) },
  });
  let result;
  callbacks.fetch({
    request: { url: 'https://studio.test' + path, method: 'GET', mode: 'navigate' },
    respondWith: (value) => {
      result = value;
    },
  });
  return result;
}
assert.equal(await (await offlineResponse('/tv')).text(), '/player.html');
assert.equal(await (await offlineResponse('/player.html', 503)).text(), '/player.html');
assert.equal((await offlineResponse('/player.html', 403)).status, 403);
assert.equal(await offlineResponse('/api/feed'), undefined);
