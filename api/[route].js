import { browserId, claim } from '../lib/player-seat.js';
import {
  publicScreen,
  requests,
  allowance,
  applyCommand,
  licensed,
  pausedFeed,
  requireLicence,
} from '../lib/licensing.js';
import { readForUpdate, writeSnapshot } from '../lib/workspace-store.js';
import { eligible, activeBroadcast, localDate } from '../lib/playback.js';
import { deviceLogin } from '../lib/admin-device.js';
import { mapLimited, playbackEvents, sendError } from '../lib/operations.js';
import { changeAdministratorPassword } from '../lib/admin-password.js';
import {
  prepareBrowserSession,
  endBrowserSession,
  clearBrowserCookie,
} from '../lib/browser-session.js';
import { limitPublicRequest } from '../lib/rate-limit.js';
import { publicTicket, support, screenTicket } from '../lib/support.js';
import { arrangeAdverts, zones } from '../lib/presentation.js';
import { createHash, randomUUID } from 'node:crypto';
import { checkImport, get, head, issueSignedToken, presignUrl } from '../lib/storage.js';
import { r2Config, r2URL, r2Head, r2WriteEnabled, MAX_MEDIA, mediaLocation } from '../lib/r2-media.js';
import { handleUpload } from '@vercel/blob/client';
import { may, requiredAccess } from '../lib/access.js';
import {
  requireAccess,
  workspacePath,
  playerStudio,
  mediaPrefix,
  validMedia,
  home,
} from '../lib/studios.js';
import {
  login,
  accounts,
  authorize,
  authorizePlayerStudio,
  register,
  directory,
  profile,
} from '../lib/accounts.js';
import { admin, screenKey, device, sign } from '../lib/auth.js';
import { empty, currentList, fail, types } from '../lib/model.js';

async function read(path) {
  const r = await get(path, { access: 'private', useCache: false });
  return r ? { data: await new Response(r.stream).json(), etag: r.blob.etag } : null;
}

function publicMediaToken() {
  const token = process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN;
  if (!token) fail('Public media storage is unavailable.', 503);
  return token;
}
let delegation;
async function mediaURL(pathname) {
  if (!delegation || delegation.validUntil < Date.now() + 300000)
    delegation = await issueSignedToken({ operations: ['get'], validUntil: Date.now() + 3600000 });
  return (await presignUrl(delegation, { operation: 'get', access: 'private', pathname }))
    .presignedUrl;
}
async function assetURL(studio, asset) {
  if (asset.storage !== 'r2') return asset.url || mediaURL(asset.path);
  if (!validMedia(studio, asset.path)) fail('Invalid media path.');
  if (!r2Config()) fail('Cloudflare R2 media storage is unavailable.', 503);
  return r2URL('GET', asset.path, asset.mime);
}
const getOnly = ['GET'],
  postOnly = ['POST'],
  both = ['GET', 'POST'];
const methods = {
  session: postOnly,
  'admin-session': postOnly,
  'admin-device': postOnly,
  'admin-password': postOnly,
  register: postOnly,
  health: getOnly,
  'public-support': postOnly,
  logout: postOnly,
  hosting: getOnly,
  'crm-dashboard': getOnly,
  'create-business': postOnly,
  support: both,
  studios: both,
  profile: both,
  accounts: both,
  upload: postOnly,
  workspace: both,
  pair: postOnly,
  reports: getOnly,
  feed: getOnly,
  played: postOnly,
  preview: getOnly,
};
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const route = req.query.route,
      b = req.body ?? {},
      method = req.method;
    if (method === 'POST' && (typeof b !== 'object' || Array.isArray(b)))
      fail('Expected a JSON object.');
    if (method === 'POST' && req.body == null && route !== 'logout')
      fail('Expected a JSON object.');
    if (typeof route !== 'string' || !Object.hasOwn(methods, route)) fail('Unknown endpoint.', 404);
    if (!methods[route].includes(method)) {
      res.setHeader('Allow', methods[route].join(', '));
      fail('Method not allowed.', 405);
    }
    const postgres = process.env.SIGNAGE_RECORD_STORE === 'postgres';
    const storageConfigured = postgres
      ? Boolean(process.env.DATABASE_URL?.trim() &&
          (process.env.SIGNAGE_SECRET?.trim() || process.env.BLOB_READ_WRITE_TOKEN?.trim()))
      : Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
    // A successful preview build does not guarantee its storage integration is connected.
    if (
      process.env.VERCEL_ENV === 'preview' &&
      route !== 'health' &&
      route !== 'logout' &&
      !storageConfigured
    ) {
      return res.status(503).json({
        code: 'PREVIEW_STORAGE_MISSING',
        error: 'This preview needs its own private storage connection. Contact the project owner.',
      });
    }
    await prepareBrowserSession(req, res, {
      verify: ![
        'session',
        'admin-session',
        'admin-device',
        'register',
        'health',
        'public-support',
      ].includes(route),
    });
    if (route === 'logout' && method === 'POST') return await endBrowserSession(req, res);
    if (route === 'admin-device') {
      return res.json(await deviceLogin(req, res));
    }
    if (route === 'admin-password') {
      if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
      await limitPublicRequest(req, res, 'login');
      const result = await changeAdministratorPassword(req);
      clearBrowserCookie(res);
      return res.json(result);
    }
    if (route === 'hosting') {
      const { hosting } = await import('../lib/hosting.js');
      return res.json(await hosting(req));
    }
    if (route === 'health' && postgres) {
      try {
        if (!storageConfigured) throw Error();
        await checkImport();
      } catch {
        return res.status(503).json({ service: 'signage', storageConfigured, recordsReady: false });
      }
    }
    if (route === 'health' && method === 'GET')
      return res.json({
        service: 'signage',
        storageConfigured,
        ...(postgres ? { recordsReady: true } : {}),
        r2MediaConfigured: Boolean(r2Config()),
        r2WriteEnabled: r2WriteEnabled(),
        publicMediaConfigured: Boolean(process.env.SIGNAGE_MEDIA_READ_WRITE_TOKEN),
      });
    if (route === 'session' || route === 'admin-session') {
      // Keep the documented password-only REST flow for non-browser clients.
      if (route === 'admin-session' && Object.hasOwn(b, 'username'))
        fail('Use the studio sign-in page for business accounts.', 400);
      if (
        route === 'session' &&
        req.headers['x-studio-browser'] === '1' &&
        (typeof b.username !== 'string' || !b.username.trim())
      )
        fail('Enter your account username.', 400);
      await limitPublicRequest(req, res, 'login');
      if (!b.username && b.code && !process.env.SIGNAGE_ADMIN_TOTP_KEY)
        fail('Set up your authenticator on this browser first.', 400);
      return res.json({ token: await login(b), expires_in: 14400 });
    }
    if (route === 'register' && method === 'POST') {
      await limitPublicRequest(req, res, 'register');
      return res.json(await register(b));
    }
    if (route === 'create-business' && method === 'POST') {
      if (admin(req) !== 'admin') fail('Platform administrator access required.', 403);
      return res.status(201).json(await register(b, { signIn: false }));
    }
    if (route === 'crm-dashboard' && method === 'GET') {
      const dir = await directory(req);
      const studios = await mapLimited(dir.studios, async (studio) => {
        const workspace = (await read(workspacePath(studio.id)))?.data || empty();
        return {
          ...studio,
          screenRequests: requests(workspace),
          screens: workspace.screens.length,
          assets: workspace.assets.length,
          playlists: workspace.playlists.length,
        };
      });
      return res.json({ ...dir, studios });
    }
    if (route === 'public-support') {
      if (method !== 'POST') fail('Use POST.', 405);
      await limitPublicRequest(req, res, 'support');
      return res.status(201).json(await publicTicket(req));
    }
    if (route === 'support') return res.json(await support(req, await authorize(req, true)));
    if (route === 'studios') return res.json(await directory(req));
    if (route === 'profile') return await profile(req, res);
    if (route === 'accounts') return await accounts(req, res);
    if (route === 'upload' && method === 'POST') {
      const ctx = await authorize(req);
      requireAccess(ctx, 'media');
      if (r2WriteEnabled()) {
        if (b.provider !== 'r2') fail('Refresh Studio to upload using R2.', 409);
        if (
          !validMedia(ctx.studio, b.pathname) ||
          !b.mime ||
          mediaLocation(b.pathname) !== b.mime ||
          !Number.isSafeInteger(b.size) ||
          b.size < 1 ||
          b.size > MAX_MEDIA
        ) fail('Invalid media upload.');
        if (!r2Config()) fail('Cloudflare R2 media storage is unavailable.', 503);
        return res.json({ uploadUrl: r2URL('PUT', b.pathname, b.mime, b.size) });
      }
      if (b.provider === 'r2') fail('Refresh Studio to continue uploading.', 409);
      const out = await handleUpload({
        token: ctx.studio === home ? publicMediaToken() : process.env.BLOB_READ_WRITE_TOKEN,
        request: req,
        body: b,
        onBeforeGenerateToken: async (pathname) => {
          if (!validMedia(ctx.studio, pathname)) fail('Invalid media path.');
          return {
            allowedContentTypes: Object.keys(types),
            maximumSizeInBytes: 250 * 1024 * 1024,
            addRandomSuffix: false,
            allowOverwrite: false,
          };
        },
      });
      return res.json(out);
    }
    const ctx = ['feed', 'played'].includes(route) ? null : await authorize(req);
    if (ctx?.global && route === 'workspace' && method === 'GET')
      ctx.adminMfaRequired = Boolean(process.env.SIGNAGE_ADMIN_TOTP_KEY);
    if (ctx?.platformOnly) {
      if (route === 'workspace' && method === 'GET')
        return res.json({ ...empty(), ...ctx, version: 'new' });
      fail('Select a business first.', 410);
    }
    if (route === 'workspace' && method === 'POST') {
      if (b.action === 'licence') {
        if (!ctx.global) fail('Platform administrator required.', 403);
      } else if (['broadcast', 'cancelBroadcast'].includes(b.action)) {
        if (!ctx.global && ctx.role !== 'owner') fail('Business owner permission required.', 403);
      } else requireAccess(ctx, requiredAccess(b.action, b.kind));
    }
    if (route === 'pair') requireAccess(ctx, 'screens');
    if (route === 'reports') requireAccess(ctx, 'reports');
    const studio = ctx?.studio || playerStudio(route === 'feed' ? req.query.screen : b.screen);
    const path = workspacePath(studio);
    const state =
      route === 'workspace' && method === 'POST' ? await readForUpdate(path) : await read(path);
    const data = state?.data || empty();
    if (route === 'workspace' && method === 'GET') {
      // Only the live views need a separate storage read for each display.
      const summary = req.query.summary === '1';
      const screens = summary
        ? data.screens
        : await mapLimited(data.screens, async (sc) => ({
            ...sc,
            lastSeen: (await read('status/' + sc.id + '.json'))?.data.time || null,
          }));
      const licence = allowance(data);
      return res.json({
        ...data,
        licence,
        screens: screens.map(publicScreen),
        ...ctx,
        ...(summary && screens.length ? { deferredStatus: true } : {}),
        mediaStorage: r2WriteEnabled() ? 'r2' : 'blob',
        wifiKey: may(ctx, 'screens') && may(ctx, 'media') ? sign('wifi-link.' + studio) : undefined,
        version: state?.etag || 'new',
      });
    }
    if (route === 'workspace' && method === 'POST') {
      let screenId;
      if (b.action === 'screen') {
        if (
          b.registrationId !== undefined &&
          !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
            b.registrationId
          )
        )
          fail('Invalid screen registration.');
        screenId = (studio === home ? '' : studio + '~') + (b.registrationId || randomUUID());
        const existing = data.screens.find((s) => s.id === screenId);
        if (existing)
          return res.json({
            saved: true,
            screen: existing.id,
            pending: !licensed(data, existing.id),
          });
      }
      if (b.version !== (state?.etag || 'new'))
        fail('Another edit was saved. Refresh and try again.', 409);
      let uploadedMedia;
      if (b.action === 'asset') {
        if (!validMedia(studio, b.path)) fail('Invalid file.');
        if (data.assets.some((a) => a.path === b.path)) fail('Media already registered.', 409);
        if (b.storage !== (r2WriteEnabled() ? 'r2' : undefined))
          fail('Storage configuration changed. Refresh Studio to continue.', 409);
        if (b.storage === 'r2') {
          if (!r2Config()) fail('Cloudflare R2 media storage is unavailable.', 503);
          if (!b.mime || mediaLocation(b.path) !== b.mime) fail('Invalid media type.');
          uploadedMedia = await r2Head(b.path, b.mime);
        } else {
          uploadedMedia = await head(b.path, {
            token: studio === home ? publicMediaToken() : process.env.BLOB_READ_WRITE_TOKEN,
          });
        }
        if (uploadedMedia.pathname !== b.path || uploadedMedia.contentType !== b.mime)
          fail('File type does not match the upload.');
      }
      const result = applyCommand(data, b, screenId || randomUUID(), ctx);
      if (uploadedMedia && b.storage === 'r2')
        data.assets.find((a) => a.path === b.path).storage = 'r2';
      else if (uploadedMedia && studio === home)
        data.assets.find((a) => a.path === b.path).url = uploadedMedia.url;
      try {
        await writeSnapshot(path, data, state);
      } catch (e) {
        if (/precondition|already exists|already_exists/i.test(e.name + ' ' + e.message))
          fail('Workspace changed. Refresh and retry.', 409);
        throw e;
      }
      if (result?.pending) {
        const sc = data.screens.find((s) => s.id === (screenId || b.id));
        try {
          result.ticket = (await screenTicket(ctx, sc)).id;
        } catch {
          result.ticketPending = true;
        }
      }
      return res.json({ saved: true, ...(screenId ? { screen: screenId } : {}), ...result });
    }
    if (route === 'pair' && method === 'POST') {
      const sc = data.screens.find((x) => x.id === b.id);
      if (!sc) fail('Screen not found.', 404);
      requireLicence(data, sc.id);
      return res.json({ id: sc.id, key: screenKey(sc) });
    }
    if (route === 'preview' && method === 'GET') {
      const asset = data.assets.find((x) => x.id === req.query.id);
      if (!asset) fail('Asset not found.', 404);
      return res.json(
        asset.mime === 'text/plain'
          ? { text: asset.text }
          : { url: await assetURL(studio, asset) }
      );
    }
    if (route === 'played' && method === 'POST') {
      const sc = data.screens.find((x) => x.id === b.screen);
      device(req, sc);
      await authorizePlayerStudio(studio);
      requireLicence(data, sc.id);
      const events = playbackEvents(b, data.assets);
      const logPath = 'reports/' + sc.id + '.json',
        last = await readForUpdate(logPath),
        history = last?.data || { batches: [], events: [] };
      if (history.batches.includes(b.batch)) return res.json({ received: true });
      const entry = {
        batches: [...history.batches, b.batch].slice(-128),
        events: [...history.events, ...events].slice(-500),
      };
      try {
        await writeSnapshot(logPath, entry, last);
      } catch (e) {
        if (/precondition|already exists/i.test(e.name + ' ' + e.message))
          fail('Concurrent report; retry.', 409);
        throw e;
      }
      return res.json({ received: true });
    }
    if (route === 'reports' && method === 'GET') {
      const records = await mapLimited(data.screens, async (sc) =>
        ((await read('reports/' + sc.id + '.json'))?.data.events || []).map((e) => ({
          ...e,
          screen: sc.name,
        }))
      );
      return res.json({ events: records.flat().sort((a, b) => b.time - a.time) });
    }
    if (route === 'feed' && method === 'GET') {
      const sc = data.screens.find((x) => x.id === req.query.screen);
      device(req, sc);
      await authorizePlayerStudio(studio);
      if (!licensed(data, sc.id)) return res.json(pausedFeed());
      if (!(await claim(sc, browserId(req, res), read)))
        return res.json(
          pausedFeed(
            'This screen is paired to another player. Revoke the old link in Studio to switch devices.'
          )
        );
      const list = data.playlists.find((p) => p.id === currentList(sc));
      const now = new Date();
      const today = localDate(now);
      const broadcast = activeBroadcast(data, sc.id, now.getTime());
      const usable = new Set(
        data.assets
          .filter((a) => (!a.from || a.from <= today) && (!a.until || a.until >= today))
          .map((a) => a.id)
      );
      const display = {
        ...(list?.display || { layout: '1', fit: 'cover', rotate: 0 }),
        ...(list?.loop === false ? { loop: false } : {}),
      };
      const ad = data.playlists.find((p) => p.id === display.ad);
      const byId = new Map(data.assets.map((a) => [a.id, a]));
      const describe = async (id) => {
        const a = byId.get(id);
        return {
          ...(a.from ? { from: a.from } : {}),
          ...(a.until ? { until: a.until } : {}),
          name: a.name,
          mime: a.mime,
          ...(a.mime === 'text/plain'
            ? { text: a.text }
            : { url: await assetURL(studio, a) }),
        };
      };
      const enabled = (i) => usable.has(i.asset) && eligible(i, sc.id, now);
      const advertsInDate = (ad?.items || []).filter(enabled);
      const slots = arrangeAdverts(
        (list?.items || []).filter(enabled),
        advertsInDate.map((i) => ({ ...i, advert: true })),
        display.every
      );
      const ids = new Set(
        [
          ...slots.map((i) => i.asset),
          ...advertsInDate.map((i) => i.asset),
          ...zones(display.layout).map((z) => display[z]),
          display.logo,
        ].filter((id) => id && usable.has(id))
      );
      const sources = Array.from(ids, (id) => byId.get(id));
      const revision = createHash('sha256')
        .update(
          JSON.stringify([sc.name, list?.id, list?.name, display, slots, advertsInDate, sources])
        )
        .digest('base64url');
      // Refresh temporary media links before the minimum remaining delegation lifetime.
      const period = sources.some((a) => a.path && !a.url) ? Math.floor(Date.now() / 180000) : 0;
      const version = revision + '.' + period + '.' + (broadcast?.id || '-');
      res.setHeader('X-Feed-Version', version);
      if (req.headers['x-feed-version'] === version) return res.status(204).end();
      const assets = new Map(await mapLimited([...ids], async (id) => [id, await describe(id)]));
      const items = slots.map((item) => ({ ...item, ...assets.get(item.asset) }));
      const adverts = advertsInDate.map((item) => ({ ...item, ...assets.get(item.asset) }));
      const regions = Object.fromEntries(
        ['side', 'bottom', 'logo']
          .filter((z) => assets.has(display[z]))
          .map((z) => [z, assets.get(display[z])])
      );
      return res.json({
        broadcast,
        screen: sc.name,
        wifiKey: sign('wifi-link.' + studio),
        playlist: list?.name || null,
        revision,
        items,
        adverts,
        display,
        regions,
      });
    }
    fail('Unknown endpoint or method.', 404);
  } catch (e) {
    return sendError(res, e, 'Storage operation failed. Check the project storage connection.');
  }
}
