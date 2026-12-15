import { createHash } from 'node:crypto';
import { BlobNotFoundError, get, head, list, put } from '@vercel/blob';
import { fail } from './model.js';
import { workspacePath } from './studios.js';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function text(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    fail('Enter ' + label + ' (up to ' + max + ' characters).');
  return value.trim();
}
export function ticketPath(ctx, id) {
  if (!ctx.studio || ctx.platformOnly) fail('Open a business first.', 403);
  if (ctx.studio === 'public') {
    if (!ctx.global) fail('Platform access required.', 403);
  } else workspacePath(ctx.studio);
  if (!uuid.test(id)) fail('Invalid ticket number.');
  return 'support/' + ctx.studio + '/' + id + '.json';
}
export function applyTicket(ctx, previous, cmd) {
  if (!uuid.test(cmd.requestId)) fail('Invalid request.');
  if (previous && previous.studio !== ctx.studio) fail('Ticket not found.', 404);
  if (previous?.messages.some((m) => m.requestId === cmd.requestId)) return previous;
  const now = new Date().toISOString();
  if (cmd.action === 'create' && previous) fail('Ticket already exists.', 409);
  if (cmd.action !== 'create' && !previous) fail('Ticket not found.', 404);
  const ticket = previous || {
    id: cmd.id,
    studio: ctx.studio,
    business: ctx.business,
    subject: text(cmd.subject, 120, 'a subject'),
    status: 'Open',
    messages: [],
  };
  let status = ticket.status;
  if (cmd.action === 'update') {
    if (!ctx.global) fail('Platform administrator access required.', 403);
    if (!['Open', 'In progress', 'Resolved'].includes(cmd.status))
      fail('Select a valid ticket status.');
    status = cmd.status;
  } else if (!['create', 'reply'].includes(cmd.action)) fail('Unknown ticket action.');
  if (cmd.action === 'reply' && status === 'Resolved') status = 'Open';
  const message =
    cmd.action === 'update' && !cmd.message?.trim() ? '' : text(cmd.message, 4000, 'a message');
  if (!message && status === ticket.status) fail('Add a reply or change the status.');
  const entry = { requestId: cmd.requestId, author: ctx.author, message, time: now, status };
  return { ...ticket, status, updated: now, messages: [...ticket.messages, entry] };
}
async function load(path, store) {
  const blob = await store.get(path, { access: 'private', useCache: false });
  return blob ? await new Response(blob.stream).json() : null;
}
export async function support(req, ctx, store = { head, get, list, put }) {
  if (req.query.inbox === 'public') {
    if (!ctx.global) fail('Platform access required.', 403);
    ctx = { ...ctx, studio: 'public', platformOnly: false };
  }
  const cmd = req.body || {};
  if (req.method === 'GET' && !req.query.id) {
    const prefix = ctx.global ? 'support/' : 'support/' + ctx.studio + '/';
    const page = await store.list({ prefix, limit: 25, cursor: req.query.cursor || undefined });
    const version = createHash('sha256')
      .update(
        JSON.stringify([
          ctx.global ? 'platform' : ctx.studio,
          page.cursor,
          page.blobs.map((b) => [b.pathname, b.etag]),
        ])
      )
      .digest('base64url');
    if (req.query.version === version && page.blobs.every((b) => b.etag))
      return { unchanged: true, version, cursor: page.hasMore ? page.cursor : null };
    const tickets = [];
    for (let i = 0; i < page.blobs.length; i += 5) {
      const batch = await Promise.all(
        page.blobs
          .slice(i, i + 5)
          .filter((b) => b.pathname.startsWith(prefix))
          .map((b) => load(b.pathname, store))
      );
      for (const ticket of batch)
        if (ticket && (ctx.global || ticket.studio === ctx.studio)) {
          const { messages, ...summary } = ticket;
          tickets.push(summary);
        }
    }
    return { tickets, version, cursor: page.hasMore ? page.cursor : null };
  }
  const path = ticketPath(ctx, req.method === 'GET' ? req.query.id : cmd.id);
  if (req.method === 'GET') {
    const ticket = await load(path, store);
    if (!ticket || ticket.studio !== ctx.studio) fail('Ticket not found.', 404);
    if (req.query.after) {
      const index = ticket.messages.findIndex((m) => m.requestId === req.query.after);
      if (index >= 0) return { status: ticket.status, messages: ticket.messages.slice(index + 1) };
    }
    return ticket;
  }
  if (req.method !== 'POST') fail('Use GET or POST.', 405);
  let etag;
  try {
    etag = (await store.head(path)).etag;
  } catch (e) {
    if (!(e instanceof BlobNotFoundError)) throw e;
  }
  const previous = await load(path, store);
  if (Boolean(etag) !== Boolean(previous)) fail('Ticket changed. Please retry.', 409);
  const next = applyTicket(ctx, previous, cmd);
  if (next !== previous) {
    try {
      await store.put(path, JSON.stringify(next), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: !!etag,
        ...(etag ? { ifMatch: etag } : {}),
      });
    } catch (e) {
      if (/precondition|already.exists/i.test(e.name + ' ' + e.message))
        fail('Ticket changed. Please retry.', 409);
      throw e;
    }
  }
  return { id: next.id };
}

export async function publicTicket(req, store = { put }) {
  const b = req.body || {};
  if (!uuid.test(b.id) || b.website) fail('Invalid submission.');
  const business = text(b.business, 120, 'your business name');
  const name = text(b.name, 100, 'your name');
  const email = text(b.email, 254, 'your email address');
  const phone = text(b.phone, 40, 'your phone number');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address.');
  if (!/^[+0-9() .-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7)
    fail('Enter a valid phone number.');
  const record = applyTicket({ studio: 'public', business, author: name }, null, {
    action: 'create',
    id: b.id,
    requestId: b.id,
    subject: b.subject,
    message: b.message,
  });
  record.contact = { name, email, phone };
  try {
    await store.put('support/public/' + b.id + '.json', JSON.stringify(record), {
      access: 'private',
      allowOverwrite: false,
      contentType: 'application/json',
    });
  } catch (e) {
    if (!/already.?exists|precondition/i.test(e.name + ' ' + e.message)) throw e;
  }
  return { id: b.id };
}
