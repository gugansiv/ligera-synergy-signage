import { BlobNotFoundError, get, head, put } from './storage.js';
import { fail } from './model.js';

// Private GET may return a weak HTTP validator. Keep it for matching the
// editor's snapshot, but use Blob metadata for the conditional write.
// HEAD must come first so a racing writer cannot grant us a newer write tag.
export async function readForUpdate(path, store = { head, get }) {
  let writeTag;
  try {
    const metadata = await store.head(path);
    writeTag = metadata.etag;
    if (!writeTag || /^W\//i.test(writeTag))
      fail('Cannot verify the stored version. Please retry.', 503);
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) throw error;
  }
  const file = await store.get(path, { access: 'private', useCache: false });
  if (Boolean(file) !== Boolean(writeTag)) fail('Workspace changed. Refresh and retry.', 409);
  if (!file) return null;
  if (!file.blob.etag) fail('Cannot verify the loaded version. Please retry.', 503);
  return { data: await new Response(file.stream).json(), etag: file.blob.etag, writeTag };
}

export async function writeSnapshot(path, data, snapshot, write = put) {
  if (snapshot && !snapshot.writeTag) fail('Cannot verify the stored version. Please retry.', 503);
  return write(path, JSON.stringify(data), {
    access: 'private',
    contentType: 'application/json',
    allowOverwrite: Boolean(snapshot),
    ...(snapshot ? { ifMatch: snapshot.writeTag } : {}),
  });
}
