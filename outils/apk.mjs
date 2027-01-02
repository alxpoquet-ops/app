// Fabrique l'APK dans prive/ et sa copie chiffrée appli/applis.bin (celle que l'appli va chercher pour se mettre à jour).
//   ANDROID_OUTILS=…/build-tools/35.0.0 ANDROID_JAR=…/android-35/android.jar node outils/apk.mjs
// prive/config.json (jamais publié) : { "nom", "menage", "site", "poele", "cle" }. prive/applis.keystore : à garder, sinon il faudrait tout réinstaller.
// Une nouvelle version : augmenter "moi" dans appli/telephone.json, puis relancer.
import { spawnSync } from 'node:child_process';
import { createCipheriv, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const O = process.env.ANDROID_OUTILS, JAR = process.env.ANDROID_JAR, essai = process.env.ESSAI === '1';
const c = { ...JSON.parse(readFileSync('prive/config.json', 'utf8')), ...(essai ? JSON.parse(process.env.ESSAI_CONFIG ?? '{}') : {}) };
const version = Number(process.env.VERSION ?? JSON.parse(readFileSync('appli/telephone.json', 'utf8')).moi);
const T = essai ? 'prive/travail-essai' : 'prive/travail';
function lancer(quoi, args) {
  const r = spawnSync(quoi, args, { encoding: 'utf8' });
  if (r.status !== 0) { console.error(`${quoi} a échoué\n${r.stdout ?? ''}${r.stderr ?? r.error ?? ''}`); process.exit(1); }
}
rmSync(T, { recursive: true, force: true });
for (const d of ['gen', 'classes', 'res']) mkdirSync(join(T, d), { recursive: true });
cpSync('android/res', `${T}/res`, { recursive: true });
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'");
writeFileSync(`${T}/res/values/config.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>${Object.entries({ nom: c.nom, nom_menage: c.menage, site: c.site, poele: c.poele, cle: c.cle })
  .map(([k, v]) => `<string name="${k}" translatable="false">${xml(v)}</string>`).join('')}<bool name="essai">${essai}</bool></resources>\n`);
lancer(`${O}/aapt2`, ['compile', '--dir', `${T}/res`, '-o', `${T}/res.zip`]);
lancer(`${O}/aapt2`, ['link', '-o', `${T}/brut.apk`, '-I', JAR, '--manifest', 'android/AndroidManifest.xml', '--java', `${T}/gen`,
  '--min-sdk-version', '26', '--target-sdk-version', '35', '--version-code', String(version), '--version-name', `1.${version}`, `${T}/res.zip`]);
const P = 'fr/maison/applis';
lancer('javac', ['--release', '11', '-Xlint:-options', '-cp', JAR, '-d', `${T}/classes`, ...readdirSync(`android/src/${P}`).map(f => `android/src/${P}/${f}`), `${T}/gen/${P}/R.java`]);
lancer(`${O}/d8`, ['--release', '--min-api', '26', '--lib', JAR, '--output', T, ...readdirSync(`${T}/classes/${P}`).map(f => `${T}/classes/${P}/${f}`)]);
lancer('zip', ['-qjX', `${T}/brut.apk`, `${T}/classes.dex`]);
lancer(`${O}/zipalign`, ['-f', '-p', '4', `${T}/brut.apk`, `${T}/aligne.apk`]);
const ks = 'prive/applis.keystore';
if (!existsSync(ks)) lancer('keytool', ['-genkeypair', '-keystore', ks, '-storetype', 'PKCS12', '-storepass', c.cle, '-alias', 'applis', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '18000', '-dname', 'CN=Applis']);
const nom = c.nom.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/ +/g, '-');
const apk = essai ? `prive/essai-${version}.apk` : `prive/${nom}.apk`;
lancer(`${O}/apksigner`, ['sign', '--ks', ks, '--ks-pass', `pass:${c.cle}`, '--out', apk, `${T}/aligne.apk`]);
rmSync(`${apk}.idsig`, { force: true });
const depart = randomBytes(16), chiffre = createCipheriv('aes-128-ctr', Buffer.from(c.cle, 'hex').subarray(0, 16), depart);
writeFileSync(essai ? `prive/essai-${version}.bin` : 'appli/applis.bin', Buffer.concat([depart, chiffre.update(readFileSync(apk)), chiffre.final()]));
console.log(apk, version);
