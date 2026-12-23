import { createECDH, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { abonnementValide, chiffrer, creerClesVapid, deB64, enteteVapid, versB64 } from '../src/serveur/push';

// Seconde implémentation, indépendante de la nôtre.
const ece = createRequire(import.meta.url)('http_ece');

it('chiffre une notification que le navigateur sait lire', async () => {
  const cle = createECDH('prime256v1'); cle.generateKeys();
  const auth = randomBytes(16);
  const abo = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: versB64(cle.getPublicKey()), auth: versB64(auth) } };
  expect(abonnementValide(abo)).toBe(true);
  const corps = await chiffrer('{"titre":"Glouton a bossé"}', abo);
  const clair = ece.decrypt(Buffer.from(corps), { version: 'aes128gcm', privateKey: cle, authSecret: auth.toString('base64url') });
  expect(clair.toString('utf8')).toBe('{"titre":"Glouton a bossé"}');
});

it('signe avec une clé VAPID vérifiable', async () => {
  const cles = await creerClesVapid();
  const [, jwt] = /t=([^,]+)/.exec(await enteteVapid('https://fcm.googleapis.com/a', cles, 'https://exemple.fr'))!;
  const [h, p, s] = jwt.split('.');
  const pub = await crypto.subtle.importKey('raw', deB64(cles.publique), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, deB64(s), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  expect(JSON.parse(Buffer.from(p, 'base64url').toString()).aud).toBe('https://fcm.googleapis.com');
});

it('refuse d’écrire ailleurs qu’aux services de notification', () => {
  const keys = { p256dh: versB64(new Uint8Array(65)), auth: versB64(new Uint8Array(16)) };
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://exemple.fr/x', 'https://fcm.googleapis.com.exemple.fr/x', 'https://127.0.0.1/', 'x'])
    expect(abonnementValide({ endpoint, keys })).toBe(false);
  expect(abonnementValide(null)).toBe(false);
});
