import { randomUUID } from 'node:crypto';
import { BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';


// Accounts, workspaces, support, pairing, rate limits and session revocations
// use PostgreSQL. Keep the existing CAS contract during the migration.
export function createRecordStore(run) {
  function key(path) {
    if (
      typeof path !== 'string' ||
      !path ||
      path.length > 1024 ||
      path.includes('\0') ||
      path.includes('://')
    )
      throw new Error('Invalid database record path');
    return path;
  }
  const descriptor = (row) => ({
    pathname: row.pathname,
    url: row.pathname,
    etag: row.etag,
    size: Number(row.size || 0),
    uploadedAt: row.updated_at,
    contentType: 'application/json',
  });
  const fetchRow = async (path) =>
    (
      await run(
        'SELECT pathname, body, etag, updated_at, octet_length(body) AS size FROM signage_records WHERE pathname=$1 AND (expires_at IS NULL OR expires_at>now())',
        [key(path)]
      )
    ).rows[0];
  return {
    async get(path) {
      const row = await fetchRow(path);
      return row ? { stream: row.body, blob: descriptor(row), statusCode: 200 } : null;
    },
    async head(path) {
      const row = (
        await run(
          'SELECT pathname,etag,updated_at,octet_length(body) AS size FROM signage_records WHERE pathname=$1 AND (expires_at IS NULL OR expires_at>now())',
          [key(path)]
        )
      ).rows[0];
      if (!row) throw new BlobNotFoundError();
      return descriptor(row);
    },
    async put(path, body, options = {}) {
      key(path);
      if (typeof body !== 'string') throw new Error('Record body must be text');
      const ttl = options.ttlDays == null ? null : Number(options.ttlDays) * 86400;
      if (ttl !== null && (!Number.isFinite(ttl) || ttl <= 0)) throw new Error('Invalid expiry');
      const args = [path, body, randomUUID(), ttl];
      let sql;
      if (options.ifMatch) {
        args.push(options.ifMatch);
        sql =
          "UPDATE signage_records SET body=$2,etag=$3,updated_at=now(),expires_at=CASE WHEN $4::double precision IS NULL THEN NULL ELSE now()+$4*interval '1 second' END WHERE pathname=$1 AND etag::text=$5 AND (expires_at IS NULL OR expires_at>now()) RETURNING *,octet_length(body) AS size";
      } else {
        sql =
          "INSERT INTO signage_records(pathname,body,etag,expires_at) VALUES($1,$2,$3,CASE WHEN $4::double precision IS NULL THEN NULL ELSE now()+$4*interval '1 second' END) ON CONFLICT(pathname) DO UPDATE SET body=excluded.body,etag=excluded.etag,updated_at=now(),expires_at=excluded.expires_at" +
          (options.allowOverwrite === true ? '' : ' WHERE signage_records.expires_at<=now()') +
          ' RETURNING *,octet_length(body) AS size';
      }
      const row = (await run(sql, args)).rows[0];
      if (!row) throw new BlobPreconditionFailedError();
      return descriptor(row);
    },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
        throw new Error('Invalid page size');
      const after = cursor ? Buffer.from(cursor, 'base64url').toString('utf8') : '';
      const rows = (
        await run(
          'SELECT pathname,etag,updated_at,octet_length(body) AS size FROM signage_records WHERE left(pathname,length($1))=$1 AND pathname>$2 AND (expires_at IS NULL OR expires_at>now()) ORDER BY pathname LIMIT $3',
          [prefix, after, limit + 1]
        )
      ).rows;
      const hasMore = rows.length > limit,
        page = rows.slice(0, limit);
      return {
        blobs: page.map(descriptor),
        hasMore,
        cursor: hasMore ? Buffer.from(page.at(-1).pathname).toString('base64url') : undefined,
      };
    },
    async del(paths, options = {}) {
      const values = (Array.isArray(paths) ? paths : [paths]).map(key);
      if (!values.length) return;
      const args = [values];
      let suffix = '';
      if (options.ifMatch) {
        if (values.length !== 1) throw new Error('Conditional deletion requires one record');
        args.push(options.ifMatch);
        suffix = ' AND etag::text=$2';
      }
      const result = await run(
        'DELETE FROM signage_records WHERE pathname=ANY($1::text[])' +
          suffix +
          ' RETURNING pathname',
        args
      );
      if (options.ifMatch && result.rows.length !== values.length)
        throw new BlobPreconditionFailedError();
    },
    async prune() {
      await run('DELETE FROM signage_records WHERE expires_at<=now()');
    },
  };
}


