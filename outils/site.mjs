// Fabrique ce qui va sur le site : telechargement/applis.zip (l'accueil et le ménage) et, s'ils ont changé, applis-modeles.zip (ses modèles 3D).
//   node outils/site.mjs <dossier de la branche du ménage, après npm ci>
// L'hébergeur bloque au-delà d'une quarantaine de fichiers demandés d'un coup (erreur 429) : tout tient donc en quelques gros fichiers.
// Aucun nom ni secret dedans : le nom vient de l'appli Android, et la maison existe déjà sur le site.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ici = resolve(dirname(fileURLToPath(import.meta.url)), '..'), source = resolve(process.argv[2] ?? '');
const site = join(ici, 'site'), applis = join(site, 'applis'), modeles = join(site, 'applis-modeles'), livres = join(ici, 'telechargement');
const lire = f => readFileSync(f, 'utf8'), empreinte = (t, n = 10) => createHash('sha256').update(t).digest('hex').slice(0, n);
const remplacer = (t, a, b) => { if (!t.includes(a)) throw new Error(`introuvable : ${a}`); return t.replace(a, () => b); };
rmSync(site, { recursive: true, force: true });
mkdirSync(applis, { recursive: true }); mkdirSync(modeles); mkdirSync(livres, { recursive: true });
cpSync(join(ici, 'applis.php'), join(applis, 'applis.php'));

// 1. L'accueil : une seule page, dessins compris
const A = join(ici, 'appli'), sceau = t => `'sha256-${createHash('sha256').update(t).digest('base64')}'`;
const css = lire(join(A, 'appli.css')), js = lire(join(A, 'appli.js'));
let page = lire(join(A, 'index.html')).replace(/src="(i\/[\w.-]+)"/g, (_, f) => `src="data:image/${f.endsWith('svg') ? 'svg+xml' : 'webp'};base64,${readFileSync(join(A, f)).toString('base64')}"`);
page = remplacer(page, '<link rel="stylesheet" href="appli.css">', `<style>${css}</style>`);
page = remplacer(page, '<script src="appli.js"></script>', `<script>${js}</script>`);
page = remplacer(page, "script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self'", `script-src ${sceau(js)}; worker-src 'self'; style-src ${sceau(css)}; img-src data:`);
mkdirSync(join(applis, 'appli'));
writeFileSync(join(applis, 'appli/index.html'), page);
for (const f of ['sw.js', 'telephone.json', 'applis.bin']) cpSync(join(A, f), join(applis, 'appli', f));

// 2. Les écrans du ménage : images et polices dans le code
const { build } = await import(pathToFileURL(createRequire(join(source, 'package.json')).resolve('vite')).href);
const M = join(applis, 'menage');
process.env.VITE_SERVEUR = '/wp-json/calecon/v1/jeu';
process.env.VITE_CLE = '';
process.chdir(source);
await build({ root: source, base: './', mode: 'en-ligne', logLevel: 'error', publicDir: false, define: { 'import.meta.env.VITE_NOM': 'NOM_APPLI' }, build: { outDir: M, emptyOutDir: true, assetsInlineLimit: 1e9 } });
let chemins = 0;
for (const f of readdirSync(join(M, 'assets'))) {
  const c = join(M, 'assets', f), t = lire(c);
  writeFileSync(c, f.endsWith('.css') ? t.replace(/,\s*url\("?data:font\/woff;base64,[^)]*\)\s*format\("?woff"?\)/g, '') : t.replaceAll('./modeles/', () => { chemins++; return '../../applis-modeles/'; }));
}
if (chemins !== 2) throw new Error(`chemins des modèles : ${chemins} au lieu de 2`);
cpSync(join(source, 'public/icone-192.png'), join(M, 'icone-192.png'));
let m = lire(join(M, 'index.html')).replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '');
const [balise, entree] = /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/.exec(m);
// Le code part une fois le service worker en place : c'est lui qui sort les modèles des paquets.
const depart = `var NOM_APPLI = window.Calecon && Calecon.nom ? Calecon.nom() : '';
if (NOM_APPLI) document.title = NOM_APPLI;
(function () {
  var parti = false, sw = navigator.serviceWorker;
  function partir() { if (parti) return; parti = true; var s = document.createElement('script'); s.type = 'module'; s.src = '${entree}'; document.head.appendChild(s); }
  if (!sw) return partir();
  sw.register('sw.js').catch(partir);
  if (sw.controller) return partir();
  sw.addEventListener('controllerchange', partir);
  setTimeout(partir, 8000);
})();`;
m = remplacer(m, balise, `<link rel="modulepreload" href="${entree}">\n    <script>${depart}</script>`);
m = remplacer(m, '<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' ${sceau(depart)}; img-src 'self' data: blob:; font-src data:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'" />\n    <meta name="referrer" content="no-referrer" />`);
writeFileSync(join(M, 'index.html'), m);

// 3. Les modèles, en paquets d'environ 2,5 Mo : [longueur de la liste][liste JSON : nom, taille][fichiers bout à bout]
const ou = {}, paquets = [];
const P = join(source, 'public/modeles');
for (const d of readdirSync(P, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()) {
  let lot = [], poids = 0, n = 0;
  const fermer = () => {
    if (!lot.length) return;
    const liste = Buffer.from(JSON.stringify(lot.map(([nom, o]) => [nom, o.length]))), tete = Buffer.alloc(4);
    tete.writeUInt32LE(liste.length);
    const tout = Buffer.concat([tete, liste, ...lot.map(([, o]) => o)]), nom = `${d}-${++n}-${empreinte(tout)}.pack`;
    writeFileSync(join(modeles, nom), tout);
    for (const [f] of lot) ou[f] = paquets.length;
    paquets.push(nom); lot = []; poids = 0;
  };
  for (const f of readdirSync(join(P, d)).sort()) { const o = readFileSync(join(P, d, f)); if (poids + o.length > 2.5e6) fermer(); lot.push([`${d}/${f}`, o]); poids += o.length; }
  fermer();
}
cpSync(join(P, 'CREDITS.md'), join(modeles, 'CREDITS.md'));
writeFileSync(join(modeles, 'applis-modeles.php'), "<?php\n/**\n * Plugin Name: Applis, modèles\n * Description: Les modèles 3D du ménage en ligne. Rien d'autre.\n * Version: 1.1.0\n */\n");
let sw = lire(join(ici, 'outils/menage-sw.js'));
sw = remplacer(sw, "['{fichiers}']", JSON.stringify(['index.html', ...readdirSync(join(M, 'assets')).map(f => 'assets/' + f)]));
sw = remplacer(sw, "['{paquets}']", JSON.stringify(paquets));
sw = remplacer(sw, "{ '{ou}': 0 }", JSON.stringify(ou));
writeFileSync(join(M, 'sw.js'), sw);

// 4. Les extensions
const zip = d => { rmSync(join(livres, d + '.zip'), { force: true }); const r = spawnSync('zip', ['-qrX', join(livres, d + '.zip'), d], { cwd: site, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); };
zip('applis');
const garde = join(livres, 'paquets.txt'), liste = paquets.join('\n') + '\n';
if (!existsSync(garde) || lire(garde) !== liste) { zip('applis-modeles'); writeFileSync(garde, liste); console.log('les modèles ont changé : installer aussi applis-modeles.zip'); }
console.log('prêt');
