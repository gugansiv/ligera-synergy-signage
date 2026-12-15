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
    const live = s.licensed !== false;
    const buttons = [];
    const extra = [];
    if (live) {
      buttons.push(btn('program', 'Assign playlist', s.id), btn('code', 'Pair this screen', s.id));
      extra.push(btn('pair', 'Player link', s.id));
      if (state.global && status === 'approved') extra.push(btn('licence', 'Manage licence', s.id));
    } else {
      if (state.global && ['issued', 'pending', 'expired'].includes(status))
        buttons.push(btn('licence', 'Review request', s.id));
      if (status === 'issued') buttons.push(btn('activateScreen', 'Enter licence key', s.id));
      if (['pending', 'issued', 'expired'].includes(status))
        buttons.push(btn('paymentTicket', 'Payment ticket', s.id));
      if (['rejected', 'revoked'].includes(status))
        buttons.push(btn('requestScreen', 'Request again', s.id));
      extra.push(btn('program', 'Assign playlist', s.id));
    }
    return buttons.join('') + more('screen', s.id, extra.join(''));
  }
  const displayIcon =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/></svg>';
  const screenTable = (items) =>
    items.length
      ? '<div class="fleet-list">' +
        items
          .map((s) => {
            const locked = s.licensed === false;
            const ref =
              s.licenceStatus && s.licenceStatus !== 'free' ? ' · Ref ' + esc(s.id.slice(-8)) : '';
            return (
              '<article class="fleet-row ' +
              (locked ? 'waiting' : '') +
              '"><div class="fleet-name"><span>' +
              displayIcon +
              '</span><div><h3>' +
              esc(s.name) +
              '</h3><small>' +
              esc(s.location || 'No location') +
              ref +
              '</small></div></div>' +
              '<div class="fleet-info">' +
              badge(s) +
              '<small>' +
              esc(listName(currentList(s))) +
              '</small></div>' +
              '<div class="fleet-actions">' +
              screenActions(s) +
              '</div></article>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="fleet-empty">' +
        displayIcon +
        '<h3>Your first screen is free</h3><p>Add your first display, then pair it using the code on your TV.</p></div>';
  function screenList(view) {
    if (!screens.length) return screenTable(screens);
    const paused = screens.filter((s) => s.licensed === false).length;
    const connected = online(screens);
    const grouping =
      '<div class="fleet-toolbar"><div class="fleet-count"><b>' +
      screens.length +
      ' total</b><span>' +
      connected +
      ' online</span><span>' +
      (screens.length - connected - paused) +
      ' offline or unpaired</span><span>' +
      paused +
      ' paused</span></div><label class="screen-grouping">Group screens by<select id="screen-grouping">' +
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
      '</select></label></div>';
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
