import { types } from '../lib/model.js';
import { stageLoop } from './offline.js';

// Only an ordered main loop can cross devices. Never accept an external URL,
// markup, storage key, credential, or arbitrary display configuration.
export function validateLoop(items) {
  if (!Array.isArray(items) || !items.length || items.length > 200)
    throw Error('Choose 1–200 clips.');
  let total = 0;
  const loop = items.map((item) => {
    if (
      !item ||
      typeof item.name !== 'string' ||
      item.name.length > 255 ||
      !Number.isInteger(item.seconds) ||
      item.seconds < 1 ||
      item.seconds > 3600
    )
      throw Error('Invalid clip details.');
    const { name, seconds, mime, size, text } = item;
    if (mime === 'text/plain' && typeof text === 'string' && text.length <= 1200)
      return { name, seconds, mime, text };
    if (
      typeof mime !== 'string' ||
      !Object.hasOwn(types, mime) ||
      !Number.isSafeInteger(size) ||
      size < 1 ||
      size > 250 * 1024 * 1024
    )
      throw Error('Use supported images or videos up to 250 MB each.');
    total += size;
    if (total > 1024 ** 3) throw Error('Choose a loop under 1 GB.');
    return { name, seconds, mime, size };
  });
  return { loop, total };
}

export async function fromScreen(record) {
  if (!record) throw Error('Save a playlist on this screen first.');
  const entries = [];
  for (const { name, mime, seconds, text, url } of record.feed.items) {
    if (mime === 'text/plain') {
      entries.push({ name, mime, seconds, text });
      continue;
    }
    if (!url?.startsWith('/offline-media/' + record.cacheName + '/'))
      throw Error('Save this playlist again.');
    const response = await caches.match(url);
    if (!response) throw Error('Missing clip. Save this playlist again.');
    const file = await response.blob();
    entries.push({ name, mime, seconds, size: file.size, file });
  }
  return entries;
}

export function fromFiles(files, seconds) {
  return Array.from(files, (file) => ({
    file,
    name: file.name,
    mime: file.type,
    size: file.size,
    seconds,
  }));
}

// The receiver acknowledges each 256 KiB window after handing it to the cache.
const windowSize = 256 * 1024;
export async function sendLoop(channel, entries, message, progress) {
  const { loop, total } = validateLoop(entries);
  if (message === 'start') {
    const json = JSON.stringify(loop);
    if (new TextEncoder().encode(json).length > 60000) throw Error('Select a smaller playlist.');
    channel.send(json);
    return;
  }
  if (message === 'done') {
    progress('Saved on the receiving display.');
    return;
  }
  const { index, offset } = JSON.parse(message);
  const item = loop[index];
  if (
    !Number.isSafeInteger(index) ||
    !item?.size ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= item.size
  )
    throw Error('Invalid media request.');
  const data = await entries[index].file.slice(offset, offset + windowSize).arrayBuffer();
  for (let start = 0; start < data.byteLength; start += 16384)
    channel.send(data.slice(start, start + 16384));
  const sent =
    loop.slice(0, index).reduce((n, x) => n + (x.size || 0), 0) + offset + data.byteLength;
  progress('Sending ' + Math.floor((100 * sent) / total) + '%');
}

export function receiver(screen, channel, approval, progress, complete, fail) {
  let stage,
    loop,
    total,
    index = 0,
    offset = 0,
    received = 0,
    writer,
    write,
    closed = false;
  const ask = () => channel.send(JSON.stringify({ index, offset }));
  async function next() {
    while (index < loop.length && !loop[index].size) index++;
    if (index === loop.length) {
      const feed = {
        revision: 'wifi-' + crypto.randomUUID(),
        items: loop,
        display: { layout: '1', fit: 'contain' },
        adverts: [],
        regions: {},
      };
      const saved = await stage.commit(feed, 'wifi');
      if (closed) return;
      complete(saved);
      channel.send('done');
      closed = true;
      return;
    }
    const stream = new TransformStream();
    writer = stream.writable.getWriter();
    write = stage.put(
      index,
      new Response(stream.readable, {
        headers: { 'Content-Type': loop[index].mime, 'X-Content-Type-Options': 'nosniff' },
      })
    );
    write.catch(fail);
    offset = 0;
    ask();
  }
  return {
    async message(data) {
      if (closed) throw Error('Transfer ended.');
      if (!loop) {
        if (typeof data !== 'string' || data.length > 60000) throw Error('Invalid playlist.');
        ({ loop, total } = validateLoop(JSON.parse(data)));
        const estimate = await navigator.storage?.estimate?.().catch(() => null);
        if (estimate && total > estimate.quota - estimate.usage)
          throw Error('Not enough free space on this display.');
        await approval(loop, total);
        if (closed) return;
        stage = await stageLoop(screen);
        if (closed) {
          await stage.abort();
          return;
        }
        await next();
        return;
      }
      const item = loop[index];
      if (
        !(data instanceof ArrayBuffer) ||
        !data.byteLength ||
        data.byteLength > 16384 ||
        offset + data.byteLength > item.size
      )
        throw Error('Invalid media data.');
      await writer.write(new Uint8Array(data));
      offset += data.byteLength;
      received += data.byteLength;
      if (offset === item.size || offset % windowSize === 0)
        progress('Receiving ' + Math.floor((100 * received) / total) + '%');
      if (offset === item.size) {
        await writer.close();
        item.url = await write;
        index++;
        await next();
      } else if (offset % windowSize === 0) ask();
    },
    cancel() {
      closed = true;
      writer?.abort().catch(() => {});
      void stage?.abort();
    },
  };
}
