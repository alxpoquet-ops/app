// Fabrique l'APK Android et l'extension WordPress dans sortie/.
// Il faut : .env.telephone (VITE_SERVEUR), et ANDROID_OUTILS / ANDROID_JAR vers les outils du SDK Android.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync, readdirSync } from 'node:fs';
import { build, createServer } from 'vite';
import { z } from 'zod';

function lancer(quoi, args, options = {}) {
  const r = spawnSync(quoi, args, { encoding: 'utf8', ...options });
  if (r.status !== 0) { console.error(`${quoi} a échoué\n${r.stdout ?? ''}${r.stderr ?? r.error ?? ''}`); process.exit(1); }
}
const env = '.env.telephone';
if (!existsSync(env)) throw new Error('Crée .env.telephone avec VITE_SERVEUR=https://ton-site/wp-json/slimenage/v1/jeu');
if (!/^VITE_CLE=./m.test(readFileSync(env, 'utf8'))) appendFileSync(env, `\nVITE_CLE=${randomBytes(24).toString('hex')}\n`);
const cle = /^VITE_CLE=(\S+)/m.exec(readFileSync(env, 'utf8'))[1];
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const T = 'sortie/travail';
rmSync(T, { recursive: true, force: true });
mkdirSync(`${T}/plugin`, { recursive: true });

// 1. L'extension
const v = await createServer({ server: { middlewareMode: true }, logLevel: 'error' });
const { Reponse } = await v.ssrLoadModule('/src/serveur/genie.ts');
const { CONSIGNES, REFUS_GENIE } = await v.ssrLoadModule('/src/partage/genie.ts');
await v.close();
const { $schema, ...schema } = z.toJSONSchema(Reponse);
cpSync('wordpress/slimenage', `${T}/plugin/slimenage`, { recursive: true });
const php = `${T}/plugin/slimenage/slimenage.php`;
writeFileSync(php, readFileSync(php, 'utf8').replace('__EMPREINTE__', createHash('sha256').update(cle).digest('hex')));
writeFileSync(`${T}/plugin/slimenage/genie.json`, JSON.stringify({ consignes: CONSIGNES, schema, refus: REFUS_GENIE }, null, 1));
rmSync('sortie/slimenage-extension.zip', { force: true });
lancer('zip', ['-qrX', '../../slimenage-extension.zip', 'slimenage'], { cwd: `${T}/plugin` });

// 2. Les écrans
await build({ mode: 'telephone', logLevel: 'error', build: { outDir: `${T}/assets/app`, emptyOutDir: true } });
for (const f of ['sw.js', '_headers', 'manifest.webmanifest']) rmSync(`${T}/assets/app/${f}`, { force: true });
const page = `${T}/assets/app/index.html`;
const serveur = new URL(/^VITE_SERVEUR=(\S+)/m.exec(readFileSync(env, 'utf8'))[1]).origin;
writeFileSync(page, readFileSync(page, 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, '').replace('<meta charset="utf-8" />',
  `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: ${serveur}; base-uri 'none'; form-action 'none'" />`));

// 3. L'APK
const O = process.env.ANDROID_OUTILS, JAR = process.env.ANDROID_JAR;
if (!O || !JAR) { console.log('Extension prête. Pas d’outils Android : APK non fabriqué.'); process.exit(0); }
cpSync('android/res', `${T}/res`, { recursive: true });
for (const d of ['drawable-nodpi', 'mipmap']) mkdirSync(`${T}/res/${d}`, { recursive: true });
cpSync('public/icone-masque.png', `${T}/res/drawable-nodpi/icone_avant.png`);
cpSync('public/badge.png', `${T}/res/drawable-nodpi/badge.png`);
cpSync('public/icone-192.png', `${T}/res/mipmap/icone.png`);
const [a, b, c] = version.split('.').map(Number);
lancer(`${O}/aapt2`, ['compile', '--dir', `${T}/res`, '-o', `${T}/res.zip`]);
mkdirSync(`${T}/gen`); mkdirSync(`${T}/classes`);
lancer(`${O}/aapt2`, ['link', '-o', `${T}/brut.apk`, '-I', JAR, '--manifest', 'android/AndroidManifest.xml', '--java', `${T}/gen`, '-A', `${T}/assets`,
  '--min-sdk-version', '26', '--target-sdk-version', '34', '--version-code', String(a * 10000 + b * 100 + c), '--version-name', version, `${T}/res.zip`]);
lancer('javac', ['--release', '11', '-Xlint:-options', '-cp', JAR, '-d', `${T}/classes`, ...readdirSync('android/src/fr/slimenage').map((f) => `android/src/fr/slimenage/${f}`), `${T}/gen/fr/slimenage/R.java`]);
lancer(`${O}/d8`, ['--release', '--min-api', '26', '--lib', JAR, '--output', T, ...readdirSync(`${T}/classes/fr/slimenage`).map((f) => `${T}/classes/fr/slimenage/${f}`)]);
lancer('zip', ['-qjX', `${T}/brut.apk`, `${T}/classes.dex`]);
lancer(`${O}/zipalign`, ['-f', '-p', '4', `${T}/brut.apk`, `${T}/aligne.apk`]);
const signature = 'sortie/slimenage.keystore';
if (!existsSync(signature)) lancer('keytool', ['-genkeypair', '-keystore', signature, '-storetype', 'PKCS12', '-storepass', cle, '-alias', 'slimenage', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '18000', '-dname', 'CN=Slimenage']);
lancer(`${O}/apksigner`, ['sign', '--ks', signature, '--ks-pass', `pass:${cle}`, '--out', 'sortie/Slimenage.apk', `${T}/aligne.apk`]);
rmSync('sortie/Slimenage.apk.idsig', { force: true });
console.log('Prêt : sortie/Slimenage.apk et sortie/slimenage-extension.zip');
