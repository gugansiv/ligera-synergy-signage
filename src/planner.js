import { eligible } from '../lib/playback.js';
import { currentList } from '../lib/model.js';

export function showPlanner({ panel, state, esc, btn }) {
  const local = new Date();
  const value = new Date(local.getTime() - local.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  const playlists = new Map(state.playlists.map((p) => [p.id, p]));
  const locations = [...new Set(state.screens.map((s) => s.location || ''))].sort();
  panel.innerHTML =
    '<div class="sectionhead"><h2>Campaign planner</h2></div><p>Check the playlist scheduled for each display at a time you choose.</p><div class="planner-controls">' +
    '<label>Preview time (' +
    esc(Intl.DateTimeFormat().resolvedOptions().timeZone) +
    ')<input type="datetime-local" required value="' +
    value +
    '"></label>' +
    '<label>Location<select><option value="">All locations</option>' +
    locations
      .map((s, i) => '<option value="' + i + '">' + esc(s || 'Unspecified') + '</option>')
      .join('') +
    '</select></label></div><div class="planner-results" aria-live="polite"></div>';
  const date = panel.querySelector('input'),
    location = panel.querySelector('select'),
    results = panel.querySelector('.planner-results');
  function render() {
    const when = new Date(date.value);
    if (!Number.isFinite(when.getTime())) {
      results.textContent = 'Choose a date and time.';
      return;
    }
    const screens = state.screens.filter(
      (s) => location.value === '' || (s.location || '') === locations[Number(location.value)]
    );
    results.innerHTML =
      screens
        .map((s) => {
          const playlist = playlists.get(currentList(s, when));
          return (
            '<article><div><h3>' +
            esc(s.name) +
            '</h3><p>' +
            esc(s.location || 'Location unspecified') +
            '</p></div><div><strong>' +
            esc(playlist?.name || 'No playlist assigned') +
            '</strong><p>' +
            (playlist
              ? playlist.items.filter((item) => {
                  const asset = state.assets.find((a) => a.id === item.asset);
                  return asset && eligible(asset, s.id, when) && eligible(item, s.id, when);
                }).length +
                ' eligible items of ' +
                playlist.items.length
              : 'Choose a default playlist or schedule.') +
            '</p></div>' +
            btn('program', 'Edit schedule', s.id) +
            '</article>'
          );
        })
        .join('') || '<p>Register a display in Screens to see its schedule here.</p>';
  }
  date.oninput = location.onchange = render;
  render();
}
