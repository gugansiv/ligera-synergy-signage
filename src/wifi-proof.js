// Offline signalling uses a business-specific proof provisioned on the last
// authenticated sync. A connection description alone cannot authorize a transfer.
const encode = (value) => new TextEncoder().encode(value);
async function importKey(secret) {
  if (!secret) throw Error('Sync this device with the studio once before using Wi-Fi transfer.');
  return crypto.subtle.importKey('raw', encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}
export async function pack(description, secret) {
  const { type, sdp } = description;
  const mac = await crypto.subtle.sign('HMAC', await importKey(secret), encode(type + sdp));
  return btoa(JSON.stringify([type, sdp, Array.from(new Uint8Array(mac))]));
}
export async function unpack(value, type, secret) {
  if (value.length > 20000) throw Error('Invalid connection text.');
  const [kind, sdp, mac] = JSON.parse(atob(value.trim()));
  if (
    type !== kind ||
    typeof sdp !== 'string' ||
    !Array.isArray(mac) ||
    mac.length !== 32 ||
    !(await crypto.subtle.verify(
      'HMAC',
      await importKey(secret),
      new Uint8Array(mac),
      encode(type + sdp)
    ))
  )
    throw Error('Use the connection text from the same business.');
  return { type, sdp };
}
