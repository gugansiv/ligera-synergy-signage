export const capabilities = {
  media: 'Edit media',
  playlists: 'Edit playlists',
  screens: 'Manage screens, groups and pairing',
  reports: 'Read playback reports',
};
export const allAccess = Object.keys(capabilities);
export function may(ctx, permission) {
  return ctx.global || ctx.role === 'owner' || (ctx.permissions ?? allAccess).includes(permission);
}
const actions = {
  media: ['asset', 'assetDetails', 'web', 'notice', 'upload'],
  playlists: ['playlist', 'duplicate', 'display'],
  screens: [
    'screen',
    'activateScreen',
    'requestScreen',
    'paymentTicket',
    'editScreen',
    'clearProgram',
    'renameGroup',
    'group',
    'program',
    'publish',
    'rotate',
    'members',
    'groupSchedule',
    'pair',
    'code',
  ],
  reports: ['report', 'exportReport'],
};
export function requiredAccess(action, kind) {
  if (action === 'remove')
    return { asset: 'media', playlist: 'playlists', screen: 'screens', group: 'screens' }[kind];
  return allAccess.find((p) => actions[p].includes(action));
}
