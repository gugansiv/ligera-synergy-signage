import { openLink, closeLink } from './wifi.js';
import { requestJSON } from './network.js';
import {
  bundledPlayer,
  storageReady,
  materialize,
  clearOffline,
  loadOffline,
  saveOffline,
  cancelSave,
  canPlay,
  playableFeed,
} from './offline.js';
import { layouts, zones } from '../lib/presentation.js';
import { eligible } from '../lib/playback.js';
let fit = 'cover',
  fading = false;
let alertId, alertTimer, sourceFeed;
const alertPanel = document.createElement('section');
alertPanel.className = 'player-broadcast';
alertPanel.hidden = true;
alertPanel.setAttribute('role', 'alert');
document.body.append(alertPanel);
function displayAlert(b) {
  if (!b || b.ends <= Date.now()) {
    clearTimeout(alertTimer);
    alertPanel.hidden = true;
    alertId = null;
    return;
  }
  if (alertId === b.id) return;
  closeLink();
  clearTimeout(alertTimer);
  alertId = b.id;
  document.querySelectorAll('#stage video').forEach((video) => (video.muted = true));
  const title = document.createElement('h1'),
    message = document.createElement('p');
  title.textContent = b.kind;
  message.textContent = b.message;
  alertPanel.dataset.level = b.kind;
  alertPanel.replaceChildren(title, message);
  alertPanel.hidden = false;
  alertTimer = setTimeout(() => displayAlert(null), Math.max(0, b.ends - Date.now()));
}
// Transient alerts must never enter saved media or Wi-Fi transfers.
function receiveAlert(feed) {
  displayAlert(feed.broadcast);
  delete feed.broadcast;
}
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
  fading = !!display.fade;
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
    if (sourceFeed?.display?.loop === false && index === items.length - 1) {
      message('Playback complete.');
      return;
    }
    index = (index + 1) % items.length;
    play();
  }
  function watch(ms, callback = next) {
    clearTimeout(timer);
    timer = setTimeout(callback, ms);
  }
  function advance() {
    if (
      sourceFeed?.display?.loop !== false &&
      items.length === 1 &&
      !slot.advert &&
      video &&
      !el.error
    ) {
      el.currentTime = 0;
      lastTime = -1;
      watch(20000);
      el.play().catch(() => {
        if (current === el) next();
      });
      if (!alertId) record(item);
    } else next();
  }
  function reveal() {
    if (current !== el || visible) return;
    visible = true;
    if (video && sourceFeed?.display?.sound && !alertId) {
      el.muted = false;
      el.play().catch(() => {
        if (current === el) {
          el.muted = true;
          void el.play().catch(() => {});
        }
      });
    }
    el.style.opacity = '';
    if (fading && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 340 });
    for (const node of Array.from(main.childNodes)) {
      if (node === el) continue;
      if (node.nodeType === 1) release(node);
      else node.remove();
    }
    if (!alertId && el.tagName !== 'IFRAME') record(item);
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
let playbackGeneration = 0,
  releaseMedia;
function retireMedia() {
  playbackGeneration++;
  releaseMedia?.();
  releaseMedia = null;
}
async function applySaved(record) {
  if (paused) return;
  const request = ++playbackGeneration;
  const copy = await materialize(record);
  if (
    request !== playbackGeneration ||
    pair?.id !== record.screen ||
    loadOffline(record.screen)?.cacheName !== record.cacheName
  ) {
    copy.release();
    return;
  }
  retireMedia();
  releaseMedia = copy.release;
  revision = undefined;
  applyFeed(copy.feed, true);
}
function applyFeed(feed, offline) {
  if (!offline) retireMedia();
  sourceFeed = feed;
  const changed = feed.revision !== revision || offlinePlaying !== offline;
  offlinePlaying = offline;
  const allowed = (item) => eligible(item, pair?.id);
  items = feed.items.filter(allowed);
  adverts = (feed.adverts || []).filter(allowed);
  if (!changed) return;
  adIndex = 0;
  index = 0;
  configure(
    feed.display,
    Object.fromEntries(Object.entries(feed.regions || {}).filter(([, v]) => allowed(v)))
  );
  revision = feed.revision;
  play();
}

// Recheck cached content at the London minute boundary, even with no network.
let lastMinute = -1;
setInterval(() => {
  const minute = Math.floor(Date.now() / 60000);
  if (minute === lastMinute || !sourceFeed || !pair) return;
  lastMinute = minute;
  const feed = sourceFeed;
  if (
    ![...feed.items, ...(feed.adverts || []), ...Object.values(feed.regions || {})].some(
      (i) => i.rule || i.until || i.from
    )
  )
    return;
  const available = (i) => eligible(i, pair.id);
  const next = feed.items.filter(available);
  const nextAds = (feed.adverts || []).filter(available);
  const regions = Object.entries(feed.regions || {}).filter(([, v]) => available(v));
  const different = (a, b) => a.length !== b.length || a.some((v, i) => v !== b[i]);
  if (
    different(next, items) ||
    different(nextAds, adverts) ||
    regions.length !== Object.keys(feed.regions || {}).length
  ) {
    cancelSlot();
    main.replaceChildren();
    configure(feed.display, Object.fromEntries(regions));
    items = next;
    adverts = nextAds;
    index = adIndex = 0;
    play();
  }
}, 1000);
const android = bundledPlayer() || /Android/i.test(navigator.userAgent);
const wifiButton = document.querySelector('#wifi'),
  resumeButton = document.querySelector('#resume');
let nextCheck = 0,
  localMode = false,
  wifiKey,
  saving = false,
  retryAt = 0,
  checkedRevision;
function updateKey(key) {
  wifiKey = key;
  wifiButton.hidden = !key;
  try {
    if (key) localStorage.setItem('signageWifi', JSON.stringify({ screen: pair.id, key }));
    else localStorage.removeItem('signageWifi');
  } catch {}
}
function playLocal(record) {
  localMode = true;
  resumeButton.hidden = false;
  offlineButton.hidden = true;
  void applySaved(record).catch(() => {
    feedback.textContent = 'Cannot open the local copy. Try Resume studio.';
  });
  feedback.textContent = 'Playing the saved Wi-Fi loop.';
}
wifiButton.onclick = () => {
  if (!pair || !wifiKey) return;
  const currentPair = pair;
  if (saving) cancelSave();
  openLink({
    screen: pair.id,
    secret: wifiKey,
    onSave: (record) => {
      if (!paused && currentPair === pair) playLocal(record);
    },
    signal: async (body) =>
      (
        await requestJSON('/api/kiosk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-screen-key': currentPair.key },
          body: JSON.stringify({ ...body, screen: currentPair.id }),
        })
      ).data,
  });
};
resumeButton.onclick = async () => {
  if (!pair || resumeButton.disabled) return;
  const currentPair = pair;
  resumeButton.disabled = true;
  try {
    const { data: feed, response } = await requestJSON(
      '/api/feed?screen=' + encodeURIComponent(pair.id),
      {
        headers: { 'x-screen-key': pair.key },
        cache: 'no-store',
      }
    );
    if (pair !== currentPair) return;
    if (!feed?.revision || !Array.isArray(feed.items)) throw Error('Invalid studio response.');
    if (checkPause(feed)) return;
    receiveAlert(feed);
    updateKey(feed.wifiKey);
    delete feed.wifiKey;
    if (playableFeed(feed)) await saveOffline(feed, pair.id);
    else await clearOffline();
    if (paused || pair !== currentPair) return;
    localMode = false;
    onlineFeed = feed;
    feedVersion = response.headers.get('x-feed-version');
    checkedRevision = feed.revision;
    retryAt = 0;
    resumeButton.hidden = true;
    applyFeed(feed, false);
    offlineButton.hidden = !items.length;
    feedback.textContent = 'Studio playback resumed.';
  } catch (error) {
    if (pair !== currentPair) return;
    if ([401, 403, 410].includes(error.status)) revokePairing();
    else
      feedback.textContent =
        'Could not resume studio. Keeping the local loop. Check the connection and free space.';
  } finally {
    resumeButton.disabled = false;
    revealTools();
  }
};
async function syncLoop(manual = false) {
  if (
    document.querySelector('dialog.wifi-panel[open]') ||
    !pair ||
    localMode ||
    saving ||
    !onlineFeed ||
    (!manual && (!android || Date.now() < retryAt))
  )
    return;
  const feed = onlineFeed,
    screen = pair.id;
  if (!manual && checkedRevision === feed.revision && Date.now() < nextCheck) return;
  if (!storageReady()) {
    if (manual) feedback.textContent = 'Offline storage is not ready. Reload once while connected.';
    return;
  }
  saving = true;
  offlineButton.disabled = true;
  try {
    if (!playableFeed(feed)) {
      await clearOffline();
      checkedRevision = feed.revision;
      feedback.textContent = feed.items.length
        ? 'Web pages require internet.'
        : 'No playlist assigned.';
      return;
    }
    const saved = loadOffline(screen);
    if (manual || saved?.feed.revision !== feed.revision || !(await canPlay(saved))) {
      if (pair?.id !== screen || localMode || onlineFeed?.revision !== feed.revision) return;
      feedback.textContent = 'Saving to this device…';
      await saveOffline(feed, screen);
    }
    if (pair?.id !== screen || localMode || onlineFeed?.revision !== feed.revision) return;
    checkedRevision = feed.revision;
    nextCheck = Date.now() + 300000;
    feedback.textContent = 'Saved on this device. Web pages require internet.';
  } catch (error) {
    if (pair?.id === screen && !localMode) {
      retryAt = Date.now() + 60000;
      feedback.textContent = 'Save failed. ' + error.message;
    }
  } finally {
    saving = false;
    offlineButton.disabled = false;
  }
}
let paused = '';
function checkPause(feed) {
  if (!feed.paused && !paused) return false;
  paused = feed.paused || '';
  try {
    if (paused) localStorage.setItem('pausedScreen', JSON.stringify({ id: pair.id, paused }));
    else localStorage.removeItem('pausedScreen');
  } catch {}
  if (!paused) return false;
  resetPlayback();
  message(paused);
  feedback.textContent = '';
  return true;
}

function resetPlayback() {
  cancelSave();
  sourceFeed = null;
  displayAlert(null);
  retireMedia();
  closeLink();
  updateKey(null);
  localMode = false;
  resumeButton.hidden = true;
  checkedRevision = null;
  retryAt = 0;
  // Stop playback before any fallible persistence or cache operations.
  feedVersion = onlineFeed = batch = null;
  items = [];
  adverts = [];
  pending = [];
  lastUpload = 0;
  offlinePlaying = false;
  offlineButton.hidden = true;
  revision = undefined;
  configure();
}
function revokePairing() {
  resetPlayback();
  paused = '';
  pair = null;
  message('Pairing revoked. Getting a new code…');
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
    if (feedVersion && (!offlinePlaying || localMode)) headers['x-feed-version'] = feedVersion;
    const { data: feed, response } = await requestJSON(
      '/api/feed?screen=' + encodeURIComponent(pair.id),
      { headers, cache: 'no-store' }
    );
    if (!pair) return;
    if (response.status === 204 && onlineFeed && (!offlinePlaying || localMode)) {
      void syncLoop();
      void report();
      return;
    }
    if (!feed?.revision || !Array.isArray(feed.items)) throw Error('Invalid playlist response.');
    if (checkPause(feed)) return;
    receiveAlert(feed);
    updateKey(feed.wifiKey);
    delete feed.wifiKey;
    if (!localMode && saving && onlineFeed?.revision !== feed.revision) cancelSave();
    if (!localMode) applyFeed(feed, false);
    feedVersion = response.headers.get('x-feed-version');
    onlineFeed = feed;
    offlineButton.hidden = localMode || !items.length;
    void syncLoop();
    void report();
  } catch (error) {
    if (error.status === 403 || error.status === 401 || error.status === 410) {
      revokePairing();
      delay = 1000;
      return;
    }
    if (paused) return;
    const saved = pair && loadOffline(pair.id);
    if (saved && !offlinePlaying && (await canPlay(saved)) && !localMode)
      await applySaved(saved).catch(() => {
        feedback.textContent = 'Could not open saved media.';
      });
    else if (!items.length) message('Studio unavailable. Reconnecting…');
  } finally {
    if (!stopped) setTimeout(poll, delay);
  }
}
if (!bundledPlayer() && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/player-sw.js').catch(() => {});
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
  await syncLoop(true);
  revealTools();
};
navigator.serviceWorker?.addEventListener('controllerchange', () => void syncLoop());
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

window.addEventListener('offline', async () => {
  const currentPair = pair,
    feed = onlineFeed;
  if (paused || !currentPair || offlinePlaying || localMode) return;
  const saved = loadOffline(currentPair.id);
  if (
    (await canPlay(saved)) &&
    pair === currentPair &&
    feed === onlineFeed &&
    !localMode &&
    !navigator.onLine
  ) {
    await applySaved(saved).catch(() => {
      feedback.textContent = 'Could not open saved media.';
    });
    feedback.textContent = 'Offline · playing the saved loop.';
  }
});
async function startPlayback() {
  if (pair) {
    try {
      const block = JSON.parse(localStorage.getItem('pausedScreen'));
      if (block?.id === pair.id && checkPause(block)) return void poll();
      const wifi = JSON.parse(localStorage.getItem('signageWifi'));
      if (wifi?.screen === pair.id) updateKey(wifi.key);
      const saved = loadOffline(pair.id);
      if (await canPlay(saved)) {
        if (saved.source === 'wifi') playLocal(saved);
        else
          await applySaved(saved).catch(() => {
            feedback.textContent = 'Could not open saved media.';
          });
      }
    } catch {}
  }
  void poll();
}
void startPlayback();
