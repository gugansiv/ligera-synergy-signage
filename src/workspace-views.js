export function workspaceViews({ state, esc, btn, more, seen, listName, currentList }) {
  const screens = state.screens;
  const online = (items) => items.filter((s) => seen(s) === 'Online').length;
  const groupBy = (items, key, fallback) => {
    const groups = new Map();
    for (const item of items) {
      const name = item[key] || fallback;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  };
  const locations = groupBy(screens, 'location', 'Location unspecified');
  const table = (columns, rows, empty) =>
    rows.length
      ? '<div class="table-frame"><table><thead><tr>' +
        columns.map((x) => '<th scope="col">' + x + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows
          .map(
            (row) =>
              '<tr>' +
              row
                .map((cell, i) => '<td data-label="' + columns[i] + '">' + cell + '</td>')
                .join('') +
              '</tr>'
          )
          .join('') +
        '</tbody></table></div>'
      : '<p class="empty-view">' + empty + '</p>';
  const choices = (key, options, active) =>
    '<div class="choices" aria-label="View options">' +
    options
      .map(
        (x) =>
          '<button data-view="' +
          key +
          '" data-choice="' +
          x +
          '" aria-pressed="' +
          (x === active) +
          '">' +
          x +
          '</button>'
      )
      .join('') +
    '</div>';
  const badge = (s) =>
    '<span class="connection ' +
    (seen(s) === 'Online' ? 'online' : '') +
    '">' +
    seen(s) +
    '</span>';
  function screenActions(s) {
    const status = s.licenceStatus;
    const buttons = [];
    if (s.licensed !== false)
      buttons.push(btn('code', 'Pair this screen', s.id), btn('pair', 'Player link', s.id));
    if (['pending', 'issued', 'expired'].includes(status))
      buttons.push(btn('paymentTicket', 'Payment ticket', s.id));
    if (status === 'issued') buttons.push(btn('activateScreen', 'Enter licence key', s.id));
    if (['revoked', 'rejected'].includes(status))
      buttons.push(btn('requestScreen', 'Request again', s.id));
    if (state.global && ['approved', 'issued', 'pending', 'expired'].includes(status))
      buttons.push(
        btn('licence', status === 'approved' ? 'Manage licence' : 'Review request', s.id)
      );
    return buttons.join(' ') + ' ' + btn('program', 'Assign playlist', s.id) + more('screen', s.id);
  }
  const screenTable = (items) =>
    table(
      ['Screen', 'Playlist', 'Status', 'Actions'],
      items.map((s) => [
        '<b>' + esc(s.name) + '</b><small>' + esc(s.location) + '</small>',
        esc(listName(currentList(s))),
        badge(s) +
          (s.licenceStatus && s.licenceStatus !== 'free'
            ? '<small>Ref ' + esc(s.id.slice(-8)) + '</small>'
            : ''),
        screenActions(s),
      ]),
      'Add a screen to start monitoring playback.'
    );
  function screenList(view) {
    if (!screens.length) return screenTable(screens);
    const grouping =
      '<label class="screen-grouping">Group screens by<select id="screen-grouping">' +
      [
        ['Table', 'None'],
        ['Location', 'Location'],
        ['Group', 'Screen group'],
      ]
        .map(
          ([value, label]) =>
            '<option value="' +
            value +
            '"' +
            (value === view ? ' selected' : '') +
            '>' +
            label +
            '</option>'
        )
        .join('') +
      '</select></label>';
    if (view === 'Table') return grouping + screenTable(screens);
    const grouped = view === 'Location' ? locations : groupBy(screens, 'group', 'Ungrouped');
    return (
      grouping +
      grouped
        .map(
          ([name, items]) =>
            '<section><h3 class="cluster">' +
            esc(name) +
            ' (' +
            items.length +
            ')</h3>' +
            screenTable(items) +
            '</section>'
        )
        .join('')
    );
  }
  function groups() {
    return table(
      ['Group', 'Screens', 'Online', 'Assigned playlists', 'Actions'],
      groupBy(
        screens.filter((s) => s.group),
        'group',
        ''
      ).map(([name, items]) => [
        esc(name),
        items.length,
        online(items),
        [...new Set(items.map((s) => listName(currentList(s))))].map(esc).join(', '),
        btn('members', 'Edit members', name) +
          ' ' +
          btn('groupSchedule', 'Publish schedule', name) +
          more('group', name),
      ]),
      'Create a group to manage schedules for several screens together.'
    );
  }
  function media(view, query) {
    const matches = state.assets.filter((a) =>
      [a.name, a.category, a.mime].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    );
    const rows = matches.map((a) => [
      esc(a.name),
      esc(a.mime),
      esc(a.category || 'Uncategorised'),
      btn('assetDetails', 'Edit details', a.id) +
        ' ' +
        btn('preview', 'Preview', a.id) +
        more('asset', a.id),
    ]);
    const empty = state.assets.length
      ? 'No matching media. Try a different name, type or category.'
      : 'Upload an image or video to start your library.';
    const results =
      view === 'Table' || !rows.length
        ? table(['Asset', 'Type', 'Category', 'Actions'], rows, empty)
        : '<div class="asset-grid">' +
          rows
            .map(
              ([name, type, category, actions]) =>
                '<article><span class="tag">' +
                type +
                '</span><h3>' +
                name +
                '</h3><p>' +
                category +
                '</p>' +
                actions +
                '</article>'
            )
            .join('') +
          '</div>';
    return {
      toolbar:
        '<div class="library-tools">' +
        choices('media', ['Table', 'Grid'], view) +
        '<input id="asset-search" aria-label="Search media" type="search" placeholder="Search media…" value="' +
        esc(query) +
        '"></div>',
      results,
    };
  }
  function insights() {
    const total = screens.length,
      up = online(screens),
      pending = screens.filter((s) => !s.lastSeen).length;
    const percent = total ? Math.round((100 * up) / total) : 0;
    const end = total ? ((total - pending) * 100) / total : 0;
    const legend = [
      ['Online', up],
      ['Offline', total - up - pending],
      ['Awaiting player', pending],
    ];
    return (
      '<div class="insights"><section><h3>Screen health</h3><div class="health"><div class="dial" style="--on:' +
      percent +
      '%;--reported:' +
      end +
      '%"><b>' +
      percent +
      '%<small>online</small></b></div><dl>' +
      legend
        .map(
          ([label, count], i) =>
            '<div><dt><i class="swatch tone' +
            i +
            '"></i>' +
            label +
            '</dt><dd>' +
            count +
            '</dd></div>'
        )
        .join('') +
      '</dl></div></section><section><h3>Locations</h3>' +
      (locations.length
        ? '<div class="places">' +
          locations
            .map(
              ([name, items]) =>
                '<div><b>' +
                esc(name) +
                '</b><span>' +
                online(items) +
                ' of ' +
                items.length +
                ' online</span><progress aria-label="' +
                esc(name) +
                ' online screens" value="' +
                online(items) +
                '" max="' +
                items.length +
                '"></progress></div>'
            )
            .join('') +
          '</div>'
        : '<p>Locations appear when you register screens.</p>') +
      '</section></div>'
    );
  }
  return { screenList, groups, media, insights };
}
