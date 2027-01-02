// Fabrique la version en ligne du ménage dans menage/, et ses modèles 3D dans modeles/, à partir de sa propre branche.
//   node outils/menage.mjs <dossier de la branche du ménage, après npm ci>
// Aucun nom ni secret dedans : le nom vient de l'appli Android, et la maison existe déjà sur le site.
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ici = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(process.argv[2] ?? '');
const { build } = await import(pathToFileURL(createRequire(join(source, 'package.json')).resolve('vite')).href);
const sortie = join(ici, 'menage');
process.env.VITE_SERVEUR = '/wp-json/calecon/v1/jeu';
process.env.VITE_CLE = '';
rmSync(sortie, { recursive: true, force: true });
process.chdir(source);
await build({ root: source, base: './', mode: 'en-ligne', logLevel: 'error', define: { 'import.meta.env.VITE_NOM': 'NOM_APPLI' }, build: { outDir: sortie, emptyOutDir: true } });
for (const f of ['_headers', 'manifest.webmanifest', 'sw.js', 'icone-512.png', 'icone-masque.png', 'badge.png']) rmSync(join(sortie, f), { force: true });
cpSync(join(ici, 'outils/menage-sw.js'), join(sortie, 'sw.js'));
const nom = "var NOM_APPLI = window.Calecon && Calecon.nom ? Calecon.nom() : '';\nif (NOM_APPLI) document.title = NOM_APPLI;\nif ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});\n";
const fnom = `assets/nom-${createHash('sha256').update(nom).digest('hex').slice(0, 8)}.js`;
writeFileSync(join(sortie, fnom), nom);

// La liste des modèles et de leurs empreintes : un modèle refait est repris, les autres restent en mémoire.
const page = join(sortie, 'index.html');
writeFileSync(page, readFileSync(page, 'utf8')
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; base-uri 'none'; form-action 'none'" />\n    <meta name="referrer" content="no-referrer" />`)
  .replace(/(\s*)<script type="module"/, `$1<script src="./${fnom}"></script>$1<script type="module"`));
const h = createHash('sha256');
(function parcourir(d) { for (const f of readdirSync(d).sort()) { const c = join(d, f); if (statSync(c).isDirectory()) parcourir(c); else h.update(f).update(readFileSync(c)); } })(join(sortie, 'modeles'));
// Les modèles pèsent 20 Mo et changent rarement : ils ont leur propre extension, pour que le reste se mette à jour vite.
const modeles = join(ici, 'modeles');
rmSync(modeles, { recursive: true, force: true });
renameSync(join(sortie, 'modeles'), modeles);
writeFileSync(join(modeles, 'applis-modeles.php'), "<?php\n/**\n * Plugin Name: Applis, modèles\n * Description: Les modèles 3D du ménage en ligne. Rien d'autre.\n * Version: 1.0.0\n */\n");
let changes = 0;
for (const f of readdirSync(join(sortie, 'assets')).filter(f => f.endsWith('.js'))) {
  const c = join(sortie, 'assets', f), t = readFileSync(c, 'utf8'), n = t.replaceAll('./modeles/', () => { changes++; return '../../applis-modeles/'; });
  if (n !== t) writeFileSync(c, n);
}
if (changes !== 2) throw new Error(`chemins des modèles : ${changes} au lieu de 2`);
const sw = join(sortie, 'sw.js');
writeFileSync(sw, readFileSync(sw, 'utf8').replace('{modeles}', h.digest('hex').slice(0, 10)).replace("'{fichiers}'", ['index.html', 'icone-192.png', ...readdirSync(join(sortie, 'assets')).filter(f => !f.endsWith('.woff')).map(f => 'assets/' + f)].map(f => `'${f}'`).join(', ')));
console.log('menage/ et modeles/ sont prêts');
