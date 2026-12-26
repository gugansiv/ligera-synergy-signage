// Narrow R2 SigV4 presigner adapted from Ligera Synergy Next. Only issue object
// capabilities for application-generated media paths, never bucket operations.
import { createHash, createHmac } from 'node:crypto';

const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const types = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  avif: 'image/avif', mp4: 'video/mp4', webm: 'video/webm',
};
const pathRe = new RegExp('^media/(?:' + uuid + '/)?' + uuid + '[.](' + Object.keys(types).join('|') + ')$');
export const MAX_MEDIA = 250 * 1024 * 1024;

export function mediaLocation(path) {
  const match = typeof path === 'string' && path.match(pathRe);
  return match ? types[match[1]] : null;
}

export function r2Config() {
  const account = process.env.R2_ACCOUNT_ID?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const access = process.env.R2_ACCESS_KEY_ID?.trim();
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (
    !/^[0-9a-f]{32}$/.test(account || '') ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket || '') ||
    !/^[A-Za-z0-9]{16,128}$/.test(access || '') ||
    !secret || secret.length < 32
  ) return null;
  return { account, bucket, access, secret };
}

export function r2WriteEnabled() {
  return process.env.R2_MEDIA_WRITE === '1';
}

const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const hash = (value) => createHash('sha256').update(value).digest('hex');

export function r2URL(method, path, mime, size = 0, config = r2Config(), now = new Date()) {
  if (!config) throw Error('Cloudflare R2 is not configured');
  if (!mime || mediaLocation(path) !== mime) throw Error('Invalid media path or MIME');
  if (
    !['PUT', 'GET', 'HEAD'].includes(method) ||
    !Number.isSafeInteger(size) ||
    (method === 'PUT' ? size < 1 || size > MAX_MEDIA : size !== 0)
  ) throw Error('Invalid media capability');

  const host = config.account + '.r2.cloudflarestorage.com';
  const uri = '/' + config.bucket + '/' + path;
  const date = now.toISOString().replace(/[:-]|[.]\d{3}/g, '');
  const day = date.slice(0, 8);
  const scope = day + '/auto/s3/aws4_request';
  const headers = method === 'PUT'
    ? { 'content-length': size, 'content-type': mime, host, 'if-none-match': '*' }
    : { host };
  const keys = Object.keys(headers).sort();
  const signed = keys.join(';');
  const canonicalHeaders = keys.map((key) => key + ':' + headers[key] + '\n').join('');
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': config.access + '/' + scope,
    'X-Amz-Date': date,
    'X-Amz-Expires': method === 'HEAD' ? 60 : 1800,
    'X-Amz-SignedHeaders': signed,
  };
  const query = Object.keys(params).sort()
    .map((key) => key + '=' + encodeURIComponent(params[key])).join('&');
  const canonical = [method, uri, query, canonicalHeaders, signed, 'UNSIGNED-PAYLOAD'].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + config.secret, day), 'auto'), 's3'), 'aws4_request');
  const signature = hmac(key, ['AWS4-HMAC-SHA256', date, scope, hash(canonical)].join('\n'));
  return 'https://' + host + uri + '?' + query + '&X-Amz-Signature=' + signature.toString('hex');
}

export async function r2Head(path, mime, request = fetch, config = r2Config()) {
  const response = await request(r2URL('HEAD', path, mime, 0, config), {
    method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  const size = Number(response.headers.get('content-length'));
  if (
    !response.ok || !Number.isSafeInteger(size) || size < 1 || size > MAX_MEDIA ||
    response.headers.get('content-type') !== mime
  ) throw Error('Invalid R2 media metadata');
  return { pathname: path, contentType: mime, size };
}
