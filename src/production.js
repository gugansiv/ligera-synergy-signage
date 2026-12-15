import { layouts, zones } from '../lib/presentation.js';
export function productionTools({ state, form, label, field, options, save, esc }) {
  const pick = (key, title, items, value = '', optional = false) =>
    label(
      title,
      '<select name="' +
        key +
        '">' +
        (optional ? '<option value="">None</option>' : '') +
        options(items, value) +
        '</select>'
    );
  const input = (key, type, value = '') =>
    '<input name="' + key + '" type="' + type + '" value="' + esc(value) + '">';
  const selectValues = (key, title, values, value) =>
    pick(
      key,
      title,
      values.map(([id, name]) => ({ id, name })),
      value
    );
  function display(id) {
    const p = state.playlists.find((x) => x.id === id),
      d = p.display || {};
    const fields =
      selectValues(
        'layout',
        'Zone layout',
        Object.keys(layouts).map((k) => [k, k + ' · ' + zones(k).join(' + ')]),
        d.layout || '1'
      ) +
      ['side', 'bottom']
        .map((z) => pick(z, z === 'side' ? 'Side zone' : 'Banner zone', state.assets, d[z], true))
        .join('') +
      label(
        'Scrolling message',
        '<input name="ticker" maxlength="300" value="' + esc(d.ticker) + '">'
      ) +
      pick(
        'logo',
        'Corner logo',
        state.assets.filter((a) => a.mime.startsWith('image/')),
        d.logo,
        true
      ) +
      label(
        'Show London clock',
        '<input type="checkbox" name="clock" ' + (d.clock ? 'checked' : '') + '>'
      ) +
      selectValues(
        'rotate',
        'Content rotation',
        [0, 90, 180, 270].map((n) => [String(n), n + '°']),
        String(d.rotate || 0)
      ) +
      selectValues(
        'fit',
        'Media fit',
        [
          ['cover', 'Fill screen · crop edges'],
          ['contain', 'Show entire image or video'],
          ['fill', 'Stretch to fit'],
        ],
        d.fit || 'cover'
      ) +
      pick(
        'ad',
        'Insert adverts from',
        state.playlists.filter((x) => x.id !== id),
        d.ad,
        true
      ) +
      label(
        'Main items between adverts',
        '<input type="number" name="every" min="1" max="100" value="' + esc(d.every || 3) + '">'
      );
    form('Display · ' + p.name, fields, 'Save display', (fd) =>
      save({
        action: 'playlist',
        id,
        name: p.name,
        items: p.items,
        display: {
          ...d,
          ...Object.fromEntries(fd),
          rotate: Number(fd.get('rotate')),
          clock: fd.has('clock'),
          every: Number(fd.get('every')),
        },
      })
    );
    const editor = document.querySelector('#editor'),
      sync = () => {
        for (const z of ['side', 'bottom']) {
          const visible = zones(editor.elements.layout.value).includes(z);
          editor.elements[z].closest('label').hidden = !visible;
          editor.elements[z].required = visible;
          editor.elements[z].disabled = !visible;
        }
      };
    editor.elements.layout.onchange = sync;
    sync();
  }
  function group(groupName) {
    const checks = state.screens
      .map(
        (sc) =>
          '<label><span><input type="checkbox" name="member" value="' +
          esc(sc.id) +
          '" ' +
          (groupName && sc.group === groupName ? 'checked' : '') +
          '> ' +
          esc(sc.name) +
          (sc.group ? ' · ' + esc(sc.group) : '') +
          '</span></label>'
      )
      .join('');
    form(
      'Screen group',
      label(
        'Group name',
        '<input name="name" maxlength="100" ' +
          (groupName ? 'readonly ' : '') +
          'required value="' +
          esc(groupName) +
          '">'
      ) + checks,
      'Save group',
      (fd) => save({ action: 'group', name: fd.get('name'), members: fd.getAll('member') })
    );
  }
  function schedule(id, groupName) {
    if (!state.playlists.length) throw Error('Create a playlist first.');
    const sc = state.screens.find((x) => (groupName ? x.group === groupName : x.id === id));
    const rules = structuredClone(sc.rules || (sc.schedule ? [{ ...sc.schedule, days: [] }] : []));
    form(
      'Schedule · ' + (groupName || sc.name),
      (groupName ? '<p>Publishing applies this program to every current member.</p>' : '') +
        pick('base', 'Default playlist', state.playlists, sc.playlist) +
        '<p>London time. The first matching rule plays. An overnight rule belongs to its starting day.</p><div id="rules"></div><button type="button" class="quiet" id="appendRule">Add time window</button>',
      'Publish schedule',
      (fd) => save({ action: 'program', id, group: groupName, playlist: fd.get('base'), rules })
    );
    const container = document.querySelector('#rules');
    function render() {
      container.innerHTML = rules
        .map(
          (r, i) =>
            '<fieldset data-index="' +
            i +
            '"><legend>Priority ' +
            (i + 1) +
            '</legend>' +
            pick('playlist', 'Playlist', state.playlists, r.playlist) +
            label('Start', input('start', 'time', r.start)) +
            label('End', input('end', 'time', r.end)) +
            label('From date', input('from', 'date', r.from)) +
            label('Through date', input('until', 'date', r.until)) +
            '<div>Starting days · all when empty</div>' +
            ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
              .map(
                (n, k) =>
                  '<label class="day"><input type="checkbox" name="day" value="' +
                  k +
                  '" ' +
                  (r.days?.includes(k) ? 'checked' : '') +
                  '>' +
                  n +
                  '</label>'
              )
              .join('') +
            '<div><button type="button" class="quiet" data-order="up">Move earlier</button> <button type="button" class="quiet" data-order="remove">Remove</button></div></fieldset>'
        )
        .join('');
    }
    container.oninput = (e) => {
      const f = e.target.closest('fieldset'),
        r = rules[+f.dataset.index];
      if (e.target.name === 'day')
        r.days = [...f.querySelectorAll('[name=day]:checked')].map((x) => +x.value);
      else if (e.target.name) r[e.target.name] = e.target.value;
    };
    container.onclick = (e) => {
      const op = e.target.dataset.order;
      if (!op) return;
      const i = +e.target.closest('fieldset').dataset.index;
      if (op === 'remove') rules.splice(i, 1);
      else if (i > 0) [rules[i], rules[i - 1]] = [rules[i - 1], rules[i]];
      render();
    };
    document.querySelector('#appendRule').onclick = () => {
      if (rules.length < 20)
        rules.push({
          playlist: state.playlists[0].id,
          start: '08:00',
          end: '11:00',
          from: '',
          until: '',
          days: [],
        });
      render();
    };
    render();
  }
  return { display, group, schedule };
}
