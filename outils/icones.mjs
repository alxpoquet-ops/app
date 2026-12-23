// Fabrique les icônes de l'appli à partir du slime. Usage : node outils/icones.mjs (demande Playwright)
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const serveur = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await serveur.listen();
const nav = await chromium.launch();
const page = await nav.newPage();
await page.goto('http://localhost:5199/');
const slime = await page.evaluate(async () => {
  const { Slime } = await import('/src/app/dessin.tsx');
  const { h, render } = await import('/node_modules/.vite/deps/preact.js');
  const d = document.createElement('div');
  render(h(Slime, { teinte: 'bleu', chapeau: 'couronne', taille: '100%' }), d);
  return d.innerHTML;
});
const faire = async (nom, t, fond, part, rayon, filtre = '') => {
  await page.setViewportSize({ width: t, height: t });
  await page.setContent(`<style>body{margin:0;background:transparent}.f{width:${t}px;height:${t}px;background:${fond};border-radius:${rayon}%;display:flex;align-items:center;justify-content:center}
    .slime{display:block;width:${part}%!important;height:${part}%!important;${filtre}}svg{display:block;width:100%;height:100%;overflow:visible}</style><div class="f">${slime}</div>`);
  await page.screenshot({ path: `public/${nom}.png`, omitBackground: true });
};
await faire('icone-192', 192, '#FFC83D', 74, 22);
await faire('icone-512', 512, '#FFC83D', 74, 22);
await faire('icone-masque', 512, '#FFC83D', 56, 0);
await faire('badge', 96, 'transparent', 92, 0, 'filter:brightness(0) invert(1);');
await nav.close();
await serveur.close();
