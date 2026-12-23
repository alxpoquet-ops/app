/** Notifications web : chiffrement RFC 8291 (aes128gcm) et signature VAPID RFC 8292. */
export interface ClesVapid { publique: string; privee: JsonWebKey }
export interface Abonnement { endpoint: string; keys: { p256dh: string; auth: string } }
export interface Notification { titre: string; corps: string; tag: string; url: string }

const enc = new TextEncoder();
export const versB64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const deB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const coller = (...p: Uint8Array[]) => {
  const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) { r.set(x, i); i += x.length; }
  return r;
};

export async function creerClesVapid(): Promise<ClesVapid> {
  const paire = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    publique: versB64((await crypto.subtle.exportKey('raw', paire.publicKey)) as ArrayBuffer),
    privee: (await crypto.subtle.exportKey('jwk', paire.privateKey)) as JsonWebKey,
  };
}

/** On n'écrit qu'aux services de notification des navigateurs. */
export function abonnementValide(a: unknown): a is Abonnement {
  const x = a as Abonnement;
  try {
    const u = new URL(x.endpoint);
    const hote = u.hostname;
    const connu = hote === 'fcm.googleapis.com' || ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'].some((s) => hote.endsWith(s));
    return u.protocol === 'https:' && !u.port && connu && x.endpoint.length < 1000
      && deB64(x.keys.p256dh).length === 65 && deB64(x.keys.auth).length === 16;
  } catch { return false; }
}

async function hkdf(sel: Uint8Array, secret: Uint8Array, info: Uint8Array, octets: number) {
  const cle = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: sel as BufferSource, info: info as BufferSource }, cle, octets * 8));
}

export async function chiffrer(texte: string, a: Abonnement): Promise<Uint8Array> {
  const cleClient = deB64(a.keys.p256dh);
  const paire = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const clePub = new Uint8Array((await crypto.subtle.exportKey('raw', paire.publicKey)) as ArrayBuffer);
  const autre = await crypto.subtle.importKey('raw', cleClient as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: autre } as never, paire.privateKey, 256));
  const ikm = await hkdf(deB64(a.keys.auth), commun, coller(enc.encode('WebPush: info\0'), cleClient, clePub), 32);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cle = await hkdf(sel, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sel, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cle as BufferSource, 'AES-GCM', false, ['encrypt']);
  const corps = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce as BufferSource }, aes, coller(enc.encode(texte), new Uint8Array([2])) as BufferSource));
  return coller(sel, new Uint8Array([0, 0, 16, 0, clePub.length]), clePub, corps);
}

export async function enteteVapid(endpoint: string, cles: ClesVapid, contact: string) {
  const json = (o: unknown) => versB64(enc.encode(JSON.stringify(o)));
  const base = `${json({ typ: 'JWT', alg: 'ES256' })}.${json({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact,
  })}`;
  const cle = await crypto.subtle.importKey('jwk', cles.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, enc.encode(base));
  return `vapid t=${base}.${versB64(sig)}, k=${cles.publique}`;
}

/** Renvoie false si l'abonnement n'existe plus et doit être oublié. */
export async function envoyerPush(a: Abonnement, n: Notification, cles: ClesVapid, contact: string) {
  const r = await fetch(a.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await enteteVapid(a.endpoint, cles, contact),
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal',
    },
    body: (await chiffrer(JSON.stringify(n), a)) as BodyInit,
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) console.warn('notification refusée', r.status);
  return r.status !== 404 && r.status !== 410;
}
