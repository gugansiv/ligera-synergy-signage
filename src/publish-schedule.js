// Compare the exact target set and each programme, ignoring live heartbeats.
function targets(workspace, cmd) {
  return workspace.screens
    .filter((s) => (cmd.group ? s.group === cmd.group : s.id === cmd.id))
    .map((s) => [s.id, s.playlist, s.schedule, s.rules])
    .sort(([a], [b]) => a.localeCompare(b));
}

export async function publishSchedule(api, original, command, onConflict = () => {}) {
  const draft = structuredClone(command);
  const submit = (version) => api('workspace', { ...draft, version });
  try {
    return await submit(original.version);
  } catch (error) {
    if (error.status !== 409) throw error;
  }
  const latest = await api('workspace?summary=1');
  const before = targets(original, draft);
  const after = targets(latest, draft);
  if (
    original.studio !== latest.studio ||
    !before.length ||
    JSON.stringify(before) !== JSON.stringify(after)
  ) {
    onConflict();
    throw Error(
      'The schedule or target screens changed. Your draft is still open. Close and reopen the schedule to review the latest version.'
    );
  }
  for (const id of new Set([draft.playlist, ...draft.rules.map((r) => r.playlist)])) {
    const prior = original.playlists.find((p) => p.id === id);
    const current = latest.playlists.find((p) => p.id === id);
    if (!prior || !current || JSON.stringify(prior) !== JSON.stringify(current)) {
      onConflict();
      throw Error(
        'A selected playlist changed. Your draft is still open. Reopen the schedule to review it before publishing.'
      );
    }
  }
  // One bounded retry, still conditional on the latest workspace version.
  try {
    return await submit(latest.version);
  } catch (error) {
    if (error.status !== 409) throw error;
    throw Error('The workspace changed again. Your draft is still open. Try publishing again.');
  }
}
