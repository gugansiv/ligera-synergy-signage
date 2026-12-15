import { fromScreen, fromFiles, receiver, sendLoop, validateLoop } from './wifi-media.js';
import { pack, unpack } from './wifi-proof.js';
import { loadOffline } from './offline.js';

let active;
export function closeLink() {
  active?.close();
}

export function openLink({ screen, secret, signal, onSave }) {
  closeLink();
  const box = document.createElement('dialog');
  active = box;
  box.className = 'wifi-panel';
  box.innerHTML = `<style>
 .wifi-panel{background:var(--glass);color:var(--ink);padding:24px;border:1px solid var(--edge);border-radius:18px;width:min(480px,94vw);max-height:85dvh;overflow:auto;box-sizing:border-box;font:16px/1.45 system-ui;text-align:left}
 .wifi-panel::backdrop{background:var(--scrim)}.wifi-panel h2{color:var(--ink);font:400 1.85rem/1.15 var(--serif);margin:0 0 10px}.wifi-panel p{color:var(--muted);margin:10px 0}.wifi-panel button{background:var(--raised);color:white;border:1px solid var(--edge);border-radius:9px;padding:10px 14px;cursor:pointer;margin:5px 5px 5px 0;font:600 15px system-ui}
 .wifi-panel button:focus-visible{outline:3px solid var(--focus)}.wifi-panel button.primary{background:var(--gold);color:var(--on-action)}.wifi-panel label{display:block;color:white;margin-top:10px}
 .wifi-panel input,.wifi-panel textarea{display:block;width:100%;box-sizing:border-box;color:white;background:var(--night);border:1px solid var(--edge);border-radius:8px;padding:9px;font:16px system-ui}
 .wifi-panel output{display:block;color:var(--gold);font:bold 32px monospace;letter-spacing:3px}.wifi-panel [role=status]{color:var(--gold);overflow-wrap:anywhere}.wifi-panel [hidden]{display:none!important}
 </style>
 <h2>Wi-Fi transfer</h2><p>Use the same local network. Keep both windows open until the display confirms the save.</p>
 <div data-step></div><p role="status"></p><button data-close>Close</button>`;
  document.body.append(box);
  const $ = (s) => box.querySelector(s),
    step = $('[data-step]');
  const status = (value) => ($('[role=status]').textContent = value);
  const show = (html) => {
    step.innerHTML = html;
    step.querySelector('button,input')?.focus();
  };
  let pc,
    channel,
    receiving,
    entries,
    closed = false,
    finished = false,
    timeout;
  const ready = () => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fail(Error('Connection expired. Close and try again.')), 600000);
  };
  function stop() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    receiving?.cancel();
    channel?.close();
    pc?.close();
  }
  function fail(error) {
    if (closed || finished) return;
    stop();
    show('');
    status(error.message || 'Transfer stopped. Check your Wi-Fi and try again.');
  }
  const run = (fn) => async () => {
    try {
      await fn();
    } catch (error) {
      fail(error);
    }
  };
  box.onclose = () => {
    stop();
    box.remove();
    if (active === box) active = null;
  };
  $('[data-close]').onclick = () => box.close();
  box.showModal();
  if (!secret || !window.RTCPeerConnection) {
    fail(
      Error(
        !secret
          ? 'Connect to the studio once to enable Wi-Fi transfer.'
          : 'This device needs a WebRTC-capable browser or WebView.'
      )
    );
    return;
  }
  function approval(items, total) {
    return new Promise((resolve) => {
      show(
        '<p data-info></p><p>Replace the saved loop and play it until you choose Resume studio?</p><button class="primary" data-accept>Accept and play</button>'
      );
      $('[data-info]').textContent =
        items.length + ' items · ' + (total / 1048576).toFixed(1) + ' MB · ' + items[0].name;
      $('[data-accept]').onclick = () => {
        show('');
        status('Saving on this device…');
        resolve();
      };
    });
  }
  function attach(link, sending) {
    if (channel || closed) {
      link.close();
      return;
    }
    channel = link;
    link.binaryType = 'arraybuffer';
    if (!sending)
      receiving = receiver(
        screen,
        channel,
        approval,
        status,
        (saved) => {
          finished = true;
          clearTimeout(timeout);
          onSave(saved);
          status('Saved on this display. Local playback is active.');
          show('');
        },
        fail
      );
    let chain = Promise.resolve(),
      queued = 0;
    link.onclose = () => fail(Error('Connection closed. Your previous loop is unchanged.'));
    link.onerror = () => fail(Error('Wi-Fi transfer interrupted.'));
    link.onmessage = (e) => {
      if (closed || finished) return;
      if (++queued > 32) {
        fail(Error('Too much queued data. Start again.'));
        return;
      }
      ready();
      chain = chain
        .then(async () => {
          if (closed || finished) return;
          if (sending) {
            if (e.data === 'done') {
              finished = true;
              clearTimeout(timeout);
            }
            await sendLoop(link, entries, e.data, status);
          } else await receiving.message(e.data);
        })
        .catch(fail)
        .finally(() => queued--);
    };
    let started = false;
    link.onopen = run(async () => {
      if (started || closed) return;
      started = true;
      ready();
      show('');
      status(
        sending
          ? 'Waiting for approval on the receiving screen…'
          : 'Connected. Waiting for playlist…'
      );
      if (sending) await sendLoop(link, entries, 'start', status);
    });
    if (link.readyState === 'open') void link.onopen();
  }
  async function start(sending) {
    if (pc || closed) throw Error('Connection already started.');
    ready();
    pc = new RTCPeerConnection({ iceServers: [] });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed')
        fail(Error('No direct path. Check Wi-Fi client isolation.'));
    };
    if (sending) pc.ondatachannel = (e) => attach(e.channel, true);
    else attach(pc.createDataChannel('signage-loop'), false);
  }
  async function local() {
    await pc.setLocalDescription(
      await (pc.remoteDescription ? pc.createAnswer() : pc.createOffer())
    );
    if (pc.iceGatheringState !== 'complete')
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 5000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') {
            clearTimeout(timer);
            resolve();
          }
        };
      });
    if (!pc.localDescription.sdp.includes('a=candidate:'))
      throw Error('No local network route. Check Wi-Fi and local network access on this device.');
    return pc.localDescription;
  }
  function output(text) {
    const area = $('[data-out]');
    area.value = text;
    area.onclick = () => area.select();
    $('[data-copy]').onclick = async () => {
      area.select();
      try {
        await navigator.clipboard.writeText(text);
        status('Copied.');
      } catch {
        status('Copy the selected text manually.');
      }
    };
  }
  const out =
    '<textarea data-out readonly rows="2" aria-label="Connection text"></textarea><button data-copy>Copy connection text</button>';
  async function receive(manual) {
    show('');
    status('Preparing connection…');
    await start(false);
    const offer = await local();
    if (manual) {
      show(
        '<p>1. Copy this offer to the sender.</p>' +
          out +
          '<label>2. Paste the sender’s reply<textarea rows="2" data-in></textarea></label><button data-use>Connect</button>'
      );
      output(await pack(offer, secret));
      status('No internet needed. Use a trusted local way to exchange the text.');
      $('[data-use]').onclick = run(async () => {
        const answer = await unpack($('[data-in]').value, 'answer', secret);
        show('');
        status('Connecting…');
        await pc.setRemoteDescription(answer);
      });
      return;
    }
    const { code, ticket } = await signal({ action: 'wifi-start', sdp: offer.sdp });
    show('<output></output>');
    $('output').textContent = code.slice(0, 4) + '-' + code.slice(4);
    status('Enter this one-time code on the sender within 10 minutes.');
    while (!closed) {
      await new Promise((resolve) => setTimeout(resolve, 2400));
      if (closed) return;
      const { answer } = await signal({ action: 'wifi-poll', code, ticket });
      if (answer) {
        show('');
        status('Connecting…');
        await pc.setRemoteDescription({ type: 'answer', sdp: answer });
        return;
      }
    }
  }
  function sender() {
    show(
      (screen
        ? '<p>Send the saved main loop with its timings. Side panels, logos and tickers stay on this screen.</p>'
        : '<label>Images and videos<input multiple type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm"></label><label>Seconds per clip<input type="number" min="1" max="3600" value="10"></label>') +
        '<label>Receiving code or offline offer<textarea data-in rows="2" placeholder="Enter code or paste connection text"></textarea></label><button class="primary" data-send>Send loop</button>'
    );
    $('[data-send]').onclick = run(async () => {
      const value = $('[data-in]').value.trim();
      entries = screen
        ? await fromScreen(loadOffline(screen))
        : fromFiles($('input[type=file]').files, Number($('input[type=number]').value));
      validateLoop(entries);
      show('');
      status('Connecting…');
      await start(true);
      const manual = value.length > 12;
      const offer = manual
        ? await unpack(value, 'offer', secret)
        : { type: 'offer', sdp: (await signal({ action: 'wifi-offer', code: value })).offer };
      await pc.setRemoteDescription(offer);
      const answer = await local();
      if (manual) {
        show('<p>Copy this reply back to the receiving display, then select Connect.</p>' + out);
        output(await pack(answer, secret));
        status('Waiting for the receiving display…');
      } else await signal({ action: 'wifi-answer', code: value, sdp: answer.sdp });
    });
  }
  if (!screen) {
    sender();
    return;
  }
  show(
    '<button class="primary" data-receive>Receive with code</button><button data-manual>Receive offline</button><button data-share>Send saved loop</button><p>The short code requires internet for setup. Offline pairing uses two connection texts.</p>'
  );
  $('[data-receive]').onclick = run(() => receive(false));
  $('[data-manual]').onclick = run(() => receive(true));
  $('[data-share]').onclick = sender;
}
