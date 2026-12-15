import { requestJSON } from './network.js';
import { studioOrigin } from './studio-origin.js';
import QRCode from 'qrcode';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const format = (code) => code.slice(0, 4) + '-' + code.slice(4);
async function request(body) {
  const { data } = await requestJSON('/api/kiosk', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return data;
}
export async function connectKiosk(main) {
  const saved = 'pendingScreenPair';
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(saved));
  } catch {}
  main.innerHTML = `<section class="pairing">
    <div class="player-brand"><i aria-hidden="true">▶</i>Ligera Synergy Signage Studio</div>
    <div class="pair-head"><h1>Connect this display</h1><p>Choose either option. Playback starts after you pair a screen and assign a playlist.</p></div>
    <div class="pair-grid"><section class="pair-card"><h2>Scan with your phone</h2><p>Open your camera and scan this QR code.</p><canvas hidden aria-label="QR code for pairing this display"></canvas></section>
    <section class="pair-card"><h2>Enter a pairing code</h2><p>On your phone, open <a href="/pair" target="_blank" rel="noopener noreferrer">Pair display</a> and enter this code.</p><strong id="tv-code">…</strong><a id="pair-link" href="/" target="_blank" rel="noopener noreferrer">Open Ligera Synergy Signage Studio ↗</a></section></div>
    <p class="player-shortcut"><a href="/Signage.apk" download="Signage.apk">Download Android app (APK)</a></p><p class="player-shortcut">Player shortcut · <a href="/tv">Open Ligera Synergy player</a></p><p role="status" id="tv-status">Getting a pairing code…</p></section>`;
  const status = main.querySelector('#tv-status'),
    code = main.querySelector('#tv-code'),
    canvas = main.querySelector('canvas'),
    link = main.querySelector('#pair-link');
  canvas.hidden = true;
  for (;;) {
    try {
      if (!pending || pending.expires <= Date.now()) {
        code.textContent = '…';
        canvas.hidden = true;
        link.href = '/';
        pending = await request({ action: 'start' });
        sessionStorage.setItem(saved, JSON.stringify(pending));
      }
      if (code.textContent !== format(pending.code)) {
        code.textContent = format(pending.code);
        link.href = studioOrigin + '/#connect=' + encodeURIComponent(pending.code);
        try {
          await QRCode.toCanvas(canvas, link.href, { width: 320, margin: 4 });
          canvas.hidden = false;
        } catch {
          canvas.hidden = true;
        }
      }
      status.textContent =
        'Waiting for approval · code refreshes in ' +
        Math.max(1, Math.ceil((pending.expires - Date.now()) / 60000)) +
        ' min';
      await wait(5500);
      const result = await request({ action: 'poll', code: pending.code, ticket: pending.ticket });
      if (result.status === 'paired') {
        sessionStorage.removeItem(saved);
        return { id: result.id, key: result.key };
      }
    } catch (e) {
      if (e.status === 410 || e.status === 403) {
        pending = null;
        link.href = '/';
        code.textContent = '…';
        canvas.hidden = true;
        sessionStorage.removeItem(saved);
      }
      status.textContent = 'Reconnecting to Ligera Synergy Signage Studio…';
      await wait(6500);
    }
  }
}
