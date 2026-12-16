import { eligible, estimatedCost, localDate, activeBroadcast } from '../lib/playback.js';
import { layouts, zones, activeRule } from '../lib/presentation.js';
import { currentList } from '../lib/model.js';
import './customer.css';

export function customer({
  state,
  api,
  esc,
  options,
  save,
  form,
  dialog,
  seen,
  btn,
  panel,
  notice,
}) {
  const { screens, assets, playlists } = state;
  const find = (id) => assets.find((a) => a.id === id);
  const list = (id) => playlists.find((p) => p.id === id);
  const now = new Date();
  const previews = new Map();
  const media = (id, fit = 'cover') => {
    const a = find(id);
    if (!a) return '<span>No scheduled media</span>';
    if (a.mime === 'text/plain' || a.mime === 'text/html')
      return '<span>' + esc(a.text || a.name) + '</span>';
    const tag = a.mime.startsWith('video') ? 'video' : 'img';
    return (
      '<' +
      tag +
      ' data-media="' +
      esc(id) +
      '" style="object-fit:' +
      fit +
      '" ' +
      (tag === 'video'
        ? 'muted playsinline preload="metadata"></video>'
        : 'alt="' + esc(a.name) + '">')
    );
  };
  function hydrate(root) {
    const pending = [...root.querySelectorAll('[data-media]')];
    async function worker() {
      while (pending.length) {
        const node = pending.shift();
        if (!node.isConnected) continue;
        const id = node.dataset.media;
        if (!previews.has(id)) previews.set(id, api('preview?id=' + encodeURIComponent(id)));
        const fallback = () =>
          node.replaceWith(document.createTextNode(find(id)?.name || 'Preview unavailable'));
        try {
          const { url } = await previews.get(id);
          if (node.isConnected) {
            node.onerror = fallback;
            node.src = url;
          }
        } catch {
          fallback();
        }
      }
    }
    for (let n = 0; n < 3; n++) void worker();
  }
  function currentItem(p, screen) {
    return p?.items.find(
      (i) => eligible(i, screen, now) && find(i.asset) && eligible(find(i.asset), screen, now)
    )?.asset;
  }
  function card(sc) {
    if (sc.licensed === false) {
      const hint =
        {
          issued: 'Enter your key to activate',
          pending: 'Check Support for payment details',
          expired: 'Ask Support for a new key',
        }[sc.licenceStatus] || 'Request approval to resume';
      return (
        '<div class="still paused-preview"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8v8m4-8v8"/></svg><strong>Playback paused</strong><small>' +
        hint +
        '</small></div>'
      );
    }
    const alert = activeBroadcast(state, sc.id);
    const p = list(currentList(sc));
    return (
      '<div class="still ' +
      (seen(sc) === 'Online' ? '' : 'dim') +
      '">' +
      (alert ? '<strong>' + esc(alert.kind) + '</strong>' : media(currentItem(p, sc.id))) +
      '</div>'
    );
  }
  const { additional, limit, paused } = state.licence || {
    additional: 0,
    limit: 1,
    paused: Math.max(0, screens.length - 1),
  };
  function pricing() {
    return (
      '<div class="licence-strip"><span>' +
      (screens.length - paused) +
      ' of ' +
      limit +
      ' screens in use' +
      (paused ? ' · ' + paused + ' paused' : '') +
      '</span><strong>£' +
      estimatedCost(limit) +
      ' / month</strong><button data-tab="Licences" class="quiet">View licences →</button></div>'
    );
  }
  function licenses() {
    const rows = screens
      .map((sc) => {
        const pending = sc.licensed === false;
        const label = sc.licenceStatus === 'free' ? 'Included' : pending ? seen(sc) : '£2 / month';
        const action =
          sc.licenceStatus === 'issued'
            ? btn('activateScreen', 'Enter licence key', sc.id)
            : ['pending', 'expired'].includes(sc.licenceStatus)
              ? btn('paymentTicket', 'Payment ticket', sc.id)
              : ['rejected', 'revoked'].includes(sc.licenceStatus)
                ? btn('requestScreen', 'Request again', sc.id)
                : '';
        return (
          '<div class="plan-row"><div><b>' +
          esc(sc.name) +
          '</b><small>' +
          esc(sc.location) +
          '</small></div><span class="' +
          (pending ? 'due' : '') +
          '">' +
          esc(label) +
          '</span>' +
          action +
          '</div>'
        );
      })
      .join('');
    panel.innerHTML =
      '<div class="overview-head fleet-title"><div><p>' +
      esc(state.business) +
      '</p><h1>Screen licences</h1></div><button data-tab="Screens">Manage screens</button></div>' +
      '<div class="plan-grid"><section><div class="plan-total"><div><small>Monthly licence cost</small><strong>£' +
      estimatedCost(limit) +
      '</strong></div><div>1 free screen<br>' +
      additional +
      ' additional ' +
      (additional === 1 ? 'licence' : 'licences') +
      '</div></div>' +
      '<h3>Registered screens · ' +
      screens.length +
      '</h3>' +
      (rows || '<p>Your first screen is included. Add it in Screens.</p>') +
      '</section><aside><section><h3>Monthly estimate</h3><p>One screen is free. Each extra screen costs £2 per month.</p><label>Total screens<input id="quantity" type="number" min="1" max="100000" step="1" value="' +
      Math.max(limit, screens.length) +
      '"></label><output id="price" for="quantity" aria-live="polite"></output></section>' +
      '<section><h3>Activating an extra screen</h3><ol><li>Add the screen in Screens.</li><li>Pay using the link in your Support ticket.</li><li>Wait for approval or enter your one-time key.</li></ol><button data-tab="Support">Support tickets</button></section></aside></div>';
    const q = panel.querySelector('#quantity');
    q.oninput = () =>
      (panel.querySelector('#price').textContent =
        q.value && q.validity.valid
          ? '£' + estimatedCost(Number(q.value)) + ' per month'
          : 'Enter a whole number of screens.');
    q.oninput();
  }
  function timeline() {
    const host = panel.querySelector('#daily');
    if (!host || !screens.length) return;
    host.innerHTML =
      '<div class="sectionhead"><h2>Today’s schedule</h2><select aria-label="Schedule screen">' +
      options(screens) +
      '</select></div><div class="day-line"></div>';
    const select = host.querySelector('select');
    select.onchange = () => {
      const sc = screens.find((s) => s.id === select.value);
      const rules = sc.rules || (sc.schedule ? [sc.schedule] : []);
      const day = localDate(now);
      const shown = rules.filter((r) => activeRule({ ...r, start: '00:00', end: '00:00' }, now));
      host.querySelector('.day-line').innerHTML =
        '<div>Default · ' +
        esc(list(sc.playlist)?.name || 'Unassigned') +
        '</div>' +
        shown
          .map(
            (r) =>
              '<div class="' +
              (activeRule(r, now) ? 'on' : '') +
              '">' +
              esc(r.start) +
              ' – ' +
              esc(r.end) +
              ' · ' +
              esc(list(r.playlist)?.name) +
              '</div>'
          )
          .join('') +
        '<small>London · ' +
        day +
        '</small>';
    };
    select.onchange();
  }
  function playlist(id) {
    if (!assets.length) throw Error('Upload media first.');
    const old = list(id),
      items = structuredClone(old?.items || []);
    let selected = 0;
    form(
      old ? 'Edit playlist' : 'Create playlist',
      '<label>Playlist name<input required maxlength="100" name="name" value="' +
        esc(old?.name) +
        '"></label><div class="workbench"><div><h3>Play order</h3><div id="sequence"></div><label>Media<select id="pick">' +
        options(assets) +
        '</select></label><button type="button" id="add" class="quiet">+ Add media</button><label class="recipient"><input type="checkbox" name="loop" ' +
        (old?.loop === false ? '' : 'checked') +
        '>Loop playlist</label><small>When off, playback stops at the end until the programme changes.</small></div><section id="rules"></section></div>',
      'Save playlist',
      (fd) =>
        save({ action: 'playlist', id: old?.id, name: fd.get('name'), loop: fd.has('loop'), items })
    );
    const seq = document.querySelector('#sequence'),
      rules = document.querySelector('#rules');
    const move = (i, j) => {
      if (j < 0 || j >= items.length) return;
      items.splice(j, 0, items.splice(i, 1)[0]);
      selected = j;
      render();
    };
    function render() {
      seq.innerHTML =
        items
          .map(
            (it, i) =>
              '<article draggable="true" class="track ' +
              (i === selected ? 'chosen' : '') +
              '"><button type="button" class="select-track"><span class="still">' +
              media(it.asset) +
              '</span><span>' +
              esc(find(it.asset)?.name) +
              '<small>' +
              it.seconds +
              's · ' +
              (it.rule ? 'Scheduled' : 'All day') +
              '</small></span></button><div><button type="button" aria-label="Move earlier">↑</button><button type="button" aria-label="Remove item">×</button></div></article>'
          )
          .join('') || '<p>Add media to begin.</p>';
      [...seq.children].forEach((row, i) => {
        if (!items.length) return;
        const [choose, up, del] = row.querySelectorAll('button');
        choose.onclick = () => {
          selected = i;
          render();
        };
        up.onclick = () => move(i, i - 1);
        del.onclick = () => {
          items.splice(i, 1);
          selected = Math.max(0, Math.min(selected, items.length - 1));
          render();
        };
        row.ondragstart = (e) => e.dataTransfer.setData('application/x-ligera-index', String(i));
        row.ondragover = (e) => e.preventDefault();
        row.ondrop = (e) => {
          e.preventDefault();
          const n = e.dataTransfer.getData('application/x-ligera-index');
          if (n && items[+n]) move(+n, i);
        };
      });
      const it = items[selected];
      if (!it) {
        rules.replaceChildren();
        return;
      }
      const r = it.rule || {};
      const input = (k, label, type, val) =>
        '<label>' +
        label +
        '<input type="' +
        type +
        '" data-key="' +
        k +
        '" value="' +
        esc(val) +
        '"></label>';
      rules.innerHTML =
        '<div class="still">' +
        media(it.asset) +
        '</div><h3>Playback rules</h3><label>Duration in seconds<input type="number" min="1" max="3600" required value="' +
        it.seconds +
        '" id="seconds"></label><div class="pairs">' +
        input('from', 'Start date', 'date', r.from) +
        input('until', 'End date', 'date', r.until) +
        input('start', 'Daily start', 'time', r.start || '00:00') +
        input('end', 'Daily end', 'time', r.end || '00:00') +
        '</div><div class="week">' +
        ['M', 'T', 'W', 'T', 'F', 'S', 'S']
          .map(
            (d, i) =>
              '<label><input type="checkbox" value="' +
              ((i + 1) % 7) +
              '" ' +
              (r.days?.includes((i + 1) % 7) ? 'checked' : '') +
              '>' +
              d +
              '</label>'
          )
          .join('') +
        '</div><label>Screen<select data-key="screen"><option value="">All assigned screens</option>' +
        options(screens, r.screen) +
        '</select></label><small>London time. Blank dates mean no date limit. No days selected means every day. Equal times mean all day. Outside these rules the player skips this item.</small><button type="button" class="quiet" id="clear-rule">Clear rules</button>';
      rules.oninput = (e) => {
        const summary = seq.children[selected].querySelector('small');
        if (e.target.id === 'seconds') it.seconds = Number(e.target.value);
        else {
          it.rule = Object.fromEntries(
            [...rules.querySelectorAll('[data-key]')].map((el) => [el.dataset.key, el.value])
          );
          it.rule.days = [...rules.querySelectorAll(':checked[type=checkbox]')].map((el) =>
            Number(el.value)
          );
        }
        summary.textContent = it.seconds + 's · ' + (it.rule ? 'Scheduled' : 'All day');
      };
      rules.querySelector('#clear-rule').onclick = () => {
        delete it.rule;
        render();
      };
      hydrate(document.querySelector('#editor'));
    }
    document.querySelector('#add').onclick = () => {
      items.push({ asset: document.querySelector('#pick').value, seconds: 10 });
      selected = items.length - 1;
      render();
    };
    render();
  }
  function designer() {
    panel.innerHTML = '<div class="overview-head"><h1>Screen designer</h1></div>';
    if (!playlists.length) {
      panel.innerHTML +=
        '<p>Create a playlist first.</p><button data-tab="Playlists">Open playlists</button>';
      return;
    }
    panel.innerHTML +=
      '<label>Playlist<select id="design-list">' +
      options(playlists) +
      '</select></label><div class="workbench design"><div><div id="artboard"></div><div class="presets"><button type="button" data-preset="1">Full screen</button><button type="button" data-preset="2c">Split</button><button type="button" data-preset="3b">Three zones</button></div><p id="targets"></p></div><form id="layout-form"></form></div>';
    const pick = panel.querySelector('#design-list'),
      editor = panel.querySelector('#layout-form'),
      canvas = panel.querySelector('#artboard');
    function load() {
      const p = list(pick.value),
        d = p.display || {};
      const choices = Object.keys(layouts).map((id) => ({
        id,
        name:
          { 1: 'Full screen', '2c': 'Split', '2b': 'Main + side', '3b': 'Three zones' }[id] ||
          'Layout ' + id,
      }));
      editor.innerHTML =
        '<h3>Zones</h3><label>Layout<select name="layout">' +
        options(choices, d.layout || '1') +
        '</select></label>' +
        ['side', 'bottom']
          .map(
            (z) =>
              '<label>' +
              (z === 'side' ? 'Side' : 'Bottom') +
              ' asset<select name="' +
              z +
              '">' +
              options(assets, d[z]) +
              '</select></label>'
          )
          .join('') +
        '<label>Scrolling ticker<input name="ticker" maxlength="300" value="' +
        esc(d.ticker) +
        '"></label><label>Fit<select name="fit">' +
        options(
          [
            { id: 'cover', name: 'Fill' },
            { id: 'contain', name: 'Fit' },
            { id: 'fill', name: 'Stretch' },
          ],
          d.fit || 'cover'
        ) +
        '</select></label><label>Content rotation<select name="rotate">' +
        options(
          [
            { id: '0', name: 'Landscape (0°)' },
            { id: '90', name: 'Portrait (90°)' },
            { id: '180', name: 'Landscape (180°)' },
            { id: '270', name: 'Portrait (270°)' },
          ],
          String(d.rotate || 0)
        ) +
        '</select></label><label>Transition<select name="fade">' +
        options(
          [
            { id: 'off', name: 'Cut' },
            { id: 'on', name: 'Fade' },
          ],
          d.fade ? 'on' : 'off'
        ) +
        '</select></label><label class="recipient"><input type="checkbox" name="sound" ' +
        (d.sound ? 'checked' : '') +
        '>Main video sound</label><small>Some players require a tap before audio can start.</small><button>Publish layout</button>';
      const affected = screens.filter(
        (sc) =>
          sc.playlist === p.id ||
          sc.schedule?.playlist === p.id ||
          sc.rules?.some((r) => r.playlist === p.id)
      );
      panel.querySelector('#targets').textContent =
        'Layout preview · 16:9 · Muted. Publishing updates this playlist everywhere it is assigned. ' +
        (affected.length ? affected.map((s) => s.name).join(', ') : 'No screens assigned.');
      function settings() {
        const values = Object.fromEntries(new FormData(editor));
        return {
          rotate: 0,
          ...d,
          ...values,
          rotate: Number(values.rotate),
          fade: values.fade === 'on',
          sound: values.sound === 'on',
        };
      }
      function preview() {
        const data = settings(),
          [cols, rows, areas] = layouts[data.layout],
          parts = zones(data.layout);
        const portrait = data.rotate % 180 !== 0;
        canvas.style.aspectRatio = portrait ? '9 / 16' : '16 / 9';
        canvas.style.maxWidth = portrait ? '360px' : '';
        panel.querySelector('#targets').textContent =
          'Layout preview · ' + (portrait ? '9:16' : '16:9') +
          ' · Muted. Publishing updates this playlist everywhere it is assigned. ' +
          (affected.length ? affected.map((s) => s.name).join(', ') : 'No screens assigned.');
        for (const z of ['side', 'bottom'])
          editor.elements[z].closest('label').hidden = !parts.includes(z);
        panel
          .querySelectorAll('[data-preset]')
          .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === data.layout)));
        canvas.innerHTML =
          '<div class="art-grid">' +
          parts
            .map(
              (z) =>
                '<div class="still" style="grid-area:' +
                z +
                '">' +
                media(
                  z === 'main' ? currentItem(p, affected[0]?.id) || p.items[0].asset : data[z],
                  data.fit
                ) +
                '</div>'
            )
            .join('') +
          '</div>' +
          (data.ticker ? '<div class="crawl">' + esc(data.ticker) + '</div>' : '');
        Object.assign(canvas.firstChild.style, {
          gridTemplateColumns: cols,
          gridTemplateRows: rows,
          gridTemplateAreas: areas,
        });
        hydrate(canvas);
      }
      for (const preset of panel.querySelectorAll('[data-preset]'))
        preset.onclick = () => {
          editor.elements.layout.value = preset.dataset.preset;
          preview();
        };
      editor.oninput = preview;
      editor.onsubmit = async (e) => {
        e.preventDefault();
        const button = editor.querySelector('button');
        button.disabled = true;
        try {
          await save({
            action: 'playlist',
            id: p.id,
            name: p.name,
            items: p.items,
            display: settings(),
          });
        } catch (err) {
          notice(err.message);
        } finally {
          button.disabled = false;
        }
      };
      preview();
    }
    pick.onchange = load;
    load();
  }
  function broadcast() {
    const b = state.broadcast,
      live = b?.ends > Date.now();
    const stamp = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London' });
    panel.innerHTML =
      '<div class="overview-head"><h1>Emergency broadcast</h1><button class="quiet" data-action="refresh">Refresh</button></div>' +
      '<p>Supplementary notices only. Players check about every 30 seconds. Offline displays cannot receive a new message until they reconnect.</p>' +
      (live
        ? '<div class="box"><h3>' +
          esc(b.kind) +
          ' · Until ' +
          stamp(b.ends) +
          '</h3><p>' +
          esc(b.message) +
          '</p><p>' +
          esc(
            screens
              .filter((s) => b.targets.includes(s.id))
              .map((s) => s.name)
              .join(', ')
          ) +
          '</p><button id="stop-alert">Cancel broadcast</button></div>'
        : '<div class="workbench"><form id="alert-form"><label>Message type<select name="kind"><option>Information</option><option>Warning</option><option>Emergency</option></select></label><label>Message<textarea name="message" required maxlength="240" rows="3" placeholder="Enter a short announcement"></textarea></label><h3>Target screens</h3>' +
          (screens
            .map(
              (s) =>
                '<label class="recipient"><input type="checkbox" name="target" value="' +
                esc(s.id) +
                '">' +
                esc(s.name) +
                '<small>' +
                seen(s) +
                '</small></label>'
            )
            .join('') || '<p>Register a screen first.</p>') +
          '<label>Auto end<select name="minutes">' +
          [5, 15, 30, 60, 120]
            .map((m) => '<option value="' + m + '">' + m + ' minutes</option>')
            .join('') +
          '</select></label><button ' +
          (!screens.length ? 'disabled' : '') +
          '>Review broadcast</button></form><div><h3>Screen preview</h3><div class="alert-preview"><strong></strong><span></span></div><p id="delivery"></p><p>Normal playback resumes on cancellation or expiry.</p></div></div>') +
      '<details class="box"><summary>Broadcast history</summary>' +
      (state.broadcastLog || [])
        .map(
          (log) =>
            '<p>' +
            stamp(log.started) +
            ' · ' +
            esc(log.kind) +
            ' · ' +
            (log.cancelled ? 'Cancelled' : log.ends > Date.now() ? 'Active' : 'Ended') +
            ' · ' +
            log.targets.length +
            ' screens</p><p>' +
            esc(log.message) +
            '</p>'
        )
        .join('') +
      '</details>';
    if (live) {
      panel.querySelector('#stop-alert').onclick = () =>
        form(
          'End this broadcast?',
          '<p>Connected displays will resume normal playback on their next check.</p>',
          'End broadcast',
          () => save({ action: 'cancelBroadcast', id: b.id })
        );
      return;
    }
    const editor = panel.querySelector('#alert-form'),
      preview = panel.querySelector('.alert-preview');
    function draft() {
      const fd = new FormData(editor);
      return {
        action: 'broadcast',
        kind: fd.get('kind'),
        message: fd.get('message').trim(),
        minutes: Number(fd.get('minutes')),
        targets: fd.getAll('target'),
      };
    }
    editor.oninput = () => {
      const data = draft();
      preview.dataset.kind = data.kind;
      preview.firstChild.textContent = data.kind;
      preview.lastChild.textContent = data.message || 'Your message will appear here';
      const offline = screens.filter(
        (s) => data.targets.includes(s.id) && seen(s) !== 'Online'
      ).length;
      panel.querySelector('#delivery').textContent =
        data.targets.length + ' selected · ' + offline + ' offline or awaiting pairing';
    };
    editor.oninput();
    editor.onsubmit = (e) => {
      e.preventDefault();
      const data = draft();
      if (!data.targets.length || !data.message)
        return notice('Enter a message and choose at least one screen.');
      form(
        'Review broadcast',
        '<h3>' +
          esc(data.kind) +
          ' · ' +
          data.minutes +
          ' minutes</h3><p>' +
          esc(data.message) +
          '</p><ul>' +
          screens
            .filter((s) => data.targets.includes(s.id))
            .map((s) => '<li>' + esc(s.name) + ' · ' + seen(s) + '</li>')
            .join('') +
          '</ul><label class="recipient"><input type="checkbox" required>Confirm interruption on these displays</label>',
        'Send broadcast',
        () => save(data)
      );
    };
  }
  return { card, hydrate, pricing, licenses, timeline, playlist, designer, broadcast };
}
