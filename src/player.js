import { requestJSON } from './network.js';
import { clearOffline, loadOffline, saveOffline } from './offline.js';
import { layouts, zones } from '../lib/presentation.js';
let fit = 'cover';
function mediaNode(asset) {
  const text = asset.mime === 'text/plain';
  if (asset.mime === 'text/html') {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.title = asset.name;
    frame.src = asset.url;
    return frame;
  }
  const el = document.createElement(text ? 'p' : asset.mime.startsWith('video') ? 'video' : 'img');
  if (text) {
    el.textContent = asset.text;
    el.className = 'notice';
  } else {
    el.alt = asset.name;
    el.muted = true;
    el.playsInline = true;
    el.autoplay = true;
    el.style.objectFit = fit;
    el.src = asset.url;
  }
  return el;
}
function configure(display = {}, regions = {}) {
  const stage = document.querySelector('#stage'),
    grid = document.querySelector('#zones'),
    layout = display.layout || '1';
  const [cols, rows, areas] = layouts[layout] || layouts['1'];
  Object.assign(grid.style, {
    gridTemplateColumns: cols,
    gridTemplateRows: rows,
    gridTemplateAreas: areas,
  });
  const rotation = display.rotate || 0,
    sideways = rotation % 180 !== 0;
  stage.classList.toggle('sideways', sideways);
  stage.style.transform = 'translate(-50%,-50%) rotate(' + rotation + 'deg)';
  fit = display.fit || 'cover';
  main.style.gridArea = 'main';
  grid.querySelectorAll('aside').forEach((el) => el.remove());
  for (const z of zones(layout).slice(1)) {
    if (!regions[z]) continue;
    const box = document.createElement('aside');
    box.className = 'zone';
    box.style.gridArea = z;
    const el = mediaNode(regions[z]);
    if (el.tagName === 'VIDEO') el.loop = true;
    box.append(el);
    grid.append(box);
  }
  const logo = document.querySelector('#logo');
  logo.hidden = !regions.logo;
  if (regions.logo) logo.src = regions.logo.url;
  else logo.removeAttribute('src');
  const ticker = document.querySelector('#ticker');
  ticker.hidden = !display.ticker;
  ticker.firstElementChild.textContent = display.ticker || '';
  document.querySelector('#clock').hidden = !display.clock;
}
const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/London',
});
function showTime() {
  document.querySelector('#clock').textContent = clock.format(new Date());
}
showTime();
setInterval(showTime, 10000);
const main = document.querySelector('main'),
  q = new URLSearchParams(location.hash.slice(1));
let pair = null;
try {
  pair = JSON.parse(localStorage.getItem('screenPair'));
} catch {}
if (q.get('id') && q.get('key')) {
  if (pair?.id !== q.get('id') || pair?.key !== q.get('key')) void clearOffline().catch(() => {});
  pair = { id: q.get('id'), key: q.get('key') };
  try {
    localStorage.setItem('screenPair', JSON.stringify(pair));
  } catch {}
  history.replaceState(null, '', location.pathname);
}
if (!pair?.id || !pair?.key) pair = null;
let adverts = [],
  adIndex = 0;
let feedVersion = null,
  onlineFeed = null,
  offlinePlaying = false;
let items = [],
  revision,
  index = 0,
  timer,
  current,
  stopped = false;
function message(text) {
  cancelSlot();
  main.replaceChildren();
  main.textContent = text;
  document.body.classList.remove('playing');
}
let pending = [],
  batch = null,
  sending = false,
  lastUpload = 0;
function record(item) {
  if (offlinePlaying) return;
  pending.push({ asset: item.asset, time: Date.now() });
  if (pending.length > 200) pending.shift();
}
async function report() {
  if (sending || (!batch && !pending.length) || Date.now() - lastUpload < 120000) return;
  pending = pending.filter((e) => Date.now() - e.time < 86000000);
  if (batch && Date.now() - batch.events[0].time > 86000000) batch = null;
  if (!batch && !pending.length) return;
  batch ??= { screen: pair.id, batch: crypto.randomUUID(), events: pending.splice(0) };
  sending = true;
  const inFlight = batch;
  try {
    await requestJSON('/api/played', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-screen-key': pair.key },
      body: JSON.stringify(batch),
    });
    if (batch === inFlight) {
      batch = null;
      lastUpload = Date.now();
    }
  } catch (error) {
    if (error.status === 400 && batch === inFlight) batch = null;
  } finally {
    sending = false;
  }
}
// Keep the displayed frame until the incoming media can actually be shown.
function release(el) {
  if (el.tagName === 'VIDEO') {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  el.remove();
}
function cancelSlot() {
  clearTimeout(timer);
  if (!current) return;
  const el = current;
  current = null;
  el.onplaying = el.onended = el.onerror = el.onload = el.ontimeupdate = null;
  if (el.style.opacity === '0') release(el);
  else if (el.tagName === 'VIDEO') el.pause();
}
function play() {
  cancelSlot();
  if (!items.length) {
    message('Waiting for a playlist.');
    return;
  }
  const slot = items[index % items.length];
  const item = slot.advert && adverts.length ? adverts[adIndex++ % adverts.length] : slot;
  const el = mediaNode(item),
    video = el.tagName === 'VIDEO';
  let visible = false,
    lastTime = -1;
  current = el;
  function next() {
    if (current !== el) return;
    index = (index + 1) % items.length;
    play();
  }
  function watch(ms, callback = next) {
    clearTimeout(timer);
    timer = setTimeout(callback, ms);
  }
  function advance() {
    if (items.length === 1 && !slot.advert && video && !el.error) {
      el.currentTime = 0;
      lastTime = -1;
      watch(20000);
      el.play().catch(() => {
        if (current === el) next();
      });
      record(item);
    } else next();
  }
  function reveal() {
    if (current !== el || visible) return;
    visible = true;
    el.style.opacity = '';
    for (const node of Array.from(main.childNodes)) {
      if (node === el) continue;
      if (node.nodeType === 1) release(node);
      else node.remove();
    }
    if (el.tagName !== 'IFRAME') record(item);
    watch(video ? 20000 : item.seconds * 1000);
  }
  el.style.opacity = '0';
  el.onerror = () => {
    if (current === el) watch(1500);
  };
  if (video) {
    el.onplaying = reveal;
    el.onended = advance;
    el.ontimeupdate = () => {
      if (current !== el || !visible || el.currentTime === lastTime) return;
      lastTime = el.currentTime;
      if (lastTime >= item.seconds) advance();
      else watch(20000);
    };
  } else if (el.tagName !== 'P') el.onload = reveal;
  main.append(el);
  document.body.classList.add('playing');
  watch(20000);
  if (el.tagName === 'P') reveal();
}
function applyFeed(feed, offline) {
  const changed = feed.revision !== revision || offlinePlaying !== offline;
  offlinePlaying = offline;
  items = feed.items;
  adverts = feed.adverts || [];
  if (!changed) return;
  adIndex = 0;
  index = 0;
  configure(feed.display, feed.regions);
  revision = feed.revision;
  play();
}

function revokePairing() {
  // Stop playback before any fallible persistence or cache operations.
  pair = null;
  feedVersion = onlineFeed = batch = null;
  items = [];
  adverts = [];
  pending = [];
  lastUpload = 0;
  offlinePlaying = false;
  offlineButton.hidden = true;
  revision = undefined;
  message('Pairing revoked. Getting a new code…');
  configure();
  try {
    localStorage.removeItem('screenPair');
  } catch {}
  void clearOffline().catch(() => {});
}

async function poll() {
  let delay = 30000;
  try {
    if (!pair) {
      offlineButton.hidden = true;
      const { connectKiosk } = await import('./kiosk.js');
      pair = await connectKiosk(main);
      try {
        localStorage.setItem('screenPair', JSON.stringify(pair));
      } catch {}
    }
    const headers = { 'x-screen-key': pair.key };
    if (feedVersion && !offlinePlaying) headers['x-feed-version'] = feedVersion;
    const { data: feed, response } = await requestJSON(
      '/api/feed?screen=' + encodeURIComponent(pair.id),
      { headers, cache: 'no-store' }
    );
    if (response.status === 204 && onlineFeed && !offlinePlaying) {
      void report();
      return;
    }
    if (!feed?.revision || !Array.isArray(feed.items)) throw Error('Invalid playlist response.');
    applyFeed(feed, false);
    feedVersion = response.headers.get('x-feed-version');
    onlineFeed = feed;
    offlineButton.hidden = !items.length;
    void report();
  } catch (error) {
    if (error.status === 403 || error.status === 401 || error.status === 410) {
      revokePairing();
      delay = 1000;
      return;
    }
    const saved = pair && loadOffline(pair.id);
    if (saved && !offlinePlaying) applyFeed(saved.feed, true);
    else if (!items.length) message('Studio unavailable. Reconnecting…');
  } finally {
    if (!stopped) setTimeout(poll, delay);
  }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/player-sw.js').catch(() => {});
const offlineButton = document.querySelector('#offline');
const feedback = document.querySelector('#feedback'),
  fullButton = document.querySelector('#full');
let toolsTimer;
function revealTools() {
  document.body.classList.add('show-tools');
  clearTimeout(toolsTimer);
  toolsTimer = setTimeout(() => document.body.classList.remove('show-tools'), 4000);
}
for (const event of ['pointermove', 'pointerdown', 'keydown'])
  document.addEventListener(event, revealTools, { passive: true });
offlineButton.onclick = async () => {
  offlineButton.disabled = true;
  feedback.textContent = 'Saving playlist…';
  try {
    await saveOffline(onlineFeed, pair?.id);
    feedback.textContent = 'Playlist saved for offline playback.';
  } catch (e) {
    feedback.textContent = e.message;
  } finally {
    offlineButton.disabled = false;
    revealTools();
  }
};
const root = document.documentElement;
const fullscreenMode = matchMedia('(display-mode: fullscreen)');
const inFullscreen = () =>
  Boolean(document.fullscreenElement || document.webkitFullscreenElement || fullscreenMode.matches);
let firstGesture = true;
function syncFullscreen() {
  if (inFullscreen()) firstGesture = false;
  fullButton.hidden =
    fullscreenMode.matches && !document.fullscreenElement && !document.webkitFullscreenElement;
  fullButton.textContent = inFullscreen() ? 'Exit full screen' : 'Full screen';
}
async function enterFullscreen(explicit) {
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  try {
    if (!request) throw Error();
    await request.call(root);
  } catch {
    if (explicit)
      feedback.textContent =
        'Use your device’s full-screen mode, or add the player to your Home Screen.';
  }
}
fullButton.onclick = async () => {
  firstGesture = false;
  if (inFullscreen()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) await Promise.resolve(exit.call(document)).catch(() => {});
  } else await enterFullscreen(true);
  revealTools();
};
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
syncFullscreen();
if (!inFullscreen()) void enterFullscreen(false);
function firstInteraction(event) {
  if (
    !firstGesture ||
    !event.isTrusted ||
    event.target.closest?.('a,button,input') ||
    inFullscreen()
  )
    return;
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
  firstGesture = false;
  void enterFullscreen(false);
}
document.addEventListener('click', firstInteraction);
document.addEventListener('keydown', firstInteraction);
const installButton = document.querySelector('#install');
let installPrompt;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.onclick = async () => {
  const prompt = installPrompt;
  installPrompt = null;
  installButton.hidden = true;
  if (prompt)
    try {
      await prompt.prompt();
    } catch {
      feedback.textContent = 'Use your browser menu to install this player.';
    }
};
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  installButton.hidden = true;
});
poll();
